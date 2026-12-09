import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { addDataSheet, addGuideSheet, loadSheet, readRows, type Column, type SimpleImportSummary } from "@/lib/excel-import-shared";

const COLUMNS: Column[] = [
  { key: "name", header: "Nama Klien", width: 40, required: true, note: "Nama perusahaan atau instansi. Klien dengan nama yang sama di cabang ini akan diperbarui." },
  { key: "contactPerson", header: "Nama Kontak", width: 26 },
  { key: "email", header: "Email", width: 30 },
  { key: "phone", header: "Telepon", width: 18 },
  { key: "address", header: "Alamat", width: 50 },
];

export async function clientTemplateXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = addDataSheet(wb, "Klien", COLUMNS, { name: "PT Contoh Klien", contactPerson: "Nama Kontak", email: "kontak@contoh.id", phone: "0811-0000-0000", address: "Alamat kantor klien" });
  ws.getColumn(4).numFmt = "@";
  addGuideSheet(wb, [
    "Petunjuk impor daftar klien",
    "1. Nama Klien wajib diisi. Hapus baris contoh (PT Contoh Klien) sebelum mengimpor.",
    "2. Klien yang namanya sudah terdaftar di cabang ini diperbarui; sel kosong tidak menghapus data lama.",
    "3. Tulis nomor telepon sebagai teks agar angka 0 di depan tidak hilang.",
    "4. Klien baru otomatis masuk ke cabang yang sedang aktif.",
  ], COLUMNS);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const LIMITS: Record<string, number> = { name: 120, contactPerson: 120, email: 150, phone: 40, address: 500 };

export async function importClientsFromExcel(buffer: Buffer, opts: { save: boolean }): Promise<SimpleImportSummary> {
  const ws = await loadSheet(buffer, "Klien");
  const rows = readRows(ws, COLUMNS).filter((r) => r.data.name !== "PT Contoh Klien");
  const summary: SimpleImportSummary = { totalRows: rows.length, created: 0, updated: 0, errors: 0, saved: opts.save, rows: [] };
  const existing = await prisma.client.findMany({ select: { id: true, name: true } });
  const byName = new Map(existing.map((c) => [c.name.trim().toLowerCase(), c.id]));
  const seen = new Set<string>();

  for (const { row, data: d } of rows) {
    const name = (d.name || "").replace(/\s+/g, " ").trim();
    const fail = (message: string) => {
      summary.errors++;
      summary.rows.push({ row, name: name || "-", action: "GALAT", message });
    };
    if (!name) { fail("Nama klien wajib diisi."); continue; }
    const tooLong = Object.entries(LIMITS).find(([k, max]) => (d[k] || "").length > max);
    if (tooLong) { fail(`${COLUMNS.find((c) => c.key === tooLong[0])!.header} terlalu panjang (maksimal ${tooLong[1]} karakter).`); continue; }
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) { fail(`Email "${d.email}" tidak valid.`); continue; }
    const key = name.toLowerCase();
    if (seen.has(key)) { fail("Klien yang sama muncul lebih dari sekali di file."); continue; }
    seen.add(key);
    const opt = (k: string) => (d[k] ? d[k].trim() : undefined);
    const fields = { contactPerson: opt("contactPerson"), email: opt("email"), phone: opt("phone"), address: opt("address") };
    const id = byName.get(key);
    if (id) {
      summary.updated++;
      summary.rows.push({ row, name, action: "DIPERBARUI" });
      if (opts.save) await prisma.client.update({ where: { id }, data: fields });
    } else {
      summary.created++;
      summary.rows.push({ row, name, action: "BARU" });
      if (opts.save) await prisma.client.create({ data: { name, ...fields } });
    }
  }
  return summary;
}
