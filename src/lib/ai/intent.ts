/**
 * Jalur cepat Asisten AI: pertanyaan yang polanya jelas langsung dipetakan ke alat data
 * tanpa menunggu AI memilih alat. AI cukup dipanggil sekali untuk merangkum.
 * Pertanyaan yang tidak dikenali tetap lewat jalur biasa (AI memilih alat).
 */
import { searchFaq } from "@/lib/faq";

export type Intent = { name: string; input: Record<string, unknown> };

const DATA_WORDS = /project|proyek|sertifika|brevet|kalibrasi|alat|tugas|kritis|waspada|tertinggal|terlambat|piutang|portofolio|invoice|termin|margin/;

export function detectIntents(question: string): Intent[] {
  const q = question.trim();
  const t = q.toLowerCase();
  const out: Intent[] = [];
  const add = (i: Intent) => !out.some((o) => o.name === i.name && JSON.stringify(o.input) === JSON.stringify(i.input)) && out.push(i);
  const days = Number(t.match(/(\d{1,3})\s*hari/)?.[1]) || (/(\d{1,2})\s*bulan/.test(t) ? Number(t.match(/(\d{1,2})\s*bulan/)![1]) * 30 : 30);

  // pertanyaan "mengapa/bagaimana" tentang satu project tertentu butuh penalaran: biarkan AI memilih alat
  const num = q.match(/\b([A-Z]{2,5}-[A-Z]{2,5}-\d{4}-\d{2,4})\b/i)?.[1]?.toUpperCase();
  if (num) add({ name: "detail_project", input: { nomor_atau_nama: num } });

  if (/sertifika|brevet/.test(t) && /habis|berakhir|kedaluwarsa|expired|jatuh tempo|perpanj/.test(t)) add({ name: "sertifikasi_akan_habis", input: { hari: days } });
  if (/kalibrasi/.test(t) && /habis|berakhir|jatuh tempo|perlu|jadwal/.test(t)) add({ name: "kalibrasi_alat", input: { hari: days } });
  if (/\btugas\b|tindak lanjut|yang harus (saya )?kerjakan/.test(t)) {
    const bagian = /keuangan|finance/.test(t) ? "FINANCE" : /qhse|\bhse\b/.test(t) ? "QHSE" : /\bhc\b|human capital|sdm/.test(t) ? "HC" : /manajemen/.test(t) ? "MANAGEMENT" : /\bpm\b|project manager/.test(t) ? "PM" : undefined;
    add({ name: "daftar_tugas", input: bagian ? { bagian } : {} });
  }
  const min = Number(t.match(/(\d{1,3})\s*(%|persen)/)?.[1]);
  if (/tertinggal|terlambat/.test(t) && min) add({ name: "cari_project", input: { status: "ONGOING", tertinggal_minimal_persen: min } });
  if (/kritis/.test(t)) add({ name: "cari_project", input: { kesehatan: "KRITIS" } });
  if (/waspada/.test(t)) add({ name: "cari_project", input: { kesehatan: "WASPADA" } });
  if (/ringkas(an)? (portofolio|semua)|portofolio|semua project|keseluruhan project|total piutang|nilai kontrak berjalan/.test(t)) add({ name: "ringkasan_portofolio", input: {} });

  // pertanyaan cara pakai: FAQ (kalimat "bagaimana cara ..." selalu; kata tanya umum hanya bila bukan pertanyaan data)
  const howTo = /bagaimana (cara|mengisi|mencatat|menambah|mengubah|menghapus|mengganti|melihat|mengirim|mengimpor)|\bcara(nya)?\b|langkah|di ?mana (saya )?(bisa|menu|mengisi|letak|tempat)|apa itu|apa arti|apa beda|lupa (kata sandi|password)|ganti (kata sandi|password)/.test(t);
  const generic = /bagaimana|kenapa|mengapa|bisakah|lupa|impor|import|menu/.test(t) && !DATA_WORDS.test(t);
  if ((howTo || (generic && !out.length)) && searchFaq(q, 1).length) add({ name: "cari_faq", input: { kata_kunci: q } });

  return out.slice(0, 3);
}
