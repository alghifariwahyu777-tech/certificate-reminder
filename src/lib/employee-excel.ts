import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { withoutBranchScope } from "@/lib/branch-scope";
import { EMPLOYEE_TYPES, hasContract } from "@/lib/hr-shared";
import { nextContractNumber } from "@/lib/hr";

/**
 * Impor data pegawai beserta kontrak terakhirnya dari Excel (sumber: HC Hub, sheet Pegawai dan PKWT).
 * Pegawai dicocokkan dengan NPP, lalu NIK, lalu email. Sel kosong tidak menghapus data yang sudah ada.
 */
export const EMPLOYEE_COLUMNS = [
  { header: "Nama", key: "name", required: true, width: 26 },
  { header: "Email", key: "email", required: true, width: 26 },
  { header: "NPP", key: "npp", width: 14 },
  { header: "NIK", key: "nik", width: 20 },
  { header: "Jenis Pegawai", key: "employeeType", required: true, width: 15, note: "PT, PTT Reguler, PTT Proyek, atau LS" },
  { header: "Jabatan", key: "position", width: 22 },
  { header: "Jenjang", key: "jobLevel", width: 10 },
  { header: "Bidang", key: "field", width: 16 },
  { header: "Unit Kerja", key: "workUnit", width: 16 },
  { header: "Lokasi Penempatan", key: "workLocation", width: 18 },
  { header: "No. Project", key: "projectNumber", width: 18, note: "Untuk PTT Proyek dan LS: nomor project tempat penempatan" },
  { header: "Perusahaan LS", key: "lsCompany", width: 18 },
  { header: "Tempat Lahir", key: "birthPlace", width: 14 },
  { header: "Tanggal Lahir", key: "birthDate", width: 13, date: true },
  { header: "Jenis Kelamin", key: "gender", width: 12 },
  { header: "Agama", key: "religion", width: 11 },
  { header: "Status Perkawinan", key: "maritalStatus", width: 16 },
  { header: "Jumlah Anak", key: "childrenCount", width: 11 },
  { header: "Pendidikan", key: "education", width: 11 },
  { header: "Jurusan", key: "major", width: 16 },
  { header: "NPWP", key: "npwp", width: 18 },
  { header: "No. HP", key: "phone", width: 14 },
  { header: "Alamat KTP", key: "address", width: 28 },
  { header: "Bank", key: "bankName", width: 10 },
  { header: "No. Rekening", key: "bankAccount", width: 16 },
  { header: "Tanggal Masuk", key: "joinDate", width: 13, date: true },
  { header: "No. Kontrak", key: "contractNumber", width: 22, note: "Kosongkan untuk nomor otomatis" },
  { header: "Jenis Kontrak", key: "contractType", width: 13, note: "AWAL atau PERPANJANGAN" },
  { header: "Tanggal Kontrak", key: "issueDate", width: 13, date: true },
  { header: "Mulai Kontrak", key: "startDate", width: 13, date: true },
  { header: "Selesai Kontrak", key: "endDate", width: 13, date: true },
  { header: "Upah Dasar", key: "basicWage", width: 13 },
  { header: "Tunjangan Kehadiran", key: "attendanceAllowance", width: 13 },
] as const;

type Key = (typeof EMPLOYEE_COLUMNS)[number]["key"];
type RowData = Partial<Record<Key, string>>;

export type EmployeeImportRow = {
  row: number;
  name: string;
  action: "BARU" | "UBAH" | "GALAT";
  contract: "BARU" | "UBAH" | "SAMA" | null;
  message?: string;
};

export type EmployeeImportSummary = {
  totalRows: number;
  created: number;
  updated: number;
  contracts: number;
  errors: number;
  saved: boolean;
  rows: EmployeeImportRow[];
};

export async function employeeTemplateXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Pegawai");
  ws.columns = EMPLOYEE_COLUMNS.map((c) => ({ header: c.header + ("required" in c && c.required ? " *" : ""), key: c.key, width: c.width }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF123F6B" } };
  head.alignment = { vertical: "middle", wrapText: true };
  head.height = 30;
  EMPLOYEE_COLUMNS.forEach((c, i) => {
    if ("note" in c && c.note) ws.getCell(1, i + 1).note = c.note;
  });
  // contoh fiktif, hapus sebelum mengisi
  ws.addRow({ name: "Contoh Pegawai", email: "contoh.pegawai@contoh.id", npp: "", employeeType: "PTT Reguler", position: "Staf Administrasi", field: "Keuangan", workUnit: "Umum", contractType: "AWAL", issueDate: new Date(Date.UTC(2026, 0, 2)), startDate: new Date(Date.UTC(2026, 0, 2)), endDate: new Date(Date.UTC(2026, 11, 31)), basicWage: 4500000 });
  ws.getRow(2).font = { italic: true, color: { argb: "FF64748B" } };
  for (let r = 2; r <= 500; r++) {
    ws.getCell(r, 5).dataValidation = { type: "list", allowBlank: false, formulae: [`"${EMPLOYEE_TYPES.join(",")}"`] };
    ws.getCell(r, 28).dataValidation = { type: "list", allowBlank: true, formulae: ['"AWAL,PERPANJANGAN"'] };
  }
  EMPLOYEE_COLUMNS.forEach((c, i) => {
    if ("date" in c && c.date) ws.getColumn(i + 1).numFmt = "dd/mm/yyyy";
  });
  ws.views = [{ state: "frozen", xSplit: 1, ySplit: 1 }];
  const info = wb.addWorksheet("Petunjuk");
  info.columns = [{ width: 110 }];
  [
    "Petunjuk impor pegawai",
    "1. Kolom bertanda * wajib diisi. Hapus baris contoh sebelum mengimpor.",
    "2. Pegawai yang sudah ada dicocokkan dengan NPP, lalu NIK, lalu email. Data yang cocok diperbarui; sel kosong tidak menghapus data lama.",
    "3. Jenis pegawai: PT, PTT Reguler, PTT Proyek, atau LS. PTT Proyek dan LS dapat diisi No. Project tempat penempatan.",
    "4. Kontrak (khusus PTT): isi Mulai dan Selesai Kontrak. No. Kontrak boleh dikosongkan agar dibuat otomatis sesuai kode cabang.",
    "5. Tanggal ditulis sebagai tanggal Excel atau dd/mm/yyyy. Upah ditulis angka tanpa titik.",
    "6. Pegawai baru otomatis masuk ke cabang yang sedang aktif.",
  ].forEach((t, i) => {
    const row = info.addRow([t]);
    if (i === 0) row.font = { bold: true, size: 13 };
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("text" in v) return String((v as { text: string }).text).trim();
    if ("result" in v) return cellText((v as { result: ExcelJS.CellValue }).result);
    if ("richText" in v) return (v as { richText: { text: string }[] }).richText.map((t) => t.text).join("").trim();
  }
  return String(v).trim();
}

/** dd/mm/yyyy, yyyy-mm-dd, atau tanggal Excel → yyyy-mm-dd */
function toIsoDate(s: string): string | null {
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  if (/^\d{5}$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Number(s) * 86_400_000).toISOString().slice(0, 10);
  return null;
}

const money = (s?: string) => {
  if (!s) return null;
  const n = Number(s.replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

function readRows(ws: ExcelJS.Worksheet): { row: number; data: RowData }[] {
  // kolom dicari dari judul (tanda * diabaikan) sehingga urutan kolom boleh berubah
  const map = new Map<number, Key>();
  ws.getRow(1).eachCell((cell, col) => {
    const h = cellText(cell.value).replace(/\*/g, "").trim().toLowerCase();
    const c = EMPLOYEE_COLUMNS.find((x) => x.header.toLowerCase() === h);
    if (c) map.set(col, c.key);
  });
  const out: { row: number; data: RowData }[] = [];
  ws.eachRow((r, n) => {
    if (n === 1) return;
    const data: RowData = {};
    map.forEach((key, col) => {
      const v = cellText(r.getCell(col).value);
      if (v) data[key] = v;
    });
    if (Object.keys(data).length) out.push({ row: n, data });
  });
  return out;
}

export async function importEmployeesFromExcel(buffer: Buffer, opts: { save: boolean; userName: string }): Promise<EmployeeImportSummary> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const ws = wb.getWorksheet("Pegawai") || wb.worksheets[0];
  if (!ws) throw new Error("Sheet Pegawai tidak ditemukan.");
  const rows = readRows(ws).filter((r) => r.data.email !== "contoh.pegawai@contoh.id");
  const summary: EmployeeImportSummary = { totalRows: rows.length, created: 0, updated: 0, contracts: 0, errors: 0, saved: opts.save, rows: [] };
  const projects = await prisma.project.findMany({ where: { deletedAt: null }, select: { id: true, projectNumber: true } });
  const projectByNo = new Map(projects.map((p) => [p.projectNumber.trim().toLowerCase(), p.id]));
  const seen = new Set<string>();

  for (const { row, data: d } of rows) {
    const name = d.name || "";
    const fail = (message: string) => {
      summary.errors++;
      summary.rows.push({ row, name: name || "-", action: "GALAT", contract: null, message });
    };
    if (!name || !d.email) {
      fail("Nama dan email wajib diisi.");
      continue;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) {
      fail(`Email "${d.email}" tidak valid.`);
      continue;
    }
    const type = (EMPLOYEE_TYPES as readonly string[]).find((t) => t.toLowerCase() === (d.employeeType || "").toLowerCase());
    if (!type) {
      fail(`Jenis pegawai harus salah satu dari: ${EMPLOYEE_TYPES.join(", ")}.`);
      continue;
    }
    if (d.nik && !/^\d{16}$/.test(d.nik)) {
      fail("NIK harus 16 digit angka.");
      continue;
    }
    const dupKey = (d.npp || d.nik || d.email).toLowerCase();
    if (seen.has(dupKey)) {
      fail("Pegawai yang sama muncul lebih dari sekali di file.");
      continue;
    }
    seen.add(dupKey);

    let projectId: string | null | undefined;
    if (d.projectNumber) {
      projectId = projectByNo.get(d.projectNumber.trim().toLowerCase());
      if (!projectId) {
        fail(`Project "${d.projectNumber}" tidak ditemukan.`);
        continue;
      }
    }
    const dates: Partial<Record<Key, string | null>> = {};
    let badDate = "";
    for (const k of ["birthDate", "joinDate", "issueDate", "startDate", "endDate"] as const) {
      if (d[k]) {
        dates[k] = toIsoDate(d[k]!);
        if (!dates[k]) badDate = EMPLOYEE_COLUMNS.find((c) => c.key === k)!.header;
      }
    }
    if (badDate) {
      fail(`${badDate} tidak terbaca sebagai tanggal.`);
      continue;
    }
    const wage = money(d.basicWage);
    const att = money(d.attendanceAllowance);
    if (Number.isNaN(wage) || Number.isNaN(att)) {
      fail("Upah harus berupa angka.");
      continue;
    }

    // pencocokan: NPP → NIK → email (NPP unik di semua cabang; NIK dan email di cabang aktif)
    let existing = d.npp ? await withoutBranchScope(() => prisma.employee.findUnique({ where: { employeeId: d.npp! }, select: { id: true, branchId: true } })) : null;
    if (existing) {
      const mine = await prisma.employee.findUnique({ where: { id: existing.id }, select: { id: true } });
      if (!mine) {
        fail(`NPP ${d.npp} sudah dipakai pegawai cabang lain.`);
        continue;
      }
    }
    if (!existing && d.nik) existing = await prisma.employee.findFirst({ where: { nik: d.nik }, select: { id: true, branchId: true } });
    if (!existing) {
      const byEmail = await prisma.employee.findMany({ where: { email: { equals: d.email, mode: "insensitive" } }, select: { id: true, branchId: true }, take: 2 });
      if (byEmail.length === 1) existing = byEmail[0];
    }

    const set = <K extends Key>(k: K) => (d[k] ? d[k]!.trim() : undefined);
    const fields = {
      name: name.trim(),
      email: d.email.trim(),
      employeeType: type,
      employeeId: set("npp"),
      nik: set("nik"),
      position: set("position"),
      jobLevel: set("jobLevel"),
      field: set("field"),
      workUnit: set("workUnit"),
      workLocation: set("workLocation"),
      lsCompany: type === "LS" ? set("lsCompany") : undefined,
      birthPlace: set("birthPlace"),
      birthDate: dates.birthDate ? new Date(dates.birthDate) : undefined,
      gender: set("gender"),
      religion: set("religion"),
      maritalStatus: set("maritalStatus"),
      childrenCount: d.childrenCount && /^\d+$/.test(d.childrenCount) ? Number(d.childrenCount) : undefined,
      education: set("education"),
      major: set("major"),
      npwp: set("npwp"),
      phone: set("phone"),
      address: set("address"),
      bankName: set("bankName"),
      bankAccount: set("bankAccount"),
      joinDate: dates.joinDate ? new Date(dates.joinDate) : undefined,
      projectId: projectId && (type === "PTT Proyek" || type === "LS") ? projectId : undefined,
    };
    const clean = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));

    // kontrak terakhir (khusus PTT)
    const wantsContract = !!(dates.startDate || dates.endDate || d.contractNumber);
    let contractAction: EmployeeImportRow["contract"] = null;
    if (wantsContract) {
      if (!hasContract(type)) {
        fail("Kontrak PKWT hanya untuk PTT Reguler dan PTT Proyek.");
        continue;
      }
      if (!dates.startDate || !dates.endDate) {
        fail("Isi Mulai Kontrak dan Selesai Kontrak.");
        continue;
      }
      if (dates.endDate < dates.startDate) {
        fail("Selesai Kontrak lebih awal dari Mulai Kontrak.");
        continue;
      }
      const ctype = (d.contractType || "").toUpperCase();
      if (ctype && ctype !== "AWAL" && ctype !== "PERPANJANGAN") {
        fail("Jenis Kontrak harus AWAL atau PERPANJANGAN.");
        continue;
      }
      if (d.contractNumber) {
        const other = await withoutBranchScope(() => prisma.employeeContract.findUnique({ where: { contractNumber: d.contractNumber!.trim() }, select: { employeeId: true } }));
        if (other && other.employeeId !== existing?.id) {
          fail(`No. kontrak ${d.contractNumber} sudah dipakai pegawai lain.`);
          continue;
        }
        contractAction = other ? "UBAH" : "BARU";
      } else if (existing) {
        const same = await prisma.employeeContract.findFirst({ where: { employeeId: existing.id, startDate: new Date(dates.startDate), endDate: new Date(dates.endDate) }, select: { id: true } });
        contractAction = same ? "SAMA" : "BARU";
      } else contractAction = "BARU";
    }

    summary.rows.push({ row, name, action: existing ? "UBAH" : "BARU", contract: contractAction });
    if (existing) summary.updated++;
    else summary.created++;
    if (contractAction === "BARU" || contractAction === "UBAH") summary.contracts++;
    if (!opts.save) continue;

    const emp = existing
      ? await prisma.employee.update({ where: { id: existing.id }, data: clean, select: { id: true } })
      : await prisma.employee.create({ data: { ...(clean as { name: string; email: string }), isActive: true }, select: { id: true } });

    if (contractAction === "BARU" || contractAction === "UBAH") {
      const ctype = (d.contractType || "").toUpperCase() === "PERPANJANGAN" ? "PERPANJANGAN" : "AWAL";
      const issue = new Date(dates.issueDate || dates.startDate!);
      const base = {
        contractType: ctype,
        issueDate: issue,
        startDate: new Date(dates.startDate!),
        endDate: new Date(dates.endDate!),
        position: fields.position ?? null,
        projectId: fields.projectId ?? null,
        ...(wage !== null ? { basicWage: wage } : {}),
        ...(att !== null ? { attendanceAllowance: att } : {}),
      };
      if (contractAction === "UBAH") await prisma.employeeContract.update({ where: { contractNumber: d.contractNumber!.trim() }, data: base });
      else
        await prisma.employeeContract.create({
          data: { ...base, employeeId: emp.id, contractNumber: d.contractNumber?.trim() || (await nextContractNumber(issue, emp.id)), createdBy: `${opts.userName} (impor Excel)` },
        });
    }
  }
  return summary;
}
