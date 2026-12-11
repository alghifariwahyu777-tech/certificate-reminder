import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { addDataSheet, addGuideSheet, isoToDate, loadSheet, parseAmount, projectLookup, readRows, toIsoDate, type Column, type SimpleImportSummary } from "@/lib/excel-import-shared";

const COLUMNS: Column[] = [
  { key: "projectNumber", header: "Nomor Project", width: 22, required: true, note: "Sama persis dengan nomor project di SIMPRO." },
  { key: "name", header: "Nama Termin", width: 22, required: true, note: "Contoh: Uang Muka, Termin 1, Pelunasan. Termin dengan nama sama di project yang sama akan diperbarui." },
  { key: "amount", header: "Nilai (Rp)", width: 18, required: true },
  { key: "percent", header: "Persen Kontrak (%)", width: 16 },
  { key: "requirement", header: "Syarat Penagihan", width: 30, note: "Contoh: Progres 50% dan BAPP." },
  { key: "plannedDate", header: "Rencana Tagih", width: 15, date: true },
  { key: "invoiceNumber", header: "Nomor Invoice", width: 20 },
  { key: "invoiceDate", header: "Tanggal Invoice", width: 15, date: true, note: "Diisi bila termin sudah ditagih." },
  { key: "dueDate", header: "Jatuh Tempo", width: 15, date: true },
  { key: "paidDate", header: "Tanggal Bayar", width: 15, date: true, note: "Diisi bila sudah dibayar. Tanggal Invoice juga wajib diisi." },
  { key: "paidAmount", header: "Nilai Dibayar (Rp)", width: 18, note: "Bila kosong dianggap sama dengan Nilai." },
  { key: "package", header: "Paket Pekerjaan", width: 22, note: "Wajib untuk project yang memakai paket pekerjaan; isi nama paket." },
  { key: "notes", header: "Catatan", width: 28 },
];

export async function termTemplateXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  addDataSheet(wb, "Termin", COLUMNS, {
    projectNumber: "CONTOH-001", name: "Termin 1", amount: 150000000, percent: 30, requirement: "Progres 30% dan BAPP",
    plannedDate: new Date(Date.UTC(2026, 11, 15)), invoiceNumber: "INV-001", invoiceDate: new Date(Date.UTC(2026, 11, 16)), dueDate: new Date(Date.UTC(2027, 0, 15)),
  });
  const projects = await prisma.project.findMany({ where: { deletedAt: null }, orderBy: { projectNumber: "asc" }, select: { projectNumber: true, projectName: true } });
  const list = wb.addWorksheet("Daftar Project");
  list.columns = [{ header: "Nomor Project", width: 24 }, { header: "Nama Project", width: 60 }];
  list.getRow(1).font = { bold: true };
  projects.forEach((p) => list.addRow([p.projectNumber, p.projectName]));
  addGuideSheet(wb, [
    "Petunjuk impor termin dan invoice",
    "1. Satu baris untuk satu termin. Hapus baris contoh (CONTOH-001) sebelum mengimpor.",
    "2. Nomor Project harus sama dengan nomor di SIMPRO; daftarnya ada di sheet Daftar Project.",
    "3. Status dibaca otomatis: ada Tanggal Bayar = Dibayar, ada Tanggal Invoice = Ditagih, selain itu = Rencana.",
    "4. Termin dengan nama sama di project yang sama diperbarui; sel kosong tidak menghapus data lama.",
    "5. Nilai boleh ditulis 150000000 atau 150.000.000.",
  ], COLUMNS);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function importTermsFromExcel(buffer: Buffer, opts: { save: boolean }): Promise<SimpleImportSummary> {
  const ws = await loadSheet(buffer, "Termin");
  const rows = readRows(ws, COLUMNS).filter((r) => r.data.projectNumber !== "CONTOH-001");
  const summary: SimpleImportSummary = { totalRows: rows.length, created: 0, updated: 0, errors: 0, saved: opts.save, rows: [] };
  const findProject = await projectLookup();
  const seen = new Set<string>();

  for (const { row, data: d } of rows) {
    const label = `${d.projectNumber || "-"} · ${d.name || "-"}`;
    const fail = (message: string) => {
      summary.errors++;
      summary.rows.push({ row, name: label, action: "GALAT", message });
    };
    const p = findProject(d.projectNumber);
    if (!d.projectNumber) { fail("Nomor Project wajib diisi."); continue; }
    if (!p) { fail(`Project "${d.projectNumber}" tidak ditemukan di cabang ini.`); continue; }
    const name = (d.name || "").trim();
    if (!name) { fail("Nama Termin wajib diisi."); continue; }
    if (name.length > 120) { fail("Nama Termin maksimal 120 karakter."); continue; }
    const amount = parseAmount(d.amount);
    if (amount === null || amount <= 0) { fail("Nilai harus angka lebih dari 0."); continue; }
    const percent = d.percent ? parseAmount(d.percent) : null;
    if (d.percent && (percent === null || percent < 0 || percent > 100)) { fail("Persen Kontrak harus 0 sampai 100."); continue; }
    const dates: Record<string, string | null> = {};
    let bad = "";
    for (const k of ["plannedDate", "invoiceDate", "dueDate", "paidDate"]) {
      dates[k] = d[k] ? toIsoDate(d[k]) : null;
      if (d[k] && !dates[k]) bad = COLUMNS.find((c) => c.key === k)!.header;
    }
    if (bad) { fail(`${bad} tidak terbaca sebagai tanggal.`); continue; }
    if (dates.paidDate && !dates.invoiceDate) { fail("Termin yang sudah dibayar wajib punya Tanggal Invoice."); continue; }
    const paidAmount = d.paidAmount ? parseAmount(d.paidAmount) : null;
    if (d.paidAmount && (paidAmount === null || paidAmount <= 0)) { fail("Nilai Dibayar harus angka lebih dari 0."); continue; }
    let packageId: string | null = null;
    if (p.usePackages) {
      const pk = p.packages.find((x) => x.name.trim().toLowerCase() === (d.package || "").trim().toLowerCase());
      if (!pk) { fail(d.package ? `Paket "${d.package}" tidak ada di project ini.` : "Project ini memakai paket pekerjaan; isi kolom Paket Pekerjaan."); continue; }
      packageId = pk.id;
    }
    const key = `${p.id}|${name.toLowerCase()}`;
    if (seen.has(key)) { fail("Termin yang sama muncul lebih dari sekali di file."); continue; }
    seen.add(key);

    const status = dates.paidDate ? "PAID" : dates.invoiceDate ? "INVOICED" : "PLANNED";
    const opt = (k: string, max: number) => (d[k] ? d[k].trim().slice(0, max) : undefined);
    // tanpa tanggal invoice/bayar, status termin lama tidak diubah (agar tidak mundur ke Rencana)
    const fields = {
      amount, packageId,
      ...(dates.paidDate || dates.invoiceDate ? { status } : {}),
      ...(percent !== null ? { percent } : {}),
      requirement: opt("requirement", 300), invoiceNumber: opt("invoiceNumber", 100), notes: opt("notes", 1000),
      ...(dates.plannedDate ? { plannedDate: isoToDate(dates.plannedDate) } : {}),
      ...(dates.invoiceDate ? { invoiceDate: isoToDate(dates.invoiceDate) } : {}),
      ...(dates.dueDate ? { dueDate: isoToDate(dates.dueDate) } : {}),
      ...(dates.paidDate ? { paidDate: isoToDate(dates.paidDate), paidAmount: paidAmount ?? amount } : {}),
    };
    const existing = await prisma.projectTerm.findFirst({ where: { projectId: p.id, name: { equals: name, mode: "insensitive" } }, select: { id: true } });
    if (existing) {
      summary.updated++;
      summary.rows.push({ row, name: label, action: "DIPERBARUI" });
      if (opts.save) await prisma.projectTerm.update({ where: { id: existing.id }, data: fields });
    } else {
      summary.created++;
      summary.rows.push({ row, name: label, action: "BARU" });
      if (opts.save) {
        const last = await prisma.projectTerm.aggregate({ where: { projectId: p.id }, _max: { sequence: true } });
        await prisma.projectTerm.create({ data: { projectId: p.id, name, sequence: (last._max.sequence ?? 0) + 1, status, ...fields } });
      }
    }
  }
  return summary;
}
