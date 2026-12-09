import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { addDataSheet, addGuideSheet, loadSheet, readRows, toIsoDate, type Column, type SimpleImportSummary } from "@/lib/excel-import-shared";

const COLUMNS: Column[] = [
  { key: "name", header: "Nama Alat", width: 32, required: true },
  { key: "category", header: "Kategori", width: 22, required: true, note: "Harus sama dengan nama kategori alat di Pengaturan (lihat sheet Daftar)." },
  { key: "pic", header: "PIC", width: 28, required: true, note: "NPP, email, atau nama lengkap pegawai penanggung jawab (lihat sheet Daftar)." },
  { key: "assetNumber", header: "Kode Aset", width: 18, note: "Dipakai untuk mencocokkan alat yang sudah ada. Bila kosong, dicocokkan dengan Nomor Seri." },
  { key: "serialNumber", header: "Nomor Seri", width: 18 },
  { key: "brand", header: "Merk", width: 16 },
  { key: "model", header: "Tipe", width: 16 },
  { key: "color", header: "Warna", width: 12 },
  { key: "measurementRange", header: "Range / Kapasitas", width: 18 },
  { key: "condition", header: "Kondisi", width: 12, note: "Contoh: Baik, Cukup, Rusak." },
  { key: "usageStatus", header: "Status Barang", width: 16, note: "Contoh: Terpakai, Tidak Terpakai." },
  { key: "ownerUnit", header: "Unit Pemilik", width: 20 },
  { key: "calibrationType", header: "Jenis Kalibrasi", width: 16, note: "Internal atau Eksternal." },
  { key: "calibratedBy", header: "Lembaga Kalibrasi", width: 24 },
  { key: "calibrationNumber", header: "Nomor Sertifikat Kalibrasi", width: 24 },
  { key: "calibrationInterval", header: "Interval Kalibrasi", width: 16, note: "Contoh: 6 Bulan, 1 Tahun. Bila Kalibrasi Berikutnya kosong, tanggalnya dihitung dari Kalibrasi Terakhir + interval." },
  { key: "lastCalibrationDate", header: "Kalibrasi Terakhir", width: 16, date: true },
  { key: "nextCalibrationDate", header: "Kalibrasi Berikutnya", width: 18, date: true, note: "Wajib, kecuali Kalibrasi Terakhir dan Interval diisi." },
  { key: "ccEmail", header: "Email Tembusan", width: 26 },
  { key: "notes", header: "Catatan", width: 30 },
];

export async function equipmentTemplateXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = addDataSheet(wb, "Alat", COLUMNS, {
    name: "Contoh Alat Ukur", category: "", pic: "", assetNumber: "CONTOH-001", serialNumber: "SN-0001", brand: "Merk", model: "Tipe",
    condition: "Baik", usageStatus: "Terpakai", calibrationType: "Eksternal", calibrationInterval: "1 Tahun",
    lastCalibrationDate: new Date(Date.UTC(2026, 0, 15)), nextCalibrationDate: new Date(Date.UTC(2027, 0, 15)),
  });
  const [cats, pics] = await Promise.all([
    prisma.equipmentCategory.findMany({ orderBy: { name: "asc" }, select: { name: true } }),
    prisma.employee.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { name: true, employeeId: true, email: true } }),
  ]);
  const list = wb.addWorksheet("Daftar");
  list.columns = [{ header: "Kategori alat", width: 28 }, { header: "", width: 3 }, { header: "PIC: nama", width: 30 }, { header: "NPP", width: 14 }, { header: "Email", width: 32 }];
  list.getRow(1).font = { bold: true };
  const n = Math.max(cats.length, pics.length);
  for (let i = 0; i < n; i++) list.addRow([cats[i]?.name ?? "", "", pics[i]?.name ?? "", pics[i]?.employeeId ?? "", pics[i]?.email ?? ""]);
  for (let r = 2; r <= 500; r++) {
    if (cats.length) ws.getCell(r, 2).dataValidation = { type: "list", allowBlank: true, formulae: [`Daftar!$A$2:$A$${cats.length + 1}`] };
    ws.getCell(r, 13).dataValidation = { type: "list", allowBlank: true, formulae: ['"Internal,Eksternal"'] };
  }
  addGuideSheet(wb, [
    "Petunjuk impor alat kalibrasi",
    "1. Kolom bertanda * wajib diisi. Hapus baris contoh (CONTOH-001) sebelum mengimpor.",
    "2. Kategori harus sama dengan kategori alat di Pengaturan. PIC diisi NPP, email, atau nama lengkap pegawai; lihat sheet Daftar.",
    "3. Alat yang sudah ada dicocokkan dengan Kode Aset, lalu Nomor Seri. Data yang cocok diperbarui; sel kosong tidak menghapus data lama.",
    "4. Kalibrasi Berikutnya wajib. Bila kosong, sistem menghitungnya dari Kalibrasi Terakhir + Interval (misalnya 6 Bulan atau 1 Tahun).",
    "5. Tanggal ditulis sebagai tanggal Excel atau dd/mm/yyyy.",
    "6. Alat baru otomatis masuk ke cabang yang sedang aktif.",
  ], COLUMNS);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function addInterval(iso: string, interval: string): string | null {
  const m = interval.toLowerCase().match(/(\d+)\s*(bulan|month|tahun|year|thn)/);
  if (!m) return null;
  const months = Number(m[1]) * (/^(tahun|year|thn)/.test(m[2]) ? 12 : 1);
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

const LIMITS: Record<string, number> = { name: 200, assetNumber: 100, serialNumber: 100, brand: 100, model: 100, color: 50, condition: 50, usageStatus: 50, ownerUnit: 150, calibrationNumber: 100, calibratedBy: 200, calibrationType: 50, calibrationInterval: 50, measurementRange: 150 };

export async function importEquipmentFromExcel(buffer: Buffer, opts: { save: boolean }): Promise<SimpleImportSummary> {
  const ws = await loadSheet(buffer, "Alat");
  const rows = readRows(ws, COLUMNS).filter((r) => r.data.assetNumber !== "CONTOH-001");
  const summary: SimpleImportSummary = { totalRows: rows.length, created: 0, updated: 0, errors: 0, saved: opts.save, rows: [] };
  const [cats, emps] = await Promise.all([
    prisma.equipmentCategory.findMany({ select: { id: true, name: true } }),
    prisma.employee.findMany({ where: { isActive: true }, select: { id: true, name: true, employeeId: true, email: true } }),
  ]);
  const catByName = new Map(cats.map((c) => [c.name.trim().toLowerCase(), c.id]));
  const seen = new Set<string>();

  for (const { row, data: d } of rows) {
    const name = d.name || "";
    const fail = (message: string) => {
      summary.errors++;
      summary.rows.push({ row, name: name || "-", action: "GALAT", message });
    };
    if (!name) { fail("Nama alat wajib diisi."); continue; }
    const tooLong = Object.entries(LIMITS).find(([k, max]) => (d[k] || "").length > max);
    if (tooLong) { fail(`${COLUMNS.find((c) => c.key === tooLong[0])!.header} terlalu panjang (maksimal ${tooLong[1]} karakter).`); continue; }
    const categoryId = catByName.get((d.category || "").trim().toLowerCase());
    if (!categoryId) { fail(d.category ? `Kategori "${d.category}" tidak ada di Pengaturan.` : "Kategori wajib diisi."); continue; }
    const key = (d.pic || "").trim().toLowerCase();
    if (!key) { fail("PIC wajib diisi."); continue; }
    const picMatches = emps.filter((e) => e.employeeId?.toLowerCase() === key || e.email?.toLowerCase() === key || e.name.trim().toLowerCase() === key);
    if (picMatches.length !== 1) { fail(picMatches.length ? `PIC "${d.pic}" cocok dengan lebih dari satu pegawai; isi NPP atau email.` : `PIC "${d.pic}" tidak ditemukan di data pegawai cabang ini.`); continue; }
    if (d.ccEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.ccEmail)) { fail(`Email tembusan "${d.ccEmail}" tidak valid.`); continue; }
    const last = d.lastCalibrationDate ? toIsoDate(d.lastCalibrationDate) : null;
    if (d.lastCalibrationDate && !last) { fail("Kalibrasi Terakhir tidak terbaca sebagai tanggal."); continue; }
    let next = d.nextCalibrationDate ? toIsoDate(d.nextCalibrationDate) : null;
    if (d.nextCalibrationDate && !next) { fail("Kalibrasi Berikutnya tidak terbaca sebagai tanggal."); continue; }
    if (!next && last && d.calibrationInterval) next = addInterval(last, d.calibrationInterval);
    if (!next) { fail("Kalibrasi Berikutnya wajib diisi (atau isi Kalibrasi Terakhir dan Interval)."); continue; }
    if (d.calibrationType && !/^(internal|eksternal)$/i.test(d.calibrationType)) { fail("Jenis Kalibrasi harus Internal atau Eksternal."); continue; }
    const dup = (d.assetNumber || d.serialNumber || `${name}|${d.pic}`).toLowerCase();
    if (seen.has(dup)) { fail("Alat yang sama muncul lebih dari sekali di file."); continue; }
    seen.add(dup);

    const existing = d.assetNumber
      ? await prisma.equipment.findFirst({ where: { deletedAt: null, assetNumber: { equals: d.assetNumber, mode: "insensitive" } }, select: { id: true } })
      : d.serialNumber
        ? await prisma.equipment.findFirst({ where: { deletedAt: null, serialNumber: { equals: d.serialNumber, mode: "insensitive" } }, select: { id: true } })
        : null;

    const opt = (k: string) => (d[k] ? d[k].trim() : undefined);
    const calType = d.calibrationType ? (d.calibrationType.toLowerCase() === "internal" ? "Internal" : "Eksternal") : undefined;
    const fields = {
      name, categoryId, picId: picMatches[0].id,
      assetNumber: opt("assetNumber"), serialNumber: opt("serialNumber"), brand: opt("brand"), model: opt("model"), color: opt("color"),
      measurementRange: opt("measurementRange"), condition: opt("condition"), usageStatus: opt("usageStatus"), ownerUnit: opt("ownerUnit"),
      calibrationType: calType, calibratedBy: opt("calibratedBy"), calibrationNumber: opt("calibrationNumber"), calibrationInterval: opt("calibrationInterval"),
      ccEmail: opt("ccEmail"), notes: opt("notes"),
      lastCalibrationDate: last ? new Date(`${last}T00:00:00Z`) : undefined,
      nextCalibrationDate: new Date(`${next}T00:00:00Z`),
    };
    if (existing) {
      summary.updated++;
      summary.rows.push({ row, name, action: "DIPERBARUI" });
      if (opts.save) await prisma.equipment.update({ where: { id: existing.id }, data: fields });
    } else {
      summary.created++;
      summary.rows.push({ row, name, action: "BARU" });
      if (opts.save) await prisma.equipment.create({ data: fields });
    }
  }
  return summary;
}
