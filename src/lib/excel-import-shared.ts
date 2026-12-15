import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";

/** Ringkasan hasil periksa/simpan impor Excel sederhana (alat, klien). */
export type SimpleImportRow = { row: number; name: string; action: "BARU" | "DIPERBARUI" | "GALAT"; message?: string };
export type SimpleImportSummary = { totalRows: number; created: number; updated: number; errors: number; saved: boolean; rows: SimpleImportRow[] };

export type Column = { key: string; header: string; width: number; required?: boolean; date?: boolean; note?: string };

export function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("text" in v) return String((v as { text: string }).text).trim();
    if ("result" in v) return cellText((v as { result: ExcelJS.CellValue }).result);
    if ("formula" in v || "sharedFormula" in v) return ""; // rumus tanpa hasil tersimpan

    if ("richText" in v) return (v as { richText: { text: string }[] }).richText.map((t) => t.text).join("").trim();
  }
  return String(v).trim();
}

/** dd/mm/yyyy, yyyy-mm-dd, atau tanggal Excel → yyyy-mm-dd */
export function toIsoDate(s: string): string | null {
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  if (/^\d{5}$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Number(s) * 86_400_000).toISOString().slice(0, 10);
  return null;
}

/** Baca baris data; kolom dicocokkan dari judul (tanda * diabaikan) sehingga urutan kolom boleh berubah. */
export function readRows(ws: ExcelJS.Worksheet, columns: Column[]): { row: number; data: Record<string, string> }[] {
  const map = new Map<number, string>();
  ws.getRow(1).eachCell((cell, col) => {
    const h = cellText(cell.value).replace(/\*/g, "").trim().toLowerCase();
    const c = columns.find((x) => x.header.toLowerCase() === h);
    if (c) map.set(col, c.key);
  });
  const out: { row: number; data: Record<string, string> }[] = [];
  ws.eachRow((r, n) => {
    if (n === 1) return;
    const data: Record<string, string> = {};
    map.forEach((key, col) => {
      const v = cellText(r.getCell(col).value);
      if (v) data[key] = v;
    });
    if (Object.keys(data).length) out.push({ row: n, data });
  });
  return out;
}

/** Sheet data bergaya seragam: judul biru, catatan per kolom, baris contoh miring. */
export function addDataSheet(wb: ExcelJS.Workbook, name: string, columns: Column[], example: Record<string, unknown>) {
  const ws = wb.addWorksheet(name);
  ws.columns = columns.map((c) => ({ header: c.header + (c.required ? " *" : ""), key: c.key, width: c.width }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF123F6B" } };
  head.alignment = { vertical: "middle", wrapText: true };
  head.height = 30;
  // catatan kolom ditulis di sheet Petunjuk, bukan komentar sel: komentar sering rusak bila file disimpan ulang aplikasi lain
  columns.forEach((c, i) => {
    if (c.date) ws.getColumn(i + 1).numFmt = "dd/mm/yyyy";
  });
  ws.addRow(example);
  ws.getRow(2).font = { italic: true, color: { argb: "FF64748B" } };
  ws.views = [{ state: "frozen", xSplit: 1, ySplit: 1 }];
  return ws;
}

export function addGuideSheet(wb: ExcelJS.Workbook, lines: string[], columns: Column[] = []) {
  const info = wb.addWorksheet("Petunjuk");
  info.columns = [{ width: 30 }, { width: 100 }];
  lines.forEach((t, i) => {
    const row = info.addRow([t]);
    if (i === 0) row.font = { bold: true, size: 13 };
    info.mergeCells(row.number, 1, row.number, 2);
  });
  if (columns.length) {
    info.addRow([]);
    const h = info.addRow(["Kolom", "Keterangan"]);
    h.font = { bold: true, color: { argb: "FFFFFFFF" } };
    h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF123F6B" } };
    for (const c of columns) {
      const r = info.addRow([c.header + (c.required ? " *" : ""), [c.required ? "Wajib." : "Boleh kosong.", c.date ? "Tanggal (dd/mm/yyyy)." : "", c.note || ""].filter(Boolean).join(" ")]);
      r.getCell(2).alignment = { wrapText: true, vertical: "top" };
      r.getCell(1).alignment = { vertical: "top" };
    }
  }
}

export async function loadSheet(buffer: Buffer, preferred: string): Promise<ExcelJS.Worksheet> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const ws = wb.getWorksheet(preferred) || wb.worksheets[0];
  if (!ws) throw new Error(`Sheet ${preferred} tidak ditemukan.`);
  return ws;
}

/** "1.500.000", "1,500,000", "Rp 1.500.000,50" atau angka Excel → number; null bila tidak terbaca. */
export function parseAmount(s: string | undefined): number | null {
  if (!s) return null;
  let t = s.replace(/rp\.?/i, "").replace(/\s/g, "");
  const neg = /^-|^\(.*\)$/.test(t);
  t = t.replace(/[()\-]/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");
  else t = t.replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

/** Project cabang aktif, dicari dengan nomor project (tanpa beda huruf besar/kecil). */
export async function projectLookup() {
  const list = await prisma.project.findMany({
    where: { deletedAt: null },
    select: { id: true, projectNumber: true, projectName: true, usePackages: true, simpleTracking: true, packages: { select: { id: true, name: true } } },
  });
  const map = new Map(list.map((p) => [p.projectNumber.trim().toLowerCase(), p]));
  return (no: string | undefined) => (no ? map.get(no.trim().toLowerCase()) ?? null : null);
}

/** Pegawai cabang aktif, dicari dengan NPP, email, atau nama lengkap; null bila tidak ada, "many" bila ganda. */
export async function employeeLookup() {
  const emps = await prisma.employee.findMany({ select: { id: true, name: true, employeeId: true, email: true } });
  return (key: string | undefined): { id: string; name: string } | null | "many" => {
    const k = (key || "").trim().toLowerCase();
    if (!k) return null;
    const m = emps.filter((e) => e.employeeId?.toLowerCase() === k || e.email?.toLowerCase() === k || e.name.trim().toLowerCase() === k);
    return m.length === 1 ? m[0] : m.length > 1 ? "many" : null;
  };
}

export const isoToDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/**
 * Buka berkas Excel untuk dibaca saja. Gambar (logo) dibuang lebih dulu: ExcelJS gagal membaca gambar
 * yang disimpan sebagian aplikasi (mis. template hasil openpyxl), padahal isinya tidak diperlukan untuk impor.
 */
export async function loadWorkbookForRead(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    return wb;
  } catch (first) {
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(buffer);
    const names = Object.keys(zip.files);
    if (!names.some((n) => n.startsWith("xl/drawings/"))) throw first;
    for (const n of names) {
      if (n.startsWith("xl/drawings/") || n.startsWith("xl/media/")) zip.remove(n);
      else if (/^xl\/worksheets\/sheet[^/]*\.xml$/.test(n)) zip.file(n, (await zip.file(n)!.async("string")).replace(/<drawing\b[^>]*\/>/g, ""));
      else if (/^xl\/worksheets\/_rels\/.*\.rels$/.test(n)) zip.file(n, (await zip.file(n)!.async("string")).replace(/<Relationship\b[^>]*\/drawings\/[^>]*\/>/g, ""));
      else if (n === "[Content_Types].xml") zip.file(n, (await zip.file(n)!.async("string")).replace(/<Override\b[^>]*\/xl\/drawings\/[^>]*\/>/g, ""));
    }
    const clean = await zip.generateAsync({ type: "nodebuffer" });
    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load(clean as unknown as ArrayBuffer);
    return wb2;
  }
}
