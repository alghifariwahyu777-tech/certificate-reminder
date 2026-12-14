import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { checkAiAccess, logAiUsage } from "@/lib/ai/config";
import { AiError, BASE_RULES, callAi, streamAi, textOf, type AiContent, type AiMessage } from "@/lib/ai/client";
import { detectIntents } from "@/lib/ai/intent";
import { AI_TOOLS, runTool } from "@/lib/ai/tools";
import { redact } from "@/lib/ai/redact";
import { logAudit } from "@/lib/audit";

// Vercel Hobby dengan Fluid compute (bawaan) mengizinkan hingga 300 detik
export const maxDuration = 120;

const SYSTEM = `${BASE_RULES}

Tugas Anda: memilih alat data SIMPRO (hanya baca) yang diperlukan untuk menjawab pertanyaan.
- Panggil semua alat yang diperlukan sekaligus dalam satu langkah. Untuk pertanyaan daftar (mis. project kritis), cari_project sudah cukup; panggil detail_project hanya bila pengguna meminta rincian satu project.
- Untuk pertanyaan cara memakai SIMPRO (menu, langkah, istilah, hak akses), panggil cari_faq.
- Bila pertanyaan di luar data SIMPRO, atau meminta tindakan (mengubah, menghapus, mengirim), jangan panggil alat; jawab singkat bahwa Anda hanya dapat membaca dan merangkum data SIMPRO.`;

const SUMMARY_SYSTEM = `${BASE_RULES}

Tugas Anda: menjawab pertanyaan pengguna hanya dari data SIMPRO yang diberikan di antara <data> dan </data>.
- Jawab langsung; jangan mengulang pertanyaan. Paling banyak sekitar 8 kalimat atau daftar pendek.
- Format: kalimat pembuka satu baris yang langsung menjawab, lalu daftar berpoin ("- "). Tebalkan nomor project dengan **...**. Jangan memakai tabel.
- Bila relevan, tutup dengan satu baris saran tindak lanjut yang konkret.
- Bila data tidak cukup untuk menjawab, katakan terus terang.`;

type Line = { t: "delta"; text: string } | { t: "done"; remaining: number | null } | { t: "error"; message: string };

/**
 * Tanya-jawab data, dijawab bertahap (streaming, baris JSON). Riwayat percakapan disimpan di browser, bukan di server.
 * Jalur cepat: pertanyaan umum langsung dipetakan ke alat data, AI hanya dipanggil sekali untuk merangkum.
 * Jalur biasa: AI memilih alat dulu, lalu merangkum.
 */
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
  while (history.length && history[0].role !== "user") history.shift();

  const question = history[history.length - 1].content;
  const inputChars = history.reduce((a, m) => a + m.content.length, 0);
  // batas fungsi 120 detik: sisakan waktu untuk mengirim jawaban
  const deadline = Date.now() + 105_000;
  const remaining = access.settings.dailyLimit > 0 ? access.settings.dailyLimit - access.usedToday - 1 : null;
  const userId = session!.userId;
  const userName = session!.name;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (l: Line) => controller.enqueue(encoder.encode(JSON.stringify(l) + "\n"));
      let answer = "";
      const write = (text: string) => {
        answer += text;
        send({ t: "delta", text });
      };
      const collected: string[] = [];
      const runAll = async (calls: { name: string; input: Record<string, unknown> }[]) => {
        const outs: string[] = [];
        for (const c of calls.slice(0, 4)) {
          let out: string;
          try {
            out = (await runTool(c.name, c.input ?? {})).slice(0, 6000);
          } catch (e) {
            console.error("[ai] tool", c.name, (e as Error).message);
            out = "Data tidak dapat dibaca saat ini.";
          }
          const clean = redact(out).text;
          collected.push(clean);
          outs.push(clean);
        }
        return outs;
      };

      try {
        let intents = detectIntents(question);
        const fast = intents.length > 0;
        if (!fast) {
          // jalur biasa: AI memilih alat
          const res = await callAi({ system: SYSTEM, messages: history as AiMessage[], tools: AI_TOOLS, maxTokens: 800, deadline });
          const uses = res.content.filter((c): c is Extract<AiContent, { type: "tool_use" }> => c.type === "tool_use");
          if (!uses.length) {
            write(textOf(res) || "Maaf, saya hanya dapat membaca dan merangkum data SIMPRO. Coba tanyakan tentang project, tugas, sertifikasi, atau kalibrasi alat.");
          }
          intents = uses.map((u) => ({ name: u.name, input: u.input ?? {} }));
        }
        if (intents.length) {
          const data = await runAll(intents);
          const prior = history.slice(0, -1);
          try {
            const r = await streamAi(
              {
                system: SUMMARY_SYSTEM,
                messages: [...prior, { role: "user", content: `${question}\n\n<data>\n${data.join("\n\n")}\n</data>` }],
                maxTokens: 1200,
                deadline,
              },
              write
            );
            if (r.truncated) write("\n\n(Jawaban terpotong karena waktu habis.)");
            if (!r.text.trim()) write(autoAnswer(collected));
          } catch (e) {
            // AI lambat atau gagal saat merangkum: tetap tampilkan datanya dengan rapi
            if (!answer) write(autoAnswer(collected));
            else throw e;
            console.warn("[ai] rangkuman gagal, memakai jawaban otomatis:", (e as Error).message);
          }
        }
        console.info(`[ai] jalur ${fast ? "cepat" : "biasa"} selesai`);
        await logAiUsage(userId, "CHAT", { ok: true, inputChars, outputChars: answer.length });
        await logAudit({ userId, userName, action: "AI_USE", entityType: "AI", description: "Memakai Asisten AI: tanya-jawab data." });
        send({ t: "done", remaining });
      } catch (e) {
        await logAiUsage(userId, "CHAT", { ok: false, inputChars, note: (e as Error).message });
        send({ t: "error", message: e instanceof AiError ? e.message : "Asisten AI gagal menjawab. Coba lagi." });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" },
  });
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
