import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { COST_DOC_LABEL, COST_DOC_TYPES, TYPE_ACCOUNTS, checkLines, findDuplicateExpenses, saveCostDocument, type CostDocType, type LineInput } from "@/lib/cost-docs";
import { addDataSheet, addGuideSheet, employeeLookup, loadSheet, parseAmount, projectLookup, readRows, toIsoDate, type Column, type SimpleImportSummary } from "@/lib/excel-import-shared";

const COLUMNS: Column[] = [
  { key: "type", header: "Jenis Dokumen", width: 16, required: true, note: "UMK, PR, VENDOR (tagihan vendor), PTT (payroll PTT), atau SPPD (perjalanan dinas)." },
  { key: "number", header: "Nomor Dokumen", width: 20, note: "Wajib untuk UMK, PR, dan VENDOR. Baris dengan jenis dan nomor yang sama digabung menjadi satu dokumen." },
  { key: "docDate", header: "Tanggal", width: 14, required: true, date: true, note: "Tanggal dokumen (untuk UMK: tanggal UMK dibuka)." },
  { key: "period", header: "Periode", width: 11, note: "Bulan biaya, format YYYY-MM (contoh 2026-12). Untuk PTT dan SPPD; bila kosong diambil dari Tanggal." },
  { key: "vendor", header: "Vendor", width: 24, note: "Wajib untuk PR dan VENDOR." },
  { key: "requester", header: "Pemohon UMK", width: 22, note: "Wajib untuk UMK." },
  { key: "docAmount", header: "Nilai Dokumen (Rp)", width: 18, note: "Wajib untuk UMK (nilai UMK). Opsional untuk PR (nilai PR)." },
  { key: "settleDate", header: "Tanggal Perjab", width: 15, date: true, note: "Khusus UMK yang sudah diperjab. Bila baris biaya diisi tetapi tanggal ini kosong, dipakai Tanggal." },
  { key: "projectNumber", header: "Nomor Project", width: 20, note: "Wajib untuk biaya (segmen 4 selain 00)." },
  { key: "accountCode", header: "Kode Akun", width: 11, note: "4 digit sesuai Master Akun. Kosongkan untuk UMK yang belum diperjab." },
  { key: "costCenter", header: "Segmen 4", width: 10, note: "Bila kosong dianggap 06. Isi 00 untuk penyesuaian atau pengembalian dana." },
  { key: "amount", header: "Nominal (Rp)", width: 16, note: "Nominal baris biaya. Boleh negatif hanya untuk segmen 4 = 00." },
  { key: "description", header: "Keterangan", width: 30 },
  { key: "employee", header: "Pegawai", width: 24, note: "NPP, email, atau nama lengkap. Wajib untuk SPPD. Payroll PTT tidak per pegawai: cukup total per project." },
  { key: "division", header: "Bidang", width: 12, note: "BIP, BITU, KACAB, atau MRW (UP Morowali). Boleh kosong." },
  { key: "notes", header: "Catatan Dokumen", width: 26 },
];

const TYPE_ALIASES: Record<string, CostDocType> = {
  umk: "UMK", "uang muka kerja": "UMK", pr: "PR", "purchase request": "PR", vendor: "VENDOR", "tagihan vendor": "VENDOR",
  ptt: "PTT", "payroll ptt": "PTT", payroll: "PTT", sppd: "SPPD", "perjalanan dinas": "SPPD",
};

export async function costDocTemplateXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = addDataSheet(wb, "Dokumen Biaya", COLUMNS, {
    type: "VENDOR", number: "CONTOH-INV-001", docDate: new Date(Date.UTC(2026, 11, 2)), vendor: "CV Contoh Vendor",
    projectNumber: "", accountCode: "4421", costCenter: "06", amount: 12500000, description: "Sewa alat (contoh)", division: "BIP",
  });
  for (let r = 2; r <= 500; r++) ws.getCell(r, 1).dataValidation = { type: "list", allowBlank: true, formulae: [`"${COST_DOC_TYPES.join(",")}"`] };
  ws.getColumn(11).numFmt = "@";
  const [projects, accounts] = await Promise.all([
    prisma.project.findMany({ where: { deletedAt: null }, orderBy: { projectNumber: "asc" }, select: { projectNumber: true, projectName: true } }),
    prisma.coaAccount.findMany({ where: { isCost: true }, orderBy: { code: "asc" }, select: { code: true, name: true } }),
  ]);
  const list = wb.addWorksheet("Daftar");
  list.columns = [{ header: "Nomor Project", width: 24 }, { header: "Nama Project", width: 50 }, { header: "", width: 3 }, { header: "Kode Akun", width: 11 }, { header: "Nama Akun", width: 44 }];
  list.getRow(1).font = { bold: true };
  const n = Math.max(projects.length, accounts.length);
  for (let i = 0; i < n; i++) list.addRow([projects[i]?.projectNumber ?? "", projects[i]?.projectName ?? "", "", accounts[i]?.code ?? "", accounts[i]?.name ?? ""]);
  addGuideSheet(wb, [
    "Petunjuk impor dokumen biaya (UMK, PR, Vendor, Payroll PTT, SPPD)",
    "1. Satu baris untuk satu baris biaya. Baris dengan Jenis dan Nomor Dokumen yang sama digabung menjadi satu dokumen. Hapus baris contoh sebelum mengimpor.",
    "2. UMK yang belum diperjab: cukup satu baris tanpa Kode Akun dan Nominal. UMK yang sudah diperjab: isi baris biayanya; UMK dibuka lalu langsung diperjab.",
    "3. Payroll PTT dicatat sebagai total per project per bulan (satu baris per project dan akun 4151, 4152, atau 4153), tanpa nama pegawai. SPPD memakai akun 4302 dan wajib mengisi Pegawai.",
    "   Pengadaan (PR, PO, BPG) diimpor dari tarikan ERP lewat tab PR, dan perjab UMK diimpor dari Rekap Nota lewat tab UMK; template ini untuk tagihan vendor, payroll PTT, SPPD, dan UMK lama.",
    "4. Setiap baris diperiksa terhadap Master Akun seperti saat mencatat manual. Daftar project dan akun biaya ada di sheet Daftar.",
    "5. Dokumen yang nomornya sudah ada, atau biayanya kemungkinan sudah tercatat, dilewati agar tidak tercatat dua kali.",
    "6. Bila diimpor oleh Keuangan atau Administrator, aturan UMK (batas nilai dan jumlah per minggu) tidak diterapkan karena data impor biasanya data lama; tanda ini tercatat di dokumen.",
  ], COLUMNS);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

type Group = { row: number; type: CostDocType; key: string; head: Record<string, string>; lines: { row: number; d: Record<string, string> }[] };

export async function importCostDocsFromExcel(buffer: Buffer, opts: { save: boolean; user: { name: string; role: string } }): Promise<SimpleImportSummary> {
  const ws = await loadSheet(buffer, "Dokumen Biaya");
  const rows = readRows(ws, COLUMNS).filter((r) => !(r.data.number || "").startsWith("CONTOH-"));
  const summary: SimpleImportSummary = { totalRows: rows.length, created: 0, updated: 0, errors: 0, saved: opts.save, rows: [] };
  const fail = (row: number, name: string, message: string) => {
    summary.errors++;
    summary.rows.push({ row, name, action: "GALAT", message });
  };

  // 1) kelompokkan baris menjadi dokumen
  const groups = new Map<string, Group>();
  for (const { row, data: d } of rows) {
    const type = TYPE_ALIASES[(d.type || "").trim().toLowerCase()];
    if (!type) { fail(row, d.number || "-", d.type ? `Jenis dokumen "${d.type}" tidak dikenal. Pakai UMK, PR, VENDOR, PTT, atau SPPD.` : "Jenis Dokumen wajib diisi."); continue; }
    const date = d.docDate ? toIsoDate(d.docDate) : null;
    if (!date) { fail(row, d.number || type, d.docDate ? "Tanggal tidak terbaca sebagai tanggal." : "Tanggal wajib diisi."); continue; }
    const number = (d.number || "").trim();
    const key = number ? `${type}|${number.toLowerCase()}` : `${type}|${d.period || date.slice(0, 7)}|${date}|${(d.requester || d.vendor || "").toLowerCase()}`;
    const g = groups.get(key) ?? { row, type, key, head: { ...d, docDate: date }, lines: [] };
    if (d.accountCode || d.amount) g.lines.push({ row, d });
    groups.set(key, g);
  }

  const findProject = await projectLookup();
  const findEmployee = await employeeLookup();
  const canOverride = opts.user.role === "FINANCE" || opts.user.role === "ADMIN";

  // 2) periksa dan simpan per dokumen
  for (const g of groups.values()) {
    const h = g.head;
    const number = (h.number || "").trim() || null;
    const label = `${COST_DOC_LABEL[g.type]} ${number ?? (h.period || h.docDate.slice(0, 7))}`;
    const errs: string[] = [];
    if ((g.type === "UMK" || g.type === "PR" || g.type === "VENDOR") && !number) errs.push("Nomor Dokumen wajib diisi.");
    if ((g.type === "PR" || g.type === "VENDOR") && !h.vendor) errs.push("Vendor wajib diisi.");
    const docAmount = h.docAmount ? parseAmount(h.docAmount) : null;
    if (g.type === "UMK" && !h.requester) errs.push("Pemohon UMK wajib diisi.");
    if (g.type === "UMK" && !(docAmount && docAmount > 0)) errs.push("Nilai Dokumen (nilai UMK) wajib diisi dan lebih dari 0.");
    if (g.type !== "UMK" && !g.lines.length) errs.push("Isi minimal satu baris biaya (Kode Akun dan Nominal).");
    const period = h.period ? h.period.trim() : h.docDate.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(period)) errs.push("Periode harus berformat YYYY-MM.");
    const settleIso = h.settleDate ? toIsoDate(h.settleDate) : null;
    if (h.settleDate && !settleIso) errs.push("Tanggal Perjab tidak terbaca sebagai tanggal.");
    if (number && (await prisma.costDocument.findFirst({ where: { type: g.type, number, status: { not: "BATAL" } }, select: { id: true } }))) errs.push(`Nomor ${number} sudah tercatat; dokumen dilewati.`);

    const lines: LineInput[] = [];
    for (const { row, d } of g.lines) {
      const n = `Baris ${row}: `;
      const amount = parseAmount(d.amount);
      if (amount === null) { errs.push(`${n}Nominal tidak terbaca sebagai angka.`); continue; }
      const p = d.projectNumber ? findProject(d.projectNumber) : null;
      if (d.projectNumber && !p) { errs.push(`${n}project "${d.projectNumber}" tidak ditemukan di cabang ini.`); continue; }
      const emp = d.employee ? findEmployee(d.employee) : null;
      if (d.employee && !emp) { errs.push(`${n}pegawai "${d.employee}" tidak ditemukan.`); continue; }
      if (emp === "many") { errs.push(`${n}pegawai "${d.employee}" cocok dengan lebih dari satu orang; isi NPP atau email.`); continue; }
      lines.push({ projectId: p?.id ?? null, costCenter: (d.costCenter || "06").padStart(2, "0"), accountCode: (d.accountCode || "").trim(), amount, description: d.description?.trim() || null, employeeId: emp ? emp.id : null });
    }
    if (!errs.length && lines.length) {
      const chk = await checkLines(g.type, lines);
      errs.push(...chk.errors.map((e) => e.replace(/^Baris (\d+): /, (_, i) => `Baris ${g.lines[Number(i) - 1]?.row ?? i}: `)));
    }
    const allowed = TYPE_ACCOUNTS[g.type];
    if (allowed && !lines.length && g.type !== "UMK") errs.push(`Akun ${g.type} harus ${allowed.join(", ")}.`);
    if (!errs.length && lines.length) {
      const dup = await findDuplicateExpenses(lines, number, new Date(`${settleIso ?? h.docDate}T00:00:00.000Z`));
      if (dup.length) errs.push(`Biaya kemungkinan sudah tercatat (${dup.slice(0, 2).join("; ")}); dokumen dilewati.`);
    }
    if (errs.length) { fail(g.row, label, errs.join(" ")); continue; }

    if (!opts.save) {
      summary.created++;
      summary.rows.push({ row: g.row, name: label, action: "BARU", message: g.type === "UMK" ? (lines.length ? "UMK dibuka lalu diperjab" : "UMK dibuka (belum diperjab)") : undefined });
      continue;
    }
    const division = (h.division || "").trim().toUpperCase().replace("UP MOROWALI", "MRW").replace("MOROWALI", "MRW") || null;
    const base = { type: g.type, number, period, vendor: h.vendor?.trim() || null, requester: h.requester?.trim() || null, notes: h.notes?.trim() || null, division, override: g.type === "UMK" && canOverride, confirmDuplicates: true };
    const user = { name: opts.user.name, role: opts.user.role };
    if (g.type === "UMK") {
      const opened = await saveCostDocument({ ...base, stage: "OPEN", docDate: h.docDate, amount: docAmount, lines: [] }, user);
      if ("errors" in opened && opened.errors) { fail(g.row, label, opened.errors.join(" ")); continue; }
      if (lines.length && "doc" in opened && opened.doc) {
        const settled = await saveCostDocument({ ...base, stage: "SETTLE", docDate: settleIso ?? h.docDate, lines }, user, opened.doc.id);
        if ("errors" in settled && settled.errors) { fail(g.row, label, `UMK sudah dibuka, tetapi perjab ditolak: ${settled.errors.join(" ")} Perjab manual di menu Realisasi Biaya.`); continue; }
      }
    } else {
      const r = await saveCostDocument({ ...base, docDate: h.docDate, amount: docAmount, lines }, user);
      if ("errors" in r && r.errors) { fail(g.row, label, r.errors.join(" ")); continue; }
    }
    summary.created++;
    summary.rows.push({ row: g.row, name: label, action: "BARU" });
  }
  summary.rows.sort((a, b) => a.row - b.row);
  return summary;
}
