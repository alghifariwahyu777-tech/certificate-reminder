import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { createReport } from "@/lib/pdf-kit";
import { currentPeriod } from "@/lib/hr";
import { daysUntil, reasonFromTermination } from "@/lib/hr-shared";
import { formatDate } from "@/lib/utils";

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");

/**
 * Upah dasar kompensasi: upah terbaru dari amandemen yang mulai di dalam periode kontrak, bila ada
 * (sumber: HC Hub, Kompensasi.gs upahKontrak_).
 */
export async function wageForContract(contractId: string): Promise<number> {
  const k = await prisma.employeeContract.findUnique({ where: { id: contractId } });
  if (!k) return 0;
  const am = await prisma.employeeContract.findFirst({
    where: { employeeId: k.employeeId, contractType: "AMANDEMEN", startDate: { gte: k.startDate, lte: k.endDate }, basicWage: { gt: 0 } },
    orderBy: { startDate: "desc" },
  });
  return Number((am ?? k).basicWage ?? 0);
}

export type CompCandidate = {
  employeeId: string;
  name: string;
  employeeType: string;
  contractId: string;
  contractNumber: string;
  startDate: string;
  endWorkDate: string; // usulan: tanggal efektif pemutusan, atau akhir kontrak
  reason: string;
  wage: number;
  why: string;
};

/**
 * Kandidat kompensasi (sumber: HC Hub, kandidatKompensasi_): PTT yang kontrak periode terakhirnya berakhir
 * dalam 30 hari atau sudah berakhir, atau yang punya pemutusan; dan belum punya kompensasi untuk kontrak itu.
 */
export async function getCompensationCandidates(): Promise<CompCandidate[]> {
  const emps = await prisma.employee.findMany({
    where: { employeeType: { in: ["PTT Reguler", "PTT Proyek"] } },
    include: {
      contracts: { select: { id: true, contractType: true, startDate: true, endDate: true, contractNumber: true }, where: { compensation: null } },
      terminations: { orderBy: { effectiveDate: "desc" }, take: 1 },
      compensations: { select: { contractId: true } },
    },
  });
  const out: CompCandidate[] = [];
  for (const e of emps) {
    const c = currentPeriod(e.contracts);
    if (!c) continue;
    const t = e.terminations[0];
    const termInPeriod = t && t.effectiveDate >= c.startDate && t.effectiveDate <= new Date(c.endDate.getTime() + 86_400_000);
    const ends = daysUntil(c.endDate);
    if (!termInPeriod && ends > 30) continue;
    if (!termInPeriod && !e.isActive && ends > 0) continue;
    // akhir kerja = sehari sebelum tanggal efektif pemutusan, atau tanggal akhir kontrak
    const endWork = termInPeriod ? new Date(t!.effectiveDate.getTime() - 86_400_000) : c.endDate;
    out.push({
      employeeId: e.id,
      name: e.name,
      employeeType: e.employeeType,
      contractId: c.id,
      contractNumber: c.contractNumber,
      startDate: iso(c.startDate),
      endWorkDate: iso(endWork < c.startDate ? c.startDate : endWork),
      reason: termInPeriod ? reasonFromTermination(t!.type) : "KONTRAK SELESAI",
      wage: await wageForContract(c.id),
      why: termInPeriod ? `${t!.type} efektif ${formatDate(t!.effectiveDate)}` : ends < 0 ? `Kontrak berakhir ${formatDate(c.endDate)}` : `Kontrak berakhir ${ends} hari lagi`,
    });
  }
  return out.sort((a, b) => a.endWorkDate.localeCompare(b.endWorkDate));
}

// ---- terbilang (angka ke kata, untuk BAST) ----
const SATUAN = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];
export function terbilang(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n < 12) return SATUAN[n];
  if (n < 20) return `${terbilang(n - 10)} belas`;
  if (n < 100) return `${terbilang(Math.floor(n / 10))} puluh ${terbilang(n % 10)}`.trim();
  if (n < 200) return `seratus ${terbilang(n - 100)}`.trim();
  if (n < 1000) return `${terbilang(Math.floor(n / 100))} ratus ${terbilang(n % 100)}`.trim();
  if (n < 2000) return `seribu ${terbilang(n - 1000)}`.trim();
  if (n < 1e6) return `${terbilang(Math.floor(n / 1000))} ribu ${terbilang(n % 1000)}`.trim();
  if (n < 1e9) return `${terbilang(Math.floor(n / 1e6))} juta ${terbilang(n % 1e6)}`.trim();
  return `${terbilang(Math.floor(n / 1e9))} miliar ${terbilang(n % 1e9)}`.trim();
}
const rupiahKata = (n: number) => `${terbilang(n).replace(/\s+/g, " ")} rupiah`.replace(/^./, (c) => c.toUpperCase());
const idr = (n: number) => `Rp ${Math.round(n).toLocaleString("id-ID")}`;

/** BAST pembayaran kompensasi (PDF). Isi umum; nama cabang dan penandatangan diambil dari data, tidak tertanam di kode. */
export async function bastPdf(id: string): Promise<{ name: string; pdf: Buffer } | null> {
  const k = await prisma.employeeCompensation.findUnique({ where: { id }, include: { employee: { include: { project: true, branch: true } }, contract: true } });
  if (!k) return null;
  const branchName = k.employee.branch?.name || null;
  const r = createReport({
    title: `BAST Kompensasi ${k.employee.name}`,
    headerLeft: "Berita Acara Serah Terima",
    headerRight: k.bastNumber || "",
    headerRightSub: k.bastDate ? formatDate(k.bastDate) : "",
    footer: `PT Sucofindo (Persero)${branchName ? `  |  ${branchName}` : ""}  |  Dokumen kepegawaian, rahasia`,
  });
  const { doc, left, width } = r;
  doc.font("PJS-Bold").fontSize(13).text("BERITA ACARA SERAH TERIMA", left, doc.y, { width, align: "center" });
  doc.font("PJS").fontSize(10).text("PEMBAYARAN KOMPENSASI BERAKHIRNYA PKWT", left, doc.y + 2, { width, align: "center" });
  doc.font("PJS").fontSize(10).text(`Nomor: ${k.bastNumber || "-"}`, left, doc.y + 2, { width, align: "center" });
  doc.moveDown(1.2);
  r.paragraph(`Pada tanggal ${k.bastDate ? formatDate(k.bastDate) : "........"}, PT Sucofindo (Persero) menyerahkan dan pegawai di bawah ini menerima uang kompensasi atas berakhirnya Perjanjian Kerja Waktu Tertentu (PKWT) sesuai ketentuan peraturan perundang-undangan, dengan rincian:`);
  doc.moveDown(0.5);
  r.keyValues([
    ["Nama", k.employee.name],
    ["NIK", k.employee.nik || "-"],
    ["NPP", k.employee.employeeId || "-"],
    ["Jabatan", k.contract.position || k.employee.position || "-"],
    ["Status", `Pegawai Tidak Tetap (${k.employee.employeeType})`],
    ["Project", k.employee.project?.projectName || "-"],
    ["Nomor PKWT", k.contract.contractNumber],
    ["Masa kontrak", `${formatDate(k.contract.startDate)} s.d. ${formatDate(k.contract.endDate)}`],
    ["Akhir bekerja", `${formatDate(k.endWorkDate)} (${k.reason.toLowerCase()})`],
    ["Masa kerja", `${k.serviceMonths} bulan ${k.serviceDays} hari`],
    ["Upah dasar", idr(Number(k.wage))],
  ], 120);
  r.section("Perhitungan");
  r.keyValues([
    ["Kompensasi bulan", `${idr(Number(k.wageMonths))} (${k.serviceMonths}/12 x upah)`],
    ["Kompensasi hari", `${idr(Number(k.wageDays))} (${k.serviceDays} hari)`],
    ["Jumlah", idr(Number(k.total))],
    ["Dibayarkan (dibulatkan)", idr(Number(k.rounded))],
  ], 150);
  r.paragraph(`Terbilang: ${rupiahKata(Number(k.rounded))}.`, { bold: true });
  doc.moveDown(1);
  r.paragraph("Dengan ditandatanganinya berita acara ini, kedua belah pihak menyatakan pembayaran kompensasi telah diterima dengan baik dan tidak ada tuntutan apa pun di kemudian hari terkait kompensasi tersebut.");
  doc.moveDown(2.5);
  const y = doc.y;
  const col = width / 2;
  doc.font("PJS").fontSize(10).text("Yang menerima,", left, y, { width: col, align: "center" }).text("Yang menyerahkan,", left + col, y, { width: col, align: "center" });
  doc.moveDown(4);
  const y2 = doc.y;
  doc.font("PJS-Bold").text(k.employee.name, left, y2, { width: col, align: "center" }).text("PT Sucofindo (Persero)", left + col, y2, { width: col, align: "center" });
  const pdf = await r.finish();
  return { name: `BAST_Kompensasi_${k.employee.name.replace(/[^\w]+/g, "_")}.pdf`, pdf };
}

/** Rekap kompensasi format Excel pusat (kolom sesuai Kompensasi.gs buatXlsxKompensasi_). */
export async function compensationXlsx(): Promise<Buffer> {
  const rows = await prisma.employeeCompensation.findMany({ include: { employee: { include: { project: true } }, contract: true }, orderBy: { endWorkDate: "asc" } });
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Kompensasi");
  const header = ["No", "Nama", "NIK", "NPP", "Status", "Proyek", "Unit Kerja", "No. Kontrak", "Tgl Pembuatan Kontrak", "Mulai", "Tgl Akhir Kerja", "Per Tanggal", "Periode Bulan", "Alasan Berhenti", "Upah", "MK Bulan", "MK Hari", "UPMK Bulan", "UPMK Hari", "Total", "Pembulatan", "No. BAST", "Status Pembayaran"];
  ws.addRow(header).font = { bold: true };
  rows.forEach((k, i) => {
    const calc = new Date(k.endWorkDate.getTime() + 86_400_000);
    ws.addRow([i + 1, k.employee.name, k.employee.nik || "", k.employee.employeeId || "", "Pegawai Tidak Tetap (PTT)", k.employee.project?.projectName || "", k.employee.workUnit || "", k.contract.contractNumber, k.contract.issueDate, k.contract.startDate, k.endWorkDate, calc, k.endWorkDate.getUTCMonth() + 1, k.reason, Number(k.wage), k.serviceMonths, k.serviceDays, Number(k.wageMonths), Number(k.wageDays), Number(k.total), Number(k.rounded), k.bastNumber || "", k.status === "DIBAYAR" ? `Dibayar ${k.paidDate ? formatDate(k.paidDate) : ""}` : k.status === "BAST_TTD" ? "BAST ditandatangani" : "BAST dibuat"]);
  });
  [9, 10, 11, 12].forEach((c) => (ws.getColumn(c).numFmt = "dd/mm/yyyy"));
  [15, 18, 19, 20, 21].forEach((c) => (ws.getColumn(c).numFmt = "#,##0"));
  ws.columns.forEach((c) => (c.width = 16));
  ws.getColumn(2).width = 28;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/**
 * Formulir Rincian PKWT (Excel) untuk kontrak terpilih — kolom mengikuti format pusat
 * (sumber: HC Hub, PKWT.gs buatFormulirXlsx_). Menggantikan pengisian manual formulir.
 */
export async function pkwtFormXlsx(contractIds: string[]): Promise<Buffer> {
  const list = await prisma.employeeContract.findMany({ where: { id: { in: contractIds } }, include: { employee: true }, orderBy: { issueDate: "asc" } });
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Rincian PKWT");
  const header = ["No", "Unit Kerja", "Lokasi Penempatan", "NPP", "Nomor Kontrak", "Tanggal Pembuatan", "Nama Sesuai KTP", "Tempat Lahir", "Tanggal Lahir", "Usia", "Jenis Kelamin", "Agama", "NIK", "NPWP", "Alamat KTP", "Pendidikan", "Jurusan", "Posisi", "Tingkat", "Mulai", "Selesai", "Upah Pokok", "Tunjangan Kehadiran", "Potongan Ketidakhadiran", "Tunjangan Lain", "No. HP", "Email"];
  ws.addRow(header).font = { bold: true };
  list.forEach((c, i) => {
    const e = c.employee;
    const age = e.birthDate ? Math.floor((c.issueDate.getTime() - e.birthDate.getTime()) / (365.25 * 86_400_000)) : "";
    const other = c.otherAllowances ? (JSON.parse(c.otherAllowances) as { name: string; amount: number }[]).map((o) => `${o.name}: ${o.amount.toLocaleString("id-ID")}`).join("; ") : "";
    ws.addRow([i + 1, e.workUnit || "", e.workLocation || "", e.employeeId || "", c.contractNumber, c.issueDate, e.name, e.birthPlace || "", e.birthDate || "", age, e.gender || "", e.religion || "", e.nik || "", e.npwp || "", e.address || "", e.education || "", e.major || "", c.position || e.position || "", e.jobLevel || "", c.startDate, c.endDate, Number(c.basicWage ?? 0), Number(c.attendanceAllowance ?? 0), Number(c.absenceDeduction ?? 0), other, e.phone || "", e.email]);
  });
  [6, 9, 20, 21].forEach((c) => (ws.getColumn(c).numFmt = "dd/mm/yyyy"));
  [22, 23, 24].forEach((c) => (ws.getColumn(c).numFmt = "#,##0"));
  ws.columns.forEach((c) => (c.width = 15));
  ws.getColumn(7).width = 28;
  ws.getColumn(13).numFmt = "@";
  return Buffer.from(await wb.xlsx.writeBuffer());
}
