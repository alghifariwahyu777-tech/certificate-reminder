import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { ensureCoaMaster } from "@/lib/coa";
import { cellText, loadWorkbookForRead } from "@/lib/excel-import-shared";
import { REKAP_NOTA_TEMPLATE_BASE64 } from "@/lib/data/rekap-nota-template";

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
  const prefix = number.split("/")[0];
  let seq = 0;
  for (const l of lines) if (!l.code && prefix && !/^pp[hn]/i.test(l.description)) l.code = `${prefix}- ${String(++seq).padStart(2, "0")}`;
  return { sheet: ws.name, number, umkNumber: number.replace(/^P\s*/i, ""), date, umkAmount: umk, total: lines.reduce((s, l) => s + l.amount, 0), lines };
}

export async function parseRekapNota(buffer: Buffer): Promise<{ docs: NotaDoc[]; skipped: string[]; projects: { id: string; number: string; name: string; client: string }[]; accounts: { code: string; name: string; isCost: boolean }[] }> {
  const wb = await loadWorkbookForRead(buffer);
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

/** Template rekap nota: berkas Template_Rekap_Nota_Perjab_UMK_KOMPAS apa adanya (logo, format, rumus, Daftar Akun, dan Porto). */
export async function rekapNotaTemplateXlsx(): Promise<Buffer> {
  return Buffer.from(REKAP_NOTA_TEMPLATE_BASE64, "base64");
}
