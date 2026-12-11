/**
 * Mode uji tanpa AI (AI_PROVIDER=demo). Gratis dan tidak ada data yang keluar dari server.
 * Dipakai untuk mencoba alur tombol dan menu Asisten AI. Jawaban disusun dengan aturan
 * sederhana dari data SIMPRO, jadi tidak secerdas AI sungguhan.
 */
import type { AiCall, AiContent, AiResponse } from "@/lib/ai/client";

const NOTE = "Mode uji (tanpa AI): jawaban disusun otomatis dari data SIMPRO, belum memakai AI sungguhan.";

const BULAN: Record<string, string> = {
  januari: "01", februari: "02", maret: "03", april: "04", mei: "05", juni: "06",
  juli: "07", agustus: "08", september: "09", oktober: "10", november: "11", desember: "12",
};

function findDates(text: string): string[] {
  const out: string[] = [];
  const re = /\b(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\s+(\d{4})\b/gi;
  for (const m of text.matchAll(re)) out.push(`${m[3]}-${BULAN[m[2].toLowerCase()]}-${m[1].padStart(2, "0")}`);
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) out.push(m[0]);
  return out;
}

/** Baca kontrak dengan pola sederhana: nomor, nama pekerjaan, pemberi kerja, nilai, tanggal, termin. */
function readContract(text: string): Record<string, unknown> {
  const pick = (re: RegExp) => text.match(re)?.[1]?.trim() ?? "";
  const nilai = text.match(/nilai\s+(?:kontrak|pekerjaan)[^0-9]{0,40}Rp\.?\s*([\d.]+(?:,\d+)?)/i)?.[1];
  const dates = findDates(text);
  const termin = [...text.matchAll(/termin\s*(\d+)\s*[:\-]?\s*(\d{1,3})\s*%\s*([^.\n]{0,80})/gi)].map((m) => ({ nama: `Termin ${m[1]}`, persen: Number(m[2]), syarat: m[3].trim() }));
  return {
    nomor_kontrak: pick(/\bnomor\s*[:.]?\s*([A-Z0-9][\w./-]{3,60})/i),
    nama_project: pick(/\bpekerjaan\s*[:.]\s*([^\n]{5,200}?)(?=\s+(?:pemberi\s+kerja|nilai|jangka|kontak)\b|\n|$)/i),
    klien: pick(/\bpemberi\s+kerja\s*[:.]\s*([^,\n]{3,150})/i),
    nilai_kontrak: nilai ? Number(nilai.replace(/\./g, "").replace(",", ".")) : undefined,
    tanggal_mulai: dates[0] ?? "",
    target_selesai: dates[1] ?? "",
    termin,
    catatan: "Mode uji (tanpa AI): dibaca dengan pola sederhana. Periksa semua isian.",
  };
}

/** Pilih alat data dari kata kunci pertanyaan. */
function chooseTool(q: string): { name: string; input: Record<string, unknown> } | null {
  const t = q.toLowerCase();
  const days = Number(t.match(/(\d{1,3})\s*hari/)?.[1]) || (t.includes("bulan") ? 30 : 30);
  if (/sertifika|brevet/.test(t)) return { name: "sertifikasi_akan_habis", input: { hari: days } };
  if (/kalibrasi|alat/.test(t)) return { name: "kalibrasi_alat", input: { hari: days } };
  if (/tugas/.test(t)) {
    const bagian = /keuangan|finance/.test(t) ? "FINANCE" : /qhse|hse/.test(t) ? "QHSE" : /\bhc\b|human|sdm/.test(t) ? "HC" : /manajemen/.test(t) ? "MANAGEMENT" : /\bpm\b|project manager/.test(t) ? "PM" : undefined;
    return { name: "daftar_tugas", input: bagian ? { bagian } : {} };
  }
  const min = Number(t.match(/(\d{1,3})\s*%/)?.[1]);
  if (/tertinggal|terlambat/.test(t) && min) return { name: "cari_project", input: { status: "ONGOING", tertinggal_minimal_persen: min } };
  if (/kritis/.test(t)) return { name: "cari_project", input: { kesehatan: "KRITIS" } };
  if (/waspada/.test(t)) return { name: "cari_project", input: { kesehatan: "WASPADA" } };
  const num = q.match(/\b([A-Z]{2,5}-[A-Z]{2,5}-\d{4}-\d{2,4})\b/)?.[1];
  if (num) return { name: "detail_project", input: { nomor_atau_nama: num } };
  if (/ringkas|portofolio|keseluruhan|semua project|piutang|nilai kontrak/.test(t)) return { name: "ringkasan_portofolio", input: {} };
  // pertanyaan cara pakai: cari di FAQ
  if (/bagaimana|cara|apa itu|apa arti|apa beda|di mana|dimana|kenapa|mengapa|bisa(kah)?|lupa|ganti|impor|import/.test(t)) return { name: "cari_faq", input: { kata_kunci: q } };
  return null;
}

const NOT_UNDERSTOOD = `Maaf, mode uji (tanpa AI) belum memahami pertanyaan ini. Mode uji hanya mengenali kata kunci tertentu. Contoh yang bisa dijawab:
- "Project mana yang kritis?" atau "project waspada"
- "Project yang tertinggal lebih dari 10%"
- "Rincian KDI-MIN-2026-004" (nomor project)
- "Ringkasan portofolio"
- "Sertifikasi yang habis dalam 60 hari"
- "Alat yang kalibrasinya habis dalam 30 hari"
- "Tugas Keuangan" (atau PM, QHSE, HC, Manajemen)
Untuk pertanyaan bebas, gunakan AI sungguhan (Gemini atau Claude).`;

export async function demoReply(opts: AiCall): Promise<AiResponse> {
  // baca kontrak: alat isian dipaksa
  if (opts.toolChoice?.type === "tool") {
    const doc = opts.messages.map((m) => (typeof m.content === "string" ? m.content : "")).join("\n");
    return { stop_reason: "tool_use", content: [{ type: "tool_use", id: "demo_form", name: opts.toolChoice.name, input: readContract(doc) }] };
  }
  const last = opts.messages[opts.messages.length - 1];
  // tanya-jawab: langkah 1 pilih alat data, langkah 2 tampilkan hasilnya
  if (opts.tools?.length) {
    if (typeof last.content === "string") {
      const t = chooseTool(last.content);
      if (!t) return { stop_reason: "end_turn", content: [{ type: "text", text: NOT_UNDERSTOOD }] };
      return { stop_reason: "tool_use", content: [{ type: "tool_use", id: "demo_tool", name: t.name, input: t.input }] };
    }
    const result = last.content.find((c): c is Extract<AiContent, { type: "tool_result" }> => c.type === "tool_result");
    return { stop_reason: "end_turn", content: [{ type: "text", text: `${result?.content ?? "Tidak ada data."}\n\n${NOTE}` }] };
  }
  // ringkasan project: tampilkan data yang sudah disusun sistem
  const text = typeof last.content === "string" ? last.content.replace(/^Data project:\n/, "").replace(/\n\nTulis ringkasannya\.$/, "") : "";
  return { stop_reason: "end_turn", content: [{ type: "text", text: `${text}\n\n${NOTE}` }] };
}
