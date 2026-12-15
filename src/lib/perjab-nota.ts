import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { ensureCoaMaster } from "@/lib/coa";
import { cellText } from "@/lib/excel-import-shared";

/**
 * Rekapitulasi nota perjab UMK (sumber: KOMPAS 12_nota.js dan Template_Rekap_Nota_Perjab_UMK_KOMPAS.xlsx).
 * Satu sheet = satu perjab UMK. Kolom: KODE NOTA, NO AKUN, DESKRIPSI BIAYA, CLIENT, ATAS NAMA, NO RAB, PORTO, TGL MULAI, TGL SELESAI, JUMLAH.
 * Format lama (tanpa kolom NO AKUN) tetap terbaca: akun ditebak dari jenis biaya pada deskripsi.
 */

export type NotaLine = {
  row: number;
  code: string;
  account: string; // dari kolom NO AKUN atau tebakan dari deskripsi
  accountGuessed: boolean;
  description: string;
  client: string;
  onBehalf: string;
  projectNo: string;
  start: string;
  end: string;
  amount: number;
  /** usulan project: cocok NO RAB, atau satu-satunya project klien yang periodenya mencakup tanggal nota */
  projectId: string | null;
  how: "rab" | "client" | "client-period" | "many" | "none" | "non-cost";
  candidates: string[];
};
export type NotaDoc = {
  sheet: string;
  number: string; // nomor perjab seperti tertulis (mis. P021/KDI-BIP/UMK/XI/2026)
  umkNumber: string; // tanpa awalan P
  date: string;
  umkAmount: number;
  total: number;
  division: string | null;
  lines: NotaLine[];
  existing: { id: string; status: string; amount: number; requester: string | null } | null;
  problems: string[];
};

const MONTHS: Record<string, number> = { januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6, juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12, jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, agu: 8, ags: 8, agt: 8, sep: 9, okt: 10, nov: 11, des: 12 };
const iso = (y: number | string, m: number | string, d: number | string) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const validIso = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime()) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

function dateOf(v: ExcelJS.CellValue): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number") return new Date(Date.UTC(1899, 11, 30) + v * 86_400_000).toISOString().slice(0, 10);
  if (v && typeof v === "object" && "result" in v) return dateOf((v as { result: ExcelJS.CellValue }).result);
  const t = cellText(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  let m = t.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (m && MONTHS[m[2].toLowerCase()]) { const s = iso(m[3], MONTHS[m[2].toLowerCase()], m[1]); return validIso(s) ? s : ""; }
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) { const s = iso(m[3], m[2], m[1]); return validIso(s) ? s : ""; }
  return "";
}
const numOf = (v: ExcelJS.CellValue): number => {
  if (typeof v === "number") return v;
  if (v && typeof v === "object" && "result" in v) return numOf((v as { result: ExcelJS.CellValue }).result);
  const s = cellText(v).replace(/[^0-9,-]/g, "").split(",")[0];
  return s ? Number(s) || 0 : 0;
};
const T = (v: ExcelJS.CellValue) => cellText(v).replace(/ /g, " ").trim();
const U = (v: ExcelJS.CellValue) => T(v).toUpperCase().replace(/\s+/g, " ");
export const normKey = (s: string) => s.toUpperCase().replace(/\b(PT|CV|UD|TBK)\b\.?/g, " ").replace(/[^A-Z0-9]+/g, " ").trim();

/** Tebakan akun dari jenis biaya (sumber: KOMPAS ntAkunRule). */
export function accountRule(desc: string): string {
  const x = ` ${desc.toLowerCase()} `;
  if (x.includes(" pph 23") || x.includes(" pph23")) return "2163";
  if (x.includes(" pph 22")) return "2167";
  if (x.includes(" ppn wapu")) return "2177";
  if (x.includes(" ppn")) return "0681";
  if (x.includes("helper")) return "4155";
  if (x.includes("kompensasi") || x.includes("kompensai") || x.includes("sppd")) return "4302";
  if (x.includes("kirim")) return "4712";
  if (x.includes("bbm") || x.includes("mobil operasional")) return "4545";
  if (x.includes("makan")) return "4153";
  if (x.includes("sewa kendaraan")) return "4542";
  if (x.includes("sewa tenda")) return "4536";
  if (x.includes("tenaga ahli")) return "4231";
  if (x.includes("parkir") || x.includes("pas masuk") || x.includes("antrian") || x.includes("penyeberangan")) return "4432";
  return "";
}

/** Bidang dari nomor perjab/UMK (BITU, BIP, KACAB, MRW). */
export function divisionFromNumber(no: string): string | null {
  const u = no.toUpperCase();
  return u.includes("BITU") ? "BITU" : u.includes("BIP") ? "BIP" : u.includes("KACAB") ? "KACAB" : u.includes("MRW") || u.includes("MOROWALI") ? "MRW" : null;
}

type Raw = Omit<NotaDoc, "existing" | "problems" | "lines" | "division"> & { lines: Omit<NotaLine, "projectId" | "how" | "candidates">[] };

function readSheet(ws: ExcelJS.Worksheet): Raw | null {
  type Cols = { code?: number; account?: number; desc?: number; client?: number; onBehalf?: number; rab?: number; porto?: number; start?: number; end?: number; amount?: number };
  const headers: { row: number; c: Cols }[] = [];
  ws.eachRow((row, r) => {
    let has = false;
    row.eachCell((c) => { if (U(c.value) === "KODE NOTA") has = true; });
    if (!has) return;
    const c: Cols = {};
    row.eachCell((cell, n) => {
      const u = U(cell.value);
      if (u === "KODE NOTA") c.code = n;
      else if (u === "NO AKUN") c.account = n;
      else if (u.startsWith("DESKRIPSI")) c.desc = n;
      else if (u === "CLIENT") c.client = n;
      else if (u === "ATAS NAMA") c.onBehalf = n;
      else if (u === "NO RAB" || u === "NOMOR PROJECT") c.rab = n;
      else if (u === "PORTO") c.porto = n;
      else if (u === "TGL MULAI") c.start = n;
      else if (u === "TGL SELESAI") c.end = n;
      else if (u.startsWith("JUMLAH")) c.amount = n;
    });
    if (c.desc !== undefined && c.amount !== undefined) headers.push({ row: r, c });
  });
  if (!headers.length) return null;
  const first = headers[0].row;
  let number = "";
  let date = "";
  let umk = 0;
  for (let r = 1; r < first; r++) {
    const row = ws.getRow(r);
    const cells: { n: number; v: ExcelJS.CellValue }[] = [];
    row.eachCell((c, n) => cells.push({ n, v: c.value }));
    cells.forEach(({ n, v }) => {
      const t = T(v);
      const u = t.toUpperCase();
      const after = (): ExcelJS.CellValue => {
        const i = t.indexOf(":");
        if (i >= 0 && t.slice(i + 1).trim()) return t.slice(i + 1).trim();
        for (const x of cells) {
          if (x.n <= n) continue;
          const z = U(x.v);
          if (z === "" || z === ":" || z.startsWith("NILAI") || z.startsWith("JUMLAH") || z.startsWith("TANGGAL")) continue;
          return x.v;
        }
        return "";
      };
      if (u.startsWith("NOMOR") && !number) { const a = T(after()); if (a.includes("/")) number = a; }
      else if (u.startsWith("TANGGAL") && !date) date = dateOf(after());
      else if ((u.startsWith("NILAI UMK") || (u.startsWith("UMK") && t.includes(":"))) && !umk) umk = Math.round(numOf(after()));
    });
  }
  let col = headers[0].c;
  const lines: Raw["lines"] = [];
  let ended = false;
  for (let r = first + 1; r <= ws.rowCount && !ended; r++) {
    const h = headers.find((x) => x.row === r);
    if (h) { col = h.c; continue; }
    const row = ws.getRow(r);
    const get = (n?: number) => (n === undefined ? null : row.getCell(n).value);
    const d = T(get(col.desc));
    const du = d.toUpperCase();
    if (du === "TOTAL") { ended = true; break; }
    if (du === "UMK" || du === "PENGEMBALIAN" || !d) {
      if (!umk && du === "UMK") umk = Math.round(numOf(get(col.amount)));
      continue;
    }
    const amount = Math.round(numOf(get(col.amount)));
    if (!amount || /\(contoh\)/i.test(d)) continue;
    const accRaw = T(get(col.account)).replace(/[^0-9]/g, "");
    let client = T(get(col.client));
    let desc = d;
    if (col.account === undefined && !client) {
      // format lama: "Biaya BBM PT Klien a.n Nama (01/11/2026)"
      const m = d.match(/\s(PT\.?\s.+?)(\s+a\.?n\.?\s.*)?(\s*\(.*\))?$/i);
      if (m) client = m[1].trim();
    }
    if (!desc) desc = "-";
    const account = accRaw ? accRaw.padStart(4, "0").slice(-4) : accountRule(d);
    lines.push({
      row: r,
      code: T(get(col.code)),
      account,
      accountGuessed: !accRaw && !!account,
      description: desc.slice(0, 300),
      client: client.slice(0, 150),
      onBehalf: T(get(col.onBehalf)).slice(0, 100),
      projectNo: T(get(col.rab)),
      start: dateOf(get(col.start)),
      end: dateOf(get(col.end)),
      amount,
    });
  }
  return { sheet: ws.name, number, umkNumber: number.replace(/^P\s*/i, ""), date, umkAmount: umk, total: lines.reduce((s, l) => s + l.amount, 0), lines };
}

export async function parseRekapNota(buffer: Buffer): Promise<{ docs: NotaDoc[]; skipped: string[]; projects: { id: string; number: string; name: string; client: string }[]; accounts: { code: string; name: string; isCost: boolean }[] }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  await ensureCoaMaster();
  const raws: Raw[] = [];
  const skipped: string[] = [];
  for (const ws of wb.worksheets) {
    if (/^daftar/i.test(ws.name) || /petunjuk/i.test(ws.name)) continue;
    const r = readSheet(ws);
    if (r && r.lines.length) raws.push(r);
    else skipped.push(ws.name);
  }
  if (!raws.length) throw new Error("Tidak ada sheet rekap nota yang terbaca. Sheet harus punya kolom KODE NOTA, DESKRIPSI BIAYA, dan JUMLAH.");
  const [projects, accounts, umks] = await Promise.all([
    prisma.project.findMany({ where: { deletedAt: null }, select: { id: true, projectNumber: true, projectName: true, clientName: true, startDate: true, targetEndDate: true, actualEndDate: true, status: true } }),
    prisma.coaAccount.findMany({ select: { code: true, name: true, isCost: true }, orderBy: { code: "asc" } }),
    prisma.costDocument.findMany({ where: { type: "UMK", status: { not: "BATAL" }, number: { in: raws.map((r) => r.umkNumber).filter(Boolean) } }, select: { id: true, number: true, status: true, amount: true, requester: true } }),
  ]);
  const acc = new Map(accounts.map((a) => [a.code, a]));
  const byNo = new Map(projects.map((p) => [p.projectNumber.trim().toLowerCase(), p]));
  const byClient = new Map<string, typeof projects>();
  for (const p of projects) {
    const k = normKey(p.clientName);
    if (k) byClient.set(k, [...(byClient.get(k) ?? []), p]);
  }
  const covers = (p: (typeof projects)[number], d: string) => {
    if (!d) return true;
    const t = new Date(`${d}T00:00:00Z`).getTime();
    const s = p.startDate ? p.startDate.getTime() - 31 * 86_400_000 : -Infinity;
    const e = (p.actualEndDate ?? p.targetEndDate).getTime() + 31 * 86_400_000;
    return t >= s && t <= e;
  };

  const docs: NotaDoc[] = raws.map((r) => {
    const problems: string[] = [];
    if (!r.number) problems.push("nomor perjab tidak terbaca");
    if (!r.date) problems.push("tanggal tidak terbaca");
    if (!(r.umkAmount > 0)) problems.push("nilai UMK tidak terbaca");
    const ex = umks.find((u) => u.number === r.umkNumber);
    const lines: NotaLine[] = r.lines.map((l) => {
      const a = acc.get(l.account);
      if (a && !a.isCost) return { ...l, projectId: null, how: "non-cost", candidates: [] };
      const p = l.projectNo ? byNo.get(l.projectNo.toLowerCase()) : undefined;
      if (p) return { ...l, projectId: p.id, how: "rab", candidates: [p.id] };
      const k = normKey(l.client);
      let pool = k ? byClient.get(k) ?? [] : [];
      if (!pool.length && k.length >= 4) pool = projects.filter((x) => normKey(x.clientName).includes(k) || k.includes(normKey(x.clientName)));
      if (pool.length === 1) return { ...l, projectId: pool[0].id, how: "client", candidates: [pool[0].id] };
      const inPeriod = pool.filter((x) => covers(x, l.start || r.date));
      if (inPeriod.length === 1) return { ...l, projectId: inPeriod[0].id, how: "client-period", candidates: pool.map((x) => x.id) };
      return { ...l, projectId: null, how: pool.length ? "many" : "none", candidates: (inPeriod.length ? inPeriod : pool).map((x) => x.id) };
    });
    return {
      sheet: r.sheet, number: r.number, umkNumber: r.umkNumber, date: r.date, umkAmount: r.umkAmount, total: r.total, lines, problems,
      division: divisionFromNumber(r.number),
      existing: ex ? { id: ex.id, status: ex.status, amount: Number(ex.amount ?? 0), requester: ex.requester } : null,
    };
  });
  return {
    docs,
    skipped,
    projects: projects.filter((p) => p.status === "ONGOING" || docs.some((d) => d.lines.some((l) => l.candidates.includes(p.id)))).map((p) => ({ id: p.id, number: p.projectNumber, name: p.projectName, client: p.clientName })),
    accounts: accounts.map((a) => ({ code: a.code, name: a.name, isCost: a.isCost })),
  };
}

/** Template rekap nota (tata letak KOMPAS), satu sheet per perjab; daftar akun dan project dari SIMPRO. */
export async function rekapNotaTemplateXlsx(): Promise<Buffer> {
  await ensureCoaMaster();
  const [accounts, projects] = await Promise.all([
    prisma.coaAccount.findMany({ orderBy: [{ isCost: "desc" }, { sortOrder: "asc" }], select: { code: true, name: true, isCost: true } }),
    prisma.project.findMany({ where: { deletedAt: null, status: "ONGOING" }, orderBy: { projectNumber: "asc" }, select: { projectNumber: true, projectName: true, clientName: true } }),
  ]);
  const wb = new ExcelJS.Workbook();
  const navy = "FF123F6B";
  const thin = { style: "thin" as const, color: { argb: "FF94A3B8" } };
  const box = { top: thin, left: thin, bottom: thin, right: thin };
  const ws = wb.addWorksheet("Perjab 1", { views: [{ showGridLines: false }], pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  const widths: Record<string, number> = { A: 1, B: 11, C: 9, D: 32, E: 22, F: 20, G: 18, H: 9, I: 12, J: 12, K: 16, L: 1 };
  Object.entries(widths).forEach(([c, w]) => { ws.getColumn(c).width = w; });
  ws.mergeCells("D2:K2");
  ws.getCell("D2").value = "PT SUCOFINDO";
  ws.getCell("D2").font = { bold: true, size: 12 };
  ws.mergeCells("D3:K3");
  ws.getCell("D3").value = "REKAPITULASI NOTA REALISASI UMK";
  ws.getCell("D3").font = { bold: true, size: 13, color: { argb: navy } };
  ws.getCell("B4").value = "NOMOR";
  ws.getCell("C4").value = ":";
  ws.getCell("D4").value = "P001/KDI-BIP/UMK/XII/2026";
  ws.getCell("D4").font = { italic: true, color: { argb: "FF64748B" } };
  ws.mergeCells("F4:I4");
  ws.getCell("F4").value = "NILAI UMK";
  ws.mergeCells("J4:K4");
  ws.getCell("J4").numFmt = "#,##0";
  ws.getCell("B5").value = "TANGGAL";
  ws.getCell("C5").value = ":";
  ws.getCell("D5").numFmt = "dd/mm/yyyy";
  ws.mergeCells("F5:I5");
  ws.getCell("F5").value = "JUMLAH NOTA";
  ws.mergeCells("J5:K5");
  ws.getCell("J5").value = { formula: 'COUNTIF(B9:B32,"P*")' };
  ["B4", "B5", "F4", "F5"].forEach((a) => { ws.getCell(a).font = { bold: true }; });
  ["D4", "D5", "J4", "J5"].forEach((a) => { ws.getCell(a).border = { bottom: thin }; });

  const head1 = ["KODE NOTA", "NO AKUN", "DESKRIPSI BIAYA", "CLIENT", "", "NO RAB", "PORTO", "TGL MULAI", "TGL SELESAI", "JUMLAH (Rp)"];
  const head2 = ["KODE NOTA", "NO AKUN", "DESKRIPSI BIAYA", "CLIENT", "ATAS NAMA", "NO RAB", "PORTO", "TGL MULAI", "TGL SELESAI", "JUMLAH (Rp)"];
  const section = (r: number, title: string, head: string[], from: number, to: number) => {
    ws.mergeCells(`B${r}:K${r}`);
    ws.getCell(`B${r}`).value = title;
    ws.getCell(`B${r}`).font = { bold: true, color: { argb: navy } };
    const hr = ws.getRow(r + 1);
    head.forEach((h, i) => { hr.getCell(i + 2).value = h || null; });
    if (!head[4]) ws.mergeCells(`E${r + 1}:F${r + 1}`);
    hr.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 9 };
    hr.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    hr.height = 24;
    for (let c = 2; c <= 11; c++) { hr.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: navy } }; hr.getCell(c).border = box; }
    for (let x = from; x <= to; x++) {
      const row = ws.getRow(x);
      if (!head[4]) ws.mergeCells(`E${x}:F${x}`);
      row.getCell(2).value = { formula: `IFERROR(IF(OR(D${x}="",LEFT(D${x},3)="PPh"),"",LEFT($D$4,FIND("/",$D$4)-1)&"- "&TEXT(COUNTIF(B$8:B${x - 1},"P*")+1,"00")),"")` };
      for (let c = 2; c <= 11; c++) row.getCell(c).border = box;
      row.getCell(3).numFmt = "@";
      row.getCell(9).numFmt = "dd/mm/yyyy";
      row.getCell(10).numFmt = "dd/mm/yyyy";
      row.getCell(11).numFmt = "#,##0;[Red]-#,##0";
      row.getCell(3).dataValidation = { type: "list", allowBlank: true, formulae: [`'Daftar Akun'!$A$2:$A$${accounts.length + 1}`], showErrorMessage: false };
      row.getCell(7).dataValidation = { type: "list", allowBlank: true, formulae: [`'Daftar Project'!$A$2:$A$${Math.max(2, projects.length + 1)}`], showErrorMessage: false };
    }
  };
  section(7, "BAGIAN 1  -  BIAYA NOTA", head1, 9, 22);
  section(23, "BAGIAN 2  -  BIAYA PEGAWAI (KOMPENSASI / SPPD)", head2, 25, 32);
  const foot = (r: number, label: string, formula: string, bold = false) => {
    ws.mergeCells(`B${r}:J${r}`);
    ws.getCell(`B${r}`).value = label;
    ws.getCell(`B${r}`).alignment = { horizontal: "right" };
    ws.getCell(`K${r}`).value = { formula };
    ws.getCell(`K${r}`).numFmt = "#,##0;[Red]-#,##0";
    ws.getRow(r).font = { bold };
    for (let c = 2; c <= 11; c++) ws.getRow(r).getCell(c).border = box;
  };
  foot(33, "TOTAL", "SUM(K9:K22)+SUM(K25:K32)", true);
  foot(34, "UMK", "J4");
  foot(35, "PENGEMBALIAN", "K34-K33", true);
  ws.getCell("G37").value = "Kota";
  ws.getCell("G38").value = "Tanggal";
  ws.getCell("B40").value = "Dibuat oleh:";
  ws.getCell("G40").value = "Mengetahui:";
  ws.getCell("B45").value = "(                                          )";
  ws.getCell("G45").value = "(                                          )";
  ws.getCell("B46").value = "Pembuat rekap nota";
  ws.getCell("G46").value = "Jabatan";
  // contoh pengisian (dihapus pengguna)
  const ex = ws.getRow(9);
  ex.getCell(3).value = "4545";
  ex.getCell(4).value = "BBM mobil operasional (contoh)";
  ex.getCell(5).value = "PT Contoh Klien";
  ex.getCell(11).value = 350000;
  ex.font = { italic: true, color: { argb: "FF64748B" } };

  const la = wb.addWorksheet("Daftar Akun");
  la.columns = [{ header: "No Akun", width: 10 }, { header: "Nama Akun", width: 52 }, { header: "Jenis", width: 14 }];
  la.getRow(1).font = { bold: true };
  for (const a of accounts) la.addRow([a.code, a.name, a.isCost ? "Biaya" : "Non biaya"]);
  la.getColumn(1).numFmt = "@";
  const lp = wb.addWorksheet("Daftar Project");
  lp.columns = [{ header: "No RAB (nomor project)", width: 24 }, { header: "Nama Project", width: 60 }, { header: "Klien", width: 36 }];
  lp.getRow(1).font = { bold: true };
  for (const p of projects) lp.addRow([p.projectNumber, p.projectName, p.clientName]);
  const g = wb.addWorksheet("Petunjuk");
  g.getColumn(1).width = 120;
  [
    "Petunjuk rekap nota perjab UMK",
    "1. Satu sheet = satu perjab UMK. Salin sheet \"Perjab 1\" (klik kanan > Move or Copy > Create a copy) untuk perjab berikutnya; nama sheet bebas.",
    "2. NOMOR diisi nomor perjab: huruf P + nomor UMK (contoh P021/KDI-BIP/UMK/XI/2026). SIMPRO mencocokkan UMK dari nomor tanpa huruf P.",
    "3. Isi TANGGAL perjab dan NILAI UMK. KODE NOTA terisi otomatis dari nomor perjab.",
    "4. Bagian 1 untuk biaya nota (BBM, sewa, kirim sampel, dan sebagainya). Bagian 2 untuk biaya pegawai (kompensasi, SPPD) dengan nama pegawai di kolom ATAS NAMA.",
    "5. NO AKUN dipilih dari sheet Daftar Akun. Bila kosong, SIMPRO menebak akun dari deskripsi dan Anda memeriksanya saat impor.",
    "6. NO RAB diisi nomor project dari sheet Daftar Project. Bila kosong, project dicari dari nama CLIENT dan tanggal nota; yang belum pasti dipilih saat impor.",
    "7. Potongan pajak (PPh 23 wapu, akun 2163) atau pengembalian ditulis sebagai angka negatif dengan akun non biaya.",
    "8. PENGEMBALIAN = NILAI UMK - TOTAL. Sisa dana dicatat otomatis sebagai catatan bila tidak sama.",
    "Baris contoh bercetak miring di Perjab 1 dihapus sebelum diimpor.",
  ].forEach((t, i) => { const r = g.addRow([t]); if (i === 0) r.font = { bold: true, size: 13 }; r.alignment = { wrapText: true }; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
