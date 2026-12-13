import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { checkAiAccess, logAiUsage } from "@/lib/ai/config";
import { AiError, BASE_RULES, callAi, type AiContent } from "@/lib/ai/client";
import { redact } from "@/lib/ai/redact";
import { logAudit } from "@/lib/audit";

// Vercel Hobby dengan Fluid compute (bawaan) mengizinkan hingga 300 detik
export const maxDuration = 120;

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 40;
const MAX_CHARS = 60_000;

const SYSTEM = `${BASE_RULES}

Tugas Anda: membaca teks kontrak/SPK/PO dan mengisi data form project dengan alat "isi_form_project".
- Isi hanya yang tertulis jelas di dokumen. Bila tidak ada atau ragu, kosongkan.
- Tanggal dalam format YYYY-MM-DD. Nilai kontrak dalam angka Rupiah tanpa titik (sebelum PPN bila tertulis keduanya).
- "klien" adalah pemberi kerja (pihak yang membayar Sucofindo), bukan Sucofindo.`;

const FORM_TOOL = {
  name: "isi_form_project",
  description: "Data form project hasil membaca dokumen kontrak.",
  input_schema: {
    type: "object",
    properties: {
      nomor_kontrak: { type: "string" },
      nama_project: { type: "string", description: "Nama pekerjaan" },
      klien: { type: "string", description: "Nama pemberi kerja" },
      nilai_kontrak: { type: "number" },
      tanggal_mulai: { type: "string" },
      target_selesai: { type: "string" },
      lingkup: { type: "string", description: "Ringkasan lingkup pekerjaan, maks. 3 kalimat" },
      termin: {
        type: "array",
        items: { type: "object", properties: { nama: { type: "string" }, persen: { type: "number" }, nilai: { type: "number" }, syarat: { type: "string" } } },
      },
      catatan: { type: "string", description: "Hal yang perlu diperiksa manual, mis. bagian yang tidak terbaca" },
    },
  },
};

/** Baca kontrak (PDF) untuk mengisi form project. Dokumen tidak disimpan; teksnya disamarkan sebelum dikirim. */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (session && !can(session.role, "project")) return NextResponse.json({ message: "Hanya PM atau Administrator yang membuat project." }, { status: 403 });
  const access = await checkAiAccess(session, "DOC_READ");
  if (!access.ok) return NextResponse.json({ message: access.message }, { status: access.status });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ message: "Pilih berkas PDF kontrak." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ message: "Ukuran berkas maksimal 10 MB." }, { status: 400 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) return NextResponse.json({ message: "Berkas harus PDF." }, { status: 400 });

  let text = "";
  let pages = 0;
  try {
    const { getDocumentProxy, extractText } = await import("unpdf");
    const pdf = await getDocumentProxy(bytes);
    pages = pdf.numPages;
    if (pages > MAX_PAGES) return NextResponse.json({ message: `Dokumen ${pages} halaman. Maksimal ${MAX_PAGES} halaman; unggah bagian kontrak utamanya saja.` }, { status: 400 });
    const out = await extractText(pdf, { mergePages: true });
    text = String(out.text || "");
  } catch (e) {
    console.error("[ai] pdf", (e as Error).message);
    return NextResponse.json({ message: "PDF tidak dapat dibaca. Pastikan berkas tidak terkunci kata sandi." }, { status: 400 });
  }
  if (text.replace(/\s/g, "").length < 200)
    return NextResponse.json({ message: "Teks PDF tidak ditemukan (kemungkinan hasil pindai/gambar). Isi form secara manual." }, { status: 400 });

  const clean = redact(text.slice(0, MAX_CHARS));
  try {
    const res = await callAi({
      deadline: Date.now() + 105_000,
      system: SYSTEM,
      messages: [{ role: "user", content: `Teks dokumen (${pages} halaman, data pribadi sudah disamarkan):\n<dokumen>\n${clean.text}\n</dokumen>` }],
      tools: [FORM_TOOL],
      toolChoice: { type: "tool", name: FORM_TOOL.name },
      maxTokens: 1200,
    });
    const use = res.content.find((c): c is Extract<AiContent, { type: "tool_use" }> => c.type === "tool_use");
    if (!use) throw new AiError("AI tidak mengembalikan data form. Isi form secara manual.");
    const d = use.input as Record<string, unknown>;
    const str = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    const iso = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : "");
    const num = (v: unknown) => (typeof v === "number" && isFinite(v) && v >= 0 ? Math.round(v) : null);
    const result = {
      projectNumber: str(d.nomor_kontrak, 100),
      projectName: str(d.nama_project, 300),
      clientName: str(d.klien, 200),
      contractValue: num(d.nilai_kontrak),
      startDate: iso(d.tanggal_mulai),
      targetEndDate: iso(d.target_selesai),
      description: str(d.lingkup, 1000),
      terms: Array.isArray(d.termin)
        ? (d.termin as Record<string, unknown>[]).slice(0, 12).map((t) => ({ name: str(t.nama, 120), percent: num(t.persen), amount: num(t.nilai), condition: str(t.syarat, 200) }))
        : [],
      note: str(d.catatan, 500),
      redacted: clean.count,
      pages,
    };
    await logAiUsage(session!.userId, "DOC_READ", { ok: true, inputChars: clean.text.length, outputChars: JSON.stringify(result).length, note: `${pages} halaman` });
    await logAudit({ userId: session!.userId, userName: session!.name, action: "AI_USE", entityType: "AI", description: `Memakai Asisten AI: membaca dokumen kontrak (${pages} halaman, ${clean.count} data pribadi disamarkan).` });
    return NextResponse.json(result);
  } catch (e) {
    await logAiUsage(session!.userId, "DOC_READ", { ok: false, inputChars: clean.text.length, note: (e as Error).message });
    return NextResponse.json({ message: e instanceof AiError ? e.message : "Dokumen gagal dibaca AI. Isi form secara manual." }, { status: 502 });
  }
}
