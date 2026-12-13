import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { checkAiAccess, logAiUsage } from "@/lib/ai/config";
import { AiError, BASE_RULES, callAi, textOf, type AiContent, type AiMessage } from "@/lib/ai/client";
import { AI_TOOLS, runTool } from "@/lib/ai/tools";
import { redact } from "@/lib/ai/redact";
import { logAudit } from "@/lib/audit";

// Vercel Hobby dengan Fluid compute (bawaan) mengizinkan hingga 300 detik
export const maxDuration = 120;

const SYSTEM = `${BASE_RULES}

Tugas Anda: menjawab pertanyaan tentang data SIMPRO memakai alat yang tersedia (hanya baca).
- Panggil alat untuk setiap angka atau fakta; jangan menebak. Bila perlu beberapa alat, panggil semuanya sekaligus dalam satu langkah. Untuk pertanyaan daftar (mis. project kritis), hasil cari_project sudah cukup; panggil detail_project hanya bila pengguna meminta rincian satu project.
- Untuk pertanyaan cara memakai SIMPRO (menu, langkah, istilah, hak akses), panggil cari_faq dan jawab berdasarkan hasilnya.
- Sebutkan nomor project bila membahas project tertentu.
- Jawaban singkat: paling banyak sekitar 8 kalimat atau daftar pendek.
- Format: kalimat pembuka satu baris, lalu daftar berpoin ("- "). Tebalkan nomor project dengan **...**. Jangan memakai tabel.
- Bila pertanyaan di luar data SIMPRO, atau meminta tindakan (mengubah, menghapus, mengirim), jelaskan bahwa Anda hanya dapat membaca dan merangkum data SIMPRO.`;

/** Tanya-jawab data. Riwayat percakapan disimpan di browser, bukan di server. */
export async function POST(req: NextRequest) {
  const session = await getSession();
  const access = await checkAiAccess(session, "CHAT");
  if (!access.ok) return NextResponse.json({ message: access.message }, { status: access.status });

  const body = (await req.json().catch(() => null)) as { messages?: { role: string; content: string }[] } | null;
  const history = (body?.messages ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-10)
    .map((m) => ({ role: m.role as "user" | "assistant", content: redact(m.content.slice(0, 2000)).text }));
  if (!history.length || history[history.length - 1].role !== "user") return NextResponse.json({ message: "Pertanyaan kosong." }, { status: 400 });
  // percakapan harus diawali pengguna
  while (history.length && history[0].role !== "user") history.shift();

  const messages: AiMessage[] = history;
  const inputChars = history.reduce((a, m) => a + m.content.length, 0);
  // batas fungsi 120 detik: sisakan waktu untuk mengirim jawaban
  const deadline = Date.now() + 105_000;
  const collected: string[] = [];
  try {
    let answer = "";
    for (let round = 0; round < 4; round++) {
      let res;
      try {
        res = await callAi({ system: SYSTEM, messages, tools: AI_TOOLS, maxTokens: 1200, deadline });
      } catch (e) {
        // waktu habis setelah data terkumpul: tampilkan datanya daripada gagal sama sekali
        if (e instanceof AiError && e.code === "TIMEOUT" && collected.length) {
          answer = autoAnswer(collected);
          break;
        }
        throw e;
      }
      const uses = res.content.filter((c): c is Extract<AiContent, { type: "tool_use" }> => c.type === "tool_use");
      if (res.stop_reason !== "tool_use" || !uses.length) {
        answer = textOf(res);
        break;
      }
      messages.push({ role: "assistant", content: res.content });
      const results: AiContent[] = [];
      for (const u of uses.slice(0, 4)) {
        let out: string;
        try {
          out = (await runTool(u.name, u.input ?? {})).slice(0, 6000);
        } catch (e) {
          console.error("[ai] tool", u.name, (e as Error).message);
          out = "Data tidak dapat dibaca saat ini.";
        }
        const clean = redact(out).text;
        collected.push(clean);
        results.push({ type: "tool_result", tool_use_id: u.id, content: clean });
      }
      messages.push({ role: "user", content: results });
    }
    if (!answer) answer = "Maaf, pertanyaan ini terlalu luas untuk dijawab sekaligus. Coba persempit pertanyaannya.";
    await logAiUsage(session!.userId, "CHAT", { ok: true, inputChars, outputChars: answer.length });
    await logAudit({ userId: session!.userId, userName: session!.name, action: "AI_USE", entityType: "AI", description: "Memakai Asisten AI: tanya-jawab data." });
    return NextResponse.json({ answer, remaining: access.settings.dailyLimit > 0 ? access.settings.dailyLimit - access.usedToday - 1 : null });
  } catch (e) {
    await logAiUsage(session!.userId, "CHAT", { ok: false, inputChars, note: (e as Error).message });
    return NextResponse.json({ message: e instanceof AiError ? e.message : "Asisten AI gagal menjawab. Coba lagi." }, { status: 502 });
  }
}

/**
 * Jawaban cadangan bila AI lambat: data yang sudah dibaca disusun rapi tanpa baris berulang
 * (mis. project yang muncul di daftar dan di rincian).
 */
function autoAnswer(collected: string[]): string {
  const ids = new Set<string>();
  const idOf = (line: string) => line.match(/\*\*([A-Z]{2,5}-[A-Z]{2,5}-\d{4}-\d{2,4})\*\*/)?.[1];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const block of collected) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    // rincian satu project yang sudah muncul di daftar: lewati seluruh bloknya
    const firstId = idOf(lines[0]);
    if (firstId && !lines[0].startsWith("-") && ids.has(firstId)) continue;
    for (const line of lines) {
      const key = line.replace(/^[-*]\s+/, "");
      if (seen.has(key)) continue;
      seen.add(key);
      const id = idOf(line);
      if (id) ids.add(id);
      out.push(line);
    }
    out.push("");
  }
  return `${out.join("\n").trim()}\n\n(Disusun otomatis dari data SIMPRO karena AI sedang lambat merespons.)`;
}
