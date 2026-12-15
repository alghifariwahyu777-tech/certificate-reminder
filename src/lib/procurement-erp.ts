import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { ensureCoaMaster } from "@/lib/coa";
import { syncExpenses } from "@/lib/cost-docs";
import { addGuideSheet, cellText, type SimpleImportSummary } from "@/lib/excel-import-shared";
import { noPrNumber, recognizedAmounts } from "@/lib/rbo-shared";

/**
 * Impor tarikan ERP "Monitoring Realisasi Pengadaan" (sumber: KOMPAS 19_pengadaan.js pgParse dan Code.gs imporPri_impl).
 * - satu baris = satu item PR; baris tanpa PR NUMBER tetapi ada PO NUMBER menjadi "TANPA PR <nomor PO>";
 * - impor ulang memperbarui item yang sama (PO, BPG, vendor); tautan project dan akun yang sudah dipilih tidak berubah;
 * - item baru masuk ke daftar "Perlu ditautkan RAB".
 */

export const ERP_COLUMNS = [
  "PR NUMBER", "PR DATE", "REQUESTER", "ORGANIZATION UNIT", "PR UNIT KERJA", "ITEM CODE", "CATEGORY", "PR ITEM DESCRIPTION", "PR UOM", "PR QUANTITY", "PR UNIT PRICE", "PR AMOUNT",
  "ACCOUNT", "PO NUMBER", "PO DATE", "BUYER", "PO VENDOR NAME", "PO DESCRIPTION", "PO UOM", "PO QUANTITY", "PO UNIT PRICE", "PO AMOUNT", "RECEIPT NUMBER", "RECEIPT DATE", "RECEIPT QUANTITY", "NO INVOICE", "STATUS INVOICE",
] as const;
const REQUIRED = ["PR NUMBER", "PR AMOUNT", "PO AMOUNT", "RECEIPT NUMBER", "ACCOUNT", "PR ITEM DESCRIPTION"];

const MON: Record<string, number> = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, MEI: 5, JUN: 6, JUL: 7, AUG: 8, AGU: 8, AGT: 8, AGS: 8, SEP: 9, OCT: 10, OKT: 10, NOV: 11, DEC: 12, DES: 12 };
const iso = (y: number | string, m: number | string, d: number | string) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** 15-NOV-26, 15/11/2026, 2026-11-15, atau tanggal Excel → yyyy-mm-dd */
export function erpDate(v: ExcelJS.CellValue): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number") return new Date(Date.UTC(1899, 11, 30) + v * 86_400_000).toISOString().slice(0, 10);
  const t = cellText(v);
  if (!t) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  let m = t.match(/^(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*[-/ ](\d{2,4})/);
  if (m && MON[m[2].toUpperCase()]) return iso(m[3].length === 2 ? `20${m[3]}` : m[3], MON[m[2].toUpperCase()], m[1]);
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? iso(m[3], m[2], m[1]) : "";
}
const num = (v: ExcelJS.CellValue) => {
  if (typeof v === "number") return v;
  const x = Number(cellText(v).replace(/,/g, ""));
  return Number.isFinite(x) ? x : 0;
};
const txt = (v: ExcelJS.CellValue) => cellText(v).replace(/ /g, " ").trim();

export type ErpItem = {
  row: number;
  no: string;
  noPr: boolean;
  date: string;
  requester: string;
  itemCode: string;
  category: string;
  description: string;
  uom: string;
  quantity: number;
  unitPrice: number;
  prAmount: number;
  account: string; // segmen gabungan dari ERP
  costCenter: string;
  accountCode: string;
  org: string;
  poNumber: string;
  poDate: string;
  vendor: string;
  poAmount: number;
  bpgNumber: string;
  bpgDate: string;
  key: string;
};

export async function parseErpProcurement(buffer: Buffer): Promise<{ items: ErpItem[]; noPr: number; skipped: number }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  let ws: ExcelJS.Worksheet | undefined;
  let headRow = 0;
  const col: Record<string, number> = {};
  for (const sheet of wb.worksheets) {
    for (let r = 1; r <= Math.min(sheet.rowCount, 40) && !headRow; r++) {
      const row = sheet.getRow(r);
      let hit = false;
      row.eachCell((c) => { if (txt(c.value).toUpperCase() === "PR NUMBER") hit = true; });
      if (hit) {
        headRow = r;
        ws = sheet;
        row.eachCell((c, n) => { const h = txt(c.value).toUpperCase(); if (h && col[h] === undefined) col[h] = n; });
      }
    }
    if (ws) break;
  }
  if (!ws) throw new Error('Kolom "PR NUMBER" tidak ditemukan. Pastikan ini berkas tarikan Monitoring Realisasi Pengadaan dari ERP.');
  const miss = REQUIRED.filter((h) => col[h] === undefined);
  if (miss.length) throw new Error(`Kolom tidak ditemukan: ${miss.join(", ")}.`);

  const items: ErpItem[] = [];
  const seen = new Map<string, number>();
  let noPr = 0;
  let skipped = 0;
  for (let r = headRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const g = (h: string) => (col[h] === undefined ? null : row.getCell(col[h]).value);
    let no = txt(g("PR NUMBER"));
    const po = txt(g("PO NUMBER"));
    if (no.toUpperCase().startsWith("CONTOH")) continue;
    const only = !no;
    if (only) {
      if (!po) { if (row.actualCellCount > 0) skipped++; continue; }
      no = noPrNumber(po);
      noPr++;
    }
    const account = txt(g("ACCOUNT")).slice(0, 60);
    const sg = account.split("-");
    const hasSeg = sg.length >= 5 && /^\d{2}$/.test(sg[3]) && /^\d{4}$/.test(sg[4]);
    const it: ErpItem = {
      row: r,
      no: no.slice(0, 80),
      noPr: only,
      date: erpDate(g("PR DATE")) || erpDate(g("PO DATE")),
      requester: (txt(g("REQUESTER")) || txt(g("BUYER"))).slice(0, 120),
      itemCode: txt(g("ITEM CODE")).slice(0, 60),
      category: txt(g("CATEGORY")).slice(0, 120),
      description: (txt(g(only ? "PO DESCRIPTION" : "PR ITEM DESCRIPTION")) || txt(g("PR ITEM DESCRIPTION")) || "(tanpa uraian)").slice(0, 300),
      uom: txt(g(only ? "PO UOM" : "PR UOM")).slice(0, 30),
      quantity: num(g(only ? "PO QUANTITY" : "PR QUANTITY")),
      unitPrice: num(g(only ? "PO UNIT PRICE" : "PR UNIT PRICE")),
      prAmount: only ? 0 : Math.round(num(g("PR AMOUNT"))),
      account,
      costCenter: hasSeg ? sg[3] : "06",
      accountCode: hasSeg ? sg[4] : /^\d{4}$/.test(account) ? account : "",
      org: txt(g("ORGANIZATION UNIT")).slice(0, 80),
      poNumber: po.slice(0, 60),
      poDate: erpDate(g("PO DATE")),
      vendor: txt(g("PO VENDOR NAME")).slice(0, 150),
      poAmount: Math.round(num(g("PO AMOUNT"))),
      bpgNumber: txt(g("RECEIPT NUMBER")).slice(0, 60),
      bpgDate: erpDate(g("RECEIPT DATE")),
      key: "",
    };
    const base = [it.no, it.itemCode, it.description, it.quantity, it.unitPrice, it.prAmount, only ? `${po}|${num(g("PO QUANTITY"))}|${it.poAmount}` : ""].join("|");
    const k = (seen.get(base) ?? 0) + 1;
    seen.set(base, k);
    it.key = `${base}|${k}`.slice(0, 200);
    items.push(it);
  }
  return { items, noPr, skipped };
}

type Line = {
  key: string | null;
  description: string | null;
  itemCode: string | null;
  itemCategory: string | null;
  quantity: number | null;
  uom: string | null;
  unitPrice: number | null;
  prAmount: number;
  costCenter: string;
  accountCode: string | null;
  projectId: string | null;
  poNumber: string | null;
  poDate: string | null;
  poAmount: number;
  vendor: string | null;
  bpgNumber: string | null;
  bpgDate: string | null;
};

const dt = (s: string | null) => (s ? new Date(`${s}T00:00:00.000Z`) : null);
const isoOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export async function importErpProcurement(buffer: Buffer, opts: { save: boolean; user: { name: string; role: string } }): Promise<SimpleImportSummary> {
  const parsed = await parseErpProcurement(buffer);
  await ensureCoaMaster();
  const accounts = await prisma.coaAccount.findMany({ select: { code: true, isCost: true } });
  const accOk = new Map(accounts.map((a) => [a.code, a.isCost]));
  const summary: SimpleImportSummary = { totalRows: parsed.items.length, created: 0, updated: 0, errors: 0, saved: opts.save, rows: [] };

  const groups = new Map<string, ErpItem[]>();
  for (const it of parsed.items) groups.set(it.no, [...(groups.get(it.no) ?? []), it]);
  const existing = await prisma.costDocument.findMany({
    where: { type: "PR", number: { in: Array.from(groups.keys()) } },
    include: { lines: { orderBy: { sortOrder: "asc" } } },
    orderBy: { createdAt: "desc" },
  });

  for (const [no, its] of groups) {
    const first = its[0];
    const old = existing.find((d) => d.number === no && d.status !== "BATAL") ?? existing.find((d) => d.number === no);
    const label = `PR ${no}`;
    if (old?.status === "BATAL") { summary.errors++; summary.rows.push({ row: first.row, name: label, action: "GALAT", message: "PR ini sudah dibatalkan di SIMPRO; pulihkan dulu bila ingin diperbarui dari ERP." }); continue; }
    if (old && old.source !== "ERP") { summary.errors++; summary.rows.push({ row: first.row, name: label, action: "GALAT", message: "Nomor PR ini sudah dicatat manual. Perbarui lewat detail PR." }); continue; }
    const date = its.map((i) => i.date).find(Boolean);
    if (!date) { summary.errors++; summary.rows.push({ row: first.row, name: label, action: "GALAT", message: "Tanggal PR (atau tanggal PO) tidak terbaca." }); continue; }

    // Gabungkan dengan item yang sudah ada: data ERP menimpa, kecuali kolom PO/BPG yang kosong di ERP; tautan project tetap.
    const lines: Line[] = (old?.lines ?? []).map((l) => ({
      key: l.importKey, description: l.description, itemCode: l.itemCode, itemCategory: l.itemCategory, quantity: l.quantity === null ? null : Number(l.quantity), uom: l.uom,
      unitPrice: l.unitPrice === null ? null : Number(l.unitPrice), prAmount: Number(l.prAmount ?? 0), costCenter: l.costCenter, accountCode: l.accountCode, projectId: l.projectId,
      poNumber: l.poNumber, poDate: isoOf(l.poDate), poAmount: Number(l.poAmount ?? 0), vendor: l.vendor, bpgNumber: l.bpgNumber, bpgDate: isoOf(l.bpgDate),
    }));
    const before = JSON.stringify(lines);
    let added = 0;
    let badAcc = 0;
    for (const it of its) {
      const code = it.accountCode && accOk.get(it.accountCode) ? it.accountCode : null;
      if (it.accountCode && !code) badAcc++;
      const cur = lines.find((l) => l.key === it.key);
      if (cur) {
        Object.assign(cur, {
          description: it.description, itemCode: it.itemCode || null, itemCategory: it.category || null, quantity: it.quantity, uom: it.uom || null, unitPrice: it.unitPrice, prAmount: it.prAmount,
          accountCode: cur.accountCode ?? code, costCenter: cur.accountCode ? cur.costCenter : it.costCenter,
          poNumber: it.poNumber || cur.poNumber, poDate: it.poDate || cur.poDate, poAmount: it.poAmount || cur.poAmount, vendor: it.vendor || cur.vendor,
          bpgNumber: it.bpgNumber || cur.bpgNumber, bpgDate: it.bpgDate || cur.bpgDate,
        });
      } else {
        added++;
        lines.push({
          key: it.key, description: it.description, itemCode: it.itemCode || null, itemCategory: it.category || null, quantity: it.quantity, uom: it.uom || null, unitPrice: it.unitPrice, prAmount: it.prAmount,
          costCenter: it.costCenter, accountCode: code, projectId: null, poNumber: it.poNumber || null, poDate: it.poDate || null, poAmount: it.poAmount, vendor: it.vendor || null,
          bpgNumber: it.bpgNumber || null, bpgDate: it.bpgDate || null,
        });
      }
    }
    const usable = lines.filter((l) => l.prAmount > 0 || l.poAmount > 0);
    const dropped = lines.length - usable.length;
    if (!usable.length) { summary.errors++; summary.rows.push({ row: first.row, name: label, action: "GALAT", message: "Semua item bernilai 0 (PR Amount dan PO Amount kosong)." }); continue; }
    const badBpg = usable.filter((l) => l.bpgNumber && !(l.poAmount > 0)).length;
    const changed = !old || JSON.stringify(lines) !== before;
    const note = [
      its[0].noPr ? "pembelian tanpa PR" : "",
      added && old ? `${added} item baru` : "",
      badAcc ? `${badAcc} item akunnya bukan akun biaya di Master Akun, isi akunnya di detail PR` : "",
      dropped ? `${dropped} item bernilai 0 dilewati` : "",
      badBpg ? `${badBpg} item ada BPG tetapi PO Amount kosong, dihitung sebesar PR` : "",
      old && !changed ? "tidak ada perubahan" : "",
    ].filter(Boolean).join("; ");

    if (opts.save && changed) {
      const rec = recognizedAmounts(usable.map((l) => ({ prAmount: l.prAmount, poNumber: l.poNumber, poAmount: l.bpgNumber && !(l.poAmount > 0) ? 0 : l.poAmount, bpgNumber: l.poAmount > 0 ? l.bpgNumber : null, projectId: l.projectId, accountCode: l.accountCode })));
      const vendors = Array.from(new Set(usable.map((l) => l.vendor).filter(Boolean))).join(", ") || null;
      const head = {
        type: "PR", number: no, docDate: dt(date)!, period: date.slice(0, 7), vendor: vendors, amount: usable.reduce((s, l) => s + l.prAmount, 0),
        requester: first.requester || null, source: "ERP", unitName: first.org || null, division: /morowali/i.test(first.org) ? "MRW" : old?.division ?? null,
      };
      await prisma.$transaction(async (tx) => {
        const d = old ? await tx.costDocument.update({ where: { id: old.id }, data: head }) : await tx.costDocument.create({ data: { ...head, status: "AKTIF", createdBy: opts.user.name } });
        await tx.costDocumentLine.deleteMany({ where: { documentId: d.id } });
        await tx.costDocumentLine.createMany({
          data: usable.map((l, i) => ({
            documentId: d.id, sortOrder: i, importKey: l.key, description: l.description, itemCode: l.itemCode, itemCategory: l.itemCategory, quantity: l.quantity, uom: l.uom, unitPrice: l.unitPrice,
            prAmount: l.prAmount, costCenter: l.costCenter || "06", accountCode: l.accountCode, projectId: l.projectId, poNumber: l.poNumber, poDate: dt(l.poDate), poAmount: l.poAmount || null,
            vendor: l.vendor, bpgNumber: l.poAmount > 0 ? l.bpgNumber : null, bpgDate: l.poAmount > 0 ? dt(l.bpgDate) : null, amount: rec[i],
          })),
        });
        if (usable.some((l) => l.projectId)) await syncExpenses(tx, d.id, opts.user.name);
      }, { timeout: 30_000 });
    }
    if (old) summary.updated++;
    else summary.created++;
    summary.rows.push({ row: first.row, name: `${label} (${usable.length} item)`, action: old ? "DIPERBARUI" : "BARU", message: note || undefined });
  }
  if (parsed.skipped) summary.rows.push({ row: 0, name: "Baris kosong", action: "GALAT", message: `${parsed.skipped} baris tanpa nomor PR dan nomor PO dilewati.` });
  summary.rows.sort((a, b) => a.row - b.row);
  return summary;
}

/** Template berformat tarikan ERP, berisi contoh fiktif. */
export async function erpProcurementTemplateXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Monitoring Pengadaan");
  ws.addRow(ERP_COLUMNS as unknown as string[]);
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF123F6B" } };
  head.alignment = { vertical: "middle", wrapText: true };
  head.height = 30;
  ERP_COLUMNS.forEach((h, i) => { ws.getColumn(i + 1).width = /DESCRIPTION|VENDOR|ACCOUNT/.test(h) ? 34 : /UNIT KERJA|ORGANIZATION|CATEGORY/.test(h) ? 20 : 14; });
  const acc = (c: string) => `10-77-01-06-${c}-00-16-061-0-0000-000000`;
  const rows: Record<string, unknown>[] = [
    { "PR NUMBER": "CONTOH-PR-0001", "PR DATE": "03-NOV-26", REQUESTER: "Nama Peminta", "ORGANIZATION UNIT": "Cabang Contoh", "PR UNIT KERJA": "Bidang Contoh", "ITEM CODE": "BRG-001", CATEGORY: "Perlengkapan", "PR ITEM DESCRIPTION": "Sarung tangan kerja (contoh)", "PR UOM": "PSG", "PR QUANTITY": 20, "PR UNIT PRICE": 45000, "PR AMOUNT": 900000, ACCOUNT: acc("4431"), "PO NUMBER": "CONTOH-PO-0101", "PO DATE": "06-NOV-26", BUYER: "Nama Pembeli", "PO VENDOR NAME": "CV Contoh Pemasok", "PO AMOUNT": 860000, "RECEIPT NUMBER": "CONTOH-BPG-01", "RECEIPT DATE": "10-NOV-26" },
    { "PR NUMBER": "CONTOH-PR-0001", "PR DATE": "03-NOV-26", REQUESTER: "Nama Peminta", "ORGANIZATION UNIT": "Cabang Contoh", "ITEM CODE": "BRG-002", CATEGORY: "Perlengkapan", "PR ITEM DESCRIPTION": "Kantong sampel (contoh)", "PR UOM": "PAK", "PR QUANTITY": 10, "PR UNIT PRICE": 120000, "PR AMOUNT": 1200000, ACCOUNT: acc("4411"), "PO NUMBER": "CONTOH-PO-0101", "PO DATE": "06-NOV-26", "PO VENDOR NAME": "CV Contoh Pemasok", "PO AMOUNT": 1150000 },
    { "PR NUMBER": "", "ORGANIZATION UNIT": "Cabang Contoh", ACCOUNT: acc("4536"), "PO NUMBER": "CONTOH-PO-0102", "PO DATE": "12-NOV-26", BUYER: "Nama Pembeli", "PO VENDOR NAME": "PT Contoh Sewa Alat", "PO DESCRIPTION": "Sewa alat ukur (contoh, pembelian tanpa PR)", "PO UOM": "BLN", "PO QUANTITY": 1, "PO UNIT PRICE": 3500000, "PO AMOUNT": 3500000 },
  ];
  for (const r of rows) ws.addRow(ERP_COLUMNS.map((h) => r[h] ?? ""));
  [2, 3, 4].forEach((n) => { ws.getRow(n).font = { italic: true, color: { argb: "FF64748B" } }; });
  ws.views = [{ state: "frozen", ySplit: 1 }];
  addGuideSheet(wb, [
    "Petunjuk impor tarikan ERP pengadaan (Monitoring Realisasi Pengadaan)",
    "1. Unggah berkas tarikan ERP apa adanya. SIMPRO mencari baris judul yang berisi kolom PR NUMBER; urutan kolom boleh berbeda.",
    "2. Satu baris = satu item PR. Item dengan nomor PR yang sama digabung menjadi satu PR.",
    "3. Baris tanpa PR NUMBER tetapi ada PO NUMBER dicatat sebagai pembelian \"TANPA PR <nomor PO>\".",
    "4. Akun diambil dari kolom ACCOUNT (segmen 4 dan segmen 5, mis. 10-77-01-06-4431-...). Akun yang bukan akun biaya diisi manual di detail PR.",
    "5. Biaya tercatat sebesar PR AMOUNT. Setelah RECEIPT NUMBER (BPG) dan PO AMOUNT terisi, biaya yang diakui menjadi PO AMOUNT.",
    "6. Impor ulang berkas yang lebih baru aman: item yang sama diperbarui (PO, BPG, vendor), tautan project yang sudah dipilih tidak berubah.",
    "7. Setelah impor, buka tab PR lalu tautkan tiap PR ke project (RAB) agar biayanya masuk ke realisasi project.",
    "Baris contoh (nomor diawali CONTOH) diabaikan saat impor.",
  ]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
