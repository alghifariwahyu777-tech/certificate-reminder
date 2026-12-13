/**
 * Alat baca-saja untuk tanya-jawab AI. Setiap alat:
 * - hanya membaca (tidak ada alat untuk mengubah data);
 * - mengikuti peran dan cabang pengguna (pembatasan cabang Prisma tetap berlaku);
 * - hanya mengembalikan ringkasan yang perlu, tanpa NPWP, NIK, gaji, rekening, telepon, atau email;
 * - membatasi jumlah baris.
 */
import { prisma } from "@/lib/prisma";
import { getProjectPortfolio, type PortfolioRow } from "@/lib/project-monitoring";
import { getTasks } from "@/lib/tasks";
import { OWNER_LABEL } from "@/lib/project-tasks";
import { RUNNING_CERT_WHERE } from "@/lib/brevet-shared";
import { getJakartaToday } from "@/lib/status";
import type { AiTool } from "@/lib/ai/client";
import { searchFaq } from "@/lib/faq";

const DAY = 86_400_000;
const HEALTH: Record<string, string> = { ON_TRACK: "Sesuai rencana", WASPADA: "Waspada", KRITIS: "Kritis" };
const STATUS: Record<string, string> = { ONGOING: "Berjalan", COMPLETED: "Selesai", CANCELLED: "Dibatalkan" };
const pct = (n: number | null | undefined) => (n === null || n === undefined ? "-" : `${Math.round(n * 10) / 10}%`);
const rp = (n: number) =>
  n >= 1e9 ? `Rp ${(n / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 2 })} M` : n >= 1e6 ? `Rp ${(n / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt` : `Rp ${Math.round(n).toLocaleString("id-ID")}`;
const date = (t: number | string | Date | null) => (t ? new Date(t).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" }) : "-");

export const AI_TOOLS: AiTool[] = [
  {
    name: "cari_faq",
    description: "Cari jawaban di FAQ SIMPRO untuk pertanyaan cara memakai sistem (menu, langkah, istilah, hak akses).",
    input_schema: { type: "object", properties: { kata_kunci: { type: "string", description: "Inti pertanyaan, mis. 'cara catat termin'" } }, required: ["kata_kunci"] },
  },
  {
    name: "cari_project",
    description: "Daftar project (maks. 25) beserta status kesehatan, progres, target, klien, dan PIC. Bisa disaring kata kunci, status, dan kesehatan.",
    input_schema: {
      type: "object",
      properties: {
        kata_kunci: { type: "string", description: "Potongan nama/nomor project, nama klien, atau nama PIC" },
        status: { type: "string", enum: ["ONGOING", "COMPLETED", "CANCELLED"] },
        kesehatan: { type: "string", enum: ["ON_TRACK", "WASPADA", "KRITIS"] },
        tertinggal_minimal_persen: { type: "number", description: "Hanya project yang progresnya tertinggal dari target sebesar ini atau lebih" },
      },
    },
  },
  {
    name: "detail_project",
    description: "Ringkasan satu project: jadwal, progres, keuangan (termin, piutang, biaya, margin), kendala, tim, dan alat.",
    input_schema: { type: "object", properties: { nomor_atau_nama: { type: "string" } }, required: ["nomor_atau_nama"] },
  },
  {
    name: "ringkasan_portofolio",
    description: "Angka gabungan semua project yang dapat dilihat pengguna: jumlah per status kesehatan, nilai kontrak berjalan, piutang, dan invoice lewat jatuh tempo.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "sertifikasi_akan_habis",
    description: "Sertifikasi/brevet personil yang sudah habis atau akan habis dalam N hari (maks. 40 baris). Hanya nama, jenis sertifikasi, dan tanggal.",
    input_schema: { type: "object", properties: { hari: { type: "number", description: "Rentang hari ke depan, bawaan 30" } } },
  },
  {
    name: "kalibrasi_alat",
    description: "Alat yang kalibrasinya sudah habis atau akan habis dalam N hari (maks. 40 baris).",
    input_schema: { type: "object", properties: { hari: { type: "number", description: "Rentang hari ke depan, bawaan 30" } } },
  },
  {
    name: "daftar_tugas",
    description: "Tugas yang perlu ditindaklanjuti, per bagian (PM, QHSE, HC, FINANCE, MANAGEMENT, ADMIN). Maks. 30 baris.",
    input_schema: { type: "object", properties: { bagian: { type: "string", enum: ["PM", "QHSE", "HC", "FINANCE", "MANAGEMENT", "ADMIN"] } } },
  },
];

/** Satu baris ringkas per project (tanpa pengulangan) agar AI cepat membaca dan tetap rapi bila ditampilkan langsung. */
function rowLine(r: PortfolioRow) {
  const s = r.summary;
  const state =
    r.status === "ONGOING"
      ? `${HEALTH[s.health] ?? s.health}. ${r.simple ? `Project sederhana, progres ${pct(s.actualPercent)}.` : s.healthReason}`
      : `${STATUS[r.status] ?? r.status}, progres ${pct(s.actualPercent)}.`;
  return `**${r.projectNumber}** ${r.projectName}: ${state} Target selesai ${date(r.targetEndDate)}. Klien ${r.clientName}, PIC ${r.pic}.`;
}

async function findProject(rows: PortfolioRow[], key: string) {
  const k = key.trim().toLowerCase();
  return rows.find((r) => r.projectNumber.toLowerCase() === k) ?? rows.find((r) => r.projectNumber.toLowerCase().includes(k) || r.projectName.toLowerCase().includes(k));
}

/** Jalankan satu alat. Hasil berupa teks ringkas (maks. ~6.000 karakter). */
export async function runTool(name: string, input: Record<string, unknown>): Promise<string> {
  const today = getJakartaToday().getTime();
  switch (name) {
    case "cari_faq": {
      const hits = searchFaq(String(input.kata_kunci ?? ""), 3);
      if (!hits.length) return "Tidak ada FAQ yang cocok. Sarankan pengguna membuka menu Panduan.";
      return hits.map((f) => `T: ${f.q}\nJ: ${f.a}`).join("\n\n");
    }
    case "cari_project": {
      const { rows } = await getProjectPortfolio();
      const kw = String(input.kata_kunci ?? "").toLowerCase().trim();
      const min = typeof input.tertinggal_minimal_persen === "number" ? input.tertinggal_minimal_persen : null;
      const list = rows
        .filter((r) => !kw || [r.projectNumber, r.projectName, r.clientName, r.pic].some((v) => v.toLowerCase().includes(kw)))
        .filter((r) => !input.status || r.status === input.status)
        .filter((r) => !input.kesehatan || (r.status === "ONGOING" && r.summary.health === input.kesehatan))
        .filter((r) => min === null || (r.status === "ONGOING" && -r.summary.deviation >= min));
      if (!list.length) return "Tidak ada project yang cocok.";
      const on = list.filter((r) => r.status === "ONGOING");
      const overdue = on.filter((r) => r.summary.isOverdue).length;
      const behind = on.filter((r) => !r.summary.isOverdue && r.summary.deviation < 0).length;
      const why =
        on.length && (overdue || behind)
          ? ` Penyebabnya: ${[behind && `${behind} project progresnya tertinggal dari target`, overdue && `${overdue} project sudah lewat target selesai`].filter(Boolean).join(", ")}.`
          : "";
      return `Ada **${list.length} project**${list.length > 25 ? " (25 pertama ditampilkan)" : ""}.${why}\n` + list.slice(0, 25).map((r) => "- " + rowLine(r)).join("\n");
    }
    case "detail_project": {
      const { rows } = await getProjectPortfolio();
      const r = await findProject(rows, String(input.nomor_atau_nama ?? ""));
      if (!r) return "Project tidak ditemukan di cabang yang dapat dilihat pengguna.";
      const s = r.summary;
      const m = r.margin;
      const eq = await prisma.projectEquipment.findMany({
        where: { projectId: r.id, equipment: { deletedAt: null } },
        select: { endDate: true, equipment: { select: { name: true, nextCalibrationDate: true } } },
      });
      const eqWarn = eq.filter((u) => u.equipment.nextCalibrationDate.getTime() <= (u.endDate ?? new Date(r.targetEndDate)).getTime());
      return [
        rowLine(r),
        `Kategori ${r.categoryName}. Mulai ${date(r.startDate)}, sisa ${s.daysRemaining} hari${s.isOverdue ? " (lewat target)" : ""}. Progres terakhir diperbarui ${s.daysSinceUpdate === null ? "belum pernah" : `${s.daysSinceUpdate} hari lalu`}.`,
        `Keuangan: nilai kontrak ${rp(s.contractValue)}, sudah ditagih ${rp(s.invoiced)}, sudah dibayar ${rp(s.paid)}, piutang ${rp(s.outstanding)}, invoice lewat jatuh tempo ${s.overdueInvoiceCount} (${rp(s.overdueInvoiceAmount)}).`,
        `Biaya: RAB ${rp(s.budgetTotal)}, realisasi ${rp(s.costActual)} (${pct(s.budgetUsedPercent)} dari RAB). Margin rencana ${pct(m.plannedMarginPct)}, proyeksi akhir ${pct(m.forecastMarginPct)}, target ${pct(m.targetMarginPct)}.`,
        `Kendala terbuka ${s.openIssues} (${s.openHighIssues} berdampak tinggi). Tim ${r.teamSize} orang. Alat tercatat ${eq.length}${eqWarn.length ? `, ${eqWarn.length} kalibrasinya habis sebelum masa pakai selesai (${eqWarn.map((u) => u.equipment.name).join(", ")})` : ""}.`,
      ].join("\n");
    }
    case "ringkasan_portofolio": {
      const { rows } = await getProjectPortfolio();
      const on = rows.filter((r) => r.status === "ONGOING");
      const n = (h: string) => on.filter((r) => r.summary.health === h).length;
      const sum = (f: (r: PortfolioRow) => number) => on.reduce((a, r) => a + f(r), 0);
      return [
        `Project berjalan ${on.length}: sesuai rencana ${n("ON_TRACK")}, waspada ${n("WASPADA")}, kritis ${n("KRITIS")}. Selesai ${rows.filter((r) => r.status === "COMPLETED").length}.`,
        `Nilai kontrak berjalan ${rp(sum((r) => r.summary.contractValue))}. Piutang ${rp(sum((r) => r.summary.outstanding))}. Invoice lewat jatuh tempo ${sum((r) => r.summary.overdueInvoiceCount)} (${rp(sum((r) => r.summary.overdueInvoiceAmount))}).`,
        `Project kritis: ${on.filter((r) => r.summary.health === "KRITIS").map((r) => `${r.projectNumber} (${r.summary.healthReason})`).join("; ") || "tidak ada"}.`,
      ].join("\n");
    }
    case "sertifikasi_akan_habis": {
      const days = Math.min(Math.max(Number(input.hari) || 30, 1), 365);
      const rows = await prisma.personnelCertification.findMany({
        where: { ...RUNNING_CERT_WHERE, expiryDate: { lte: new Date(today + days * DAY) }, employee: { isActive: true } },
        select: { expiryDate: true, employee: { select: { name: true } }, category: { select: { name: true } } },
        orderBy: { expiryDate: "asc" },
        take: 40,
      });
      if (!rows.length) return `Tidak ada sertifikasi yang habis dalam ${days} hari.`;
      return rows
        .map((c) => `- ${c.employee.name}: ${c.category.name}, ${c.expiryDate!.getTime() < today ? "sudah habis" : "habis"} ${date(c.expiryDate)}`)
        .join("\n");
    }
    case "kalibrasi_alat": {
      const days = Math.min(Math.max(Number(input.hari) || 30, 1), 365);
      const rows = await prisma.equipment.findMany({
        where: { deletedAt: null, nextCalibrationDate: { lte: new Date(today + days * DAY) } },
        select: { name: true, assetNumber: true, nextCalibrationDate: true, pic: { select: { name: true } } },
        orderBy: { nextCalibrationDate: "asc" },
        take: 40,
      });
      if (!rows.length) return `Tidak ada alat yang kalibrasinya habis dalam ${days} hari.`;
      return rows
        .map((e) => `- ${e.name}${e.assetNumber ? ` (${e.assetNumber})` : ""}: ${e.nextCalibrationDate.getTime() < today ? "sudah habis" : "habis"} ${date(e.nextCalibrationDate)}, PIC ${e.pic.name}`)
        .join("\n");
    }
    case "daftar_tugas": {
      const tasks = await getTasks();
      const b = String(input.bagian ?? "");
      const list = b ? tasks.filter((t) => t.owner === b) : tasks;
      if (!list.length) return "Tidak ada tugas.";
      return list
        .slice(0, 30)
        .map((t) => `- [${OWNER_LABEL[t.owner]}${t.tone === "bad" ? ", mendesak" : ""}] ${t.subject}: ${t.title}`)
        .join("\n");
    }
    default:
      return "Alat tidak dikenal.";
  }
}
