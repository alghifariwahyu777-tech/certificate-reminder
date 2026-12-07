import { prisma } from "@/lib/prisma";
import { ensureCoaMaster } from "@/lib/coa";
import { sectionCategory } from "@/lib/project-rab-import";

/**
 * Dokumen realisasi biaya operasi (RBO). Sumber aturan: KOMPAS Code.gs (saveRbo_impl, checkLines_, lineWarn_).
 * Setiap baris biaya yang menaut project otomatis menjadi Realisasi Biaya project tersebut, sehingga
 * kurva biaya, margin, dan laporan mingguan memakai satu sumber data.
 */
export const COST_DOC_TYPES = ["UMK", "PR", "VENDOR", "PTT", "SPPD"] as const;
export type CostDocType = (typeof COST_DOC_TYPES)[number];

export const COST_DOC_LABEL: Record<CostDocType, string> = {
  UMK: "Uang muka kerja (UMK)",
  PR: "Purchase request (PR)",
  VENDOR: "Tagihan vendor",
  PTT: "Payroll PTT",
  SPPD: "Perjalanan dinas (SPPD)",
};

/** Akun yang boleh dipakai per jenis (sumber: KOMPAS checkLines_). */
export const TYPE_ACCOUNTS: Partial<Record<CostDocType, string[]>> = { PTT: ["4151", "4152", "4153"], SPPD: ["4302"] };

export type LineInput = { projectId?: string | null; costCenter?: string; accountCode: string; amount: number; description?: string | null; employeeId?: string | null };
export type DocInput = {
  type: CostDocType;
  stage?: "OPEN" | "SETTLE"; // khusus UMK: buka, lalu perjab
  number?: string | null;
  docDate: string;
  period?: string | null;
  vendor?: string | null;
  amount?: number | null;
  requester?: string | null;
  notes?: string | null;
  override?: boolean;
  confirmDuplicates?: boolean;
  lines: LineInput[];
  fileUrl?: string | null;
  driveFileId?: string | null;
  fileMimeType?: string | null;
};

const weekKey = (d: Date) => {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
};
const rp = (n: number) => `Rp ${Math.round(n).toLocaleString("id-ID")}`;

export async function checkLines(type: CostDocType, lines: LineInput[]): Promise<{ errors: string[]; warnings: string[] }> {
  await ensureCoaMaster();
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!lines.length) errors.push("Isi minimal satu baris biaya.");
  const [accounts, centers, projects] = await Promise.all([
    prisma.coaAccount.findMany({ where: { code: { in: lines.map((l) => l.accountCode) } } }),
    prisma.costCenterCode.findMany({ where: { code: { in: lines.map((l) => l.costCenter || "06") } } }),
    prisma.project.findMany({ where: { id: { in: lines.map((l) => l.projectId).filter((x): x is string => !!x) }, deletedAt: null }, select: { id: true } }),
  ]);
  const acc = new Map(accounts.map((a) => [a.code, a]));
  const cc = new Set(centers.map((c) => c.code));
  const prj = new Set(projects.map((p) => p.id));
  lines.forEach((l, i) => {
    const n = `Baris ${i + 1}: `;
    const a = acc.get(l.accountCode);
    const seg4 = l.costCenter || "06";
    if (!/^\d{4}$/.test(l.accountCode) || !a) return errors.push(`${n}akun "${l.accountCode}" tidak ada di master akun.`);
    if (!cc.has(seg4)) errors.push(`${n}segmen 4 "${seg4}" tidak ada di master.`);
    const isCost = seg4 !== "00";
    if (!(l.amount > 0) && !(seg4 === "00" && l.amount < 0)) errors.push(`${n}nominal harus lebih dari 0.`);
    if (isCost && !a.isCost) errors.push(`${n}akun ${a.code} bukan akun biaya. Gunakan segmen 4 = 00 untuk penyesuaian atau pengembalian dana.`);
    if (isCost && !l.projectId) errors.push(`${n}pilih project.`);
    if (l.projectId && !prj.has(l.projectId)) errors.push(`${n}project tidak ditemukan.`);
    const allowed = TYPE_ACCOUNTS[type];
    if (allowed && isCost && !allowed.includes(a.code)) errors.push(`${n}akun ${type} harus ${allowed.join(", ")}.`);
    if (type === "SPPD" && !l.employeeId) errors.push(`${n}pilih pegawai penerima SPPD.`);
    if (type === "PTT" && isCost && !l.employeeId) warnings.push(`${n}pegawai belum dipilih.`);
  });
  return { errors, warnings };
}

/** Simpan dokumen (baru atau ubah). Mengembalikan error (ditolak) atau peringatan (tetap disimpan). */
export async function saveCostDocument(input: DocInput, user: { name: string; role: string }, id?: string) {
  const old = id ? await prisma.costDocument.findUnique({ where: { id } }) : null;
  if (id && !old) return { errors: ["Dokumen tidak ditemukan."] };
  if (old?.status === "BATAL") return { errors: ["Dokumen yang sudah dibatalkan tidak dapat diubah."] };
  if (old && old.type !== input.type) return { errors: ["Jenis dokumen tidak dapat diubah."] };
  const errors: string[] = [];
  let warnings: string[] = [];
  const docDate = new Date(input.docDate);
  if (Number.isNaN(docDate.getTime())) errors.push("Tanggal tidak valid.");
  const number = input.number?.trim() || null;
  const vendor = input.vendor?.trim() || null;
  const settings = await prisma.appSettings.findUnique({ where: { id: "default" } });
  const umkMax = Number(settings?.umkMaxAmount ?? 25_000_000);
  const umkPerWeek = settings?.umkPerWeek ?? 2;
  let status = old?.status ?? (input.type === "UMK" ? "TERBUKA" : "AKTIF");
  let lines = input.lines;
  let settledAt = old?.settledAt ?? null;

  const dupNumber = async () =>
    number && (await prisma.costDocument.findFirst({ where: { type: input.type, number, status: { not: "BATAL" }, NOT: id ? { id } : undefined } }));

  const stage = input.type === "UMK" ? (input.stage ?? (old ? "SETTLE" : "OPEN")) : null;
  if (stage === "OPEN" && old?.status === "DIPERJAB") return { errors: ["UMK sudah diperjab; ubah melalui perjab."] };
  if (stage === "OPEN") {
    // Buka UMK (sumber: KOMPAS — stage "buka")
    lines = [];
    status = "TERBUKA";
    if (!number) errors.push("Nomor UMK wajib diisi.");
    if (!input.requester?.trim()) errors.push("Pemohon UMK wajib diisi.");
    if (!(Number(input.amount) > 0)) errors.push("Nilai UMK harus lebih dari 0.");
    if (await dupNumber()) errors.push(`Nomor UMK ${number} sudah ada.`);
    if (!errors.length && !old) {
      const canOverride = user.role === "FINANCE" || user.role === "ADMIN";
      if (input.override && !canOverride) errors.push("Hanya Keuangan atau Admin yang dapat mengabaikan aturan UMK.");
      if (!input.override) {
        const rule: string[] = [];
        if (Number(input.amount) > umkMax) rule.push(`Nilai UMK melebihi batas per pengajuan (${rp(umkMax)}).`);
        const mine = await prisma.costDocument.findMany({ where: { type: "UMK", requester: input.requester!.trim(), status: { not: "BATAL" } } });
        const wk = weekKey(docDate);
        if (mine.filter((d) => weekKey(d.docDate) === wk).length >= umkPerWeek) rule.push(`Batas ${umkPerWeek} UMK per minggu untuk ${input.requester} sudah tercapai.`);
        const pending = mine.filter((d) => d.status === "TERBUKA" && weekKey(d.docDate) < wk);
        if (pending.length) rule.push(`Masih ada UMK minggu sebelumnya yang belum diperjab: ${pending.map((d) => d.number).join(", ")}.`);
        if (rule.length) errors.push(...rule, ...(canOverride ? ["Keuangan dapat mencentang \"Abaikan aturan UMK\"."] : []));
      }
    }
  } else if (stage === "SETTLE") {
    // Perjab UMK: lengkapi baris biaya (sumber: KOMPAS — perjab, nomor perjab = P + nomor)
    if (!old) errors.push("Buka UMK terlebih dahulu, lalu perjab.");
    const chk = await checkLines(input.type, lines);
    errors.push(...chk.errors);
    warnings = chk.warnings;
    status = "DIPERJAB";
    settledAt = docDate;
    const net = lines.reduce((s, l) => s + l.amount, 0);
    if (old && Math.round(net) !== Math.round(Number(old.amount))) warnings.push(`Total perjab ${rp(net)} tidak sama dengan nilai UMK ${rp(Number(old.amount))}. Sisa dana harus dikembalikan (segmen 4 = 00, akun 0651).`);
  } else {
    if ((input.type === "PR" || input.type === "VENDOR") && !number) errors.push(input.type === "PR" ? "Nomor PR wajib diisi." : "Nomor bukti wajib diisi.");
    if ((input.type === "PR" || input.type === "VENDOR") && !vendor) errors.push("Nama vendor wajib diisi.");
    if ((input.type === "PTT" || input.type === "SPPD") && !/^\d{4}-\d{2}$/.test(input.period || "")) errors.push("Periode bulan wajib diisi.");
    if ((input.type === "PR" || input.type === "VENDOR") && (await dupNumber())) errors.push(`Nomor ${number} sudah pernah dicatat.`);
    const chk = await checkLines(input.type, lines);
    errors.push(...chk.errors);
    warnings = chk.warnings;
    if (input.type === "PR" && input.amount) {
      const s = lines.filter((l) => (l.costCenter || "06") !== "00").reduce((a, l) => a + l.amount, 0);
      if (Math.round(s) !== Math.round(input.amount)) warnings.push(`Total baris ${rp(s)} tidak sama dengan nilai PR ${rp(input.amount)}.`);
    }
  }
  if (errors.length) return { errors };

  // Cegah biaya project tercatat dua kali (mis. sudah diimpor dari Excel atau diinput manual)
  if (!input.confirmDuplicates) {
    const duplicates = await findDuplicateExpenses(lines, number, docDate, old?.id);
    if (duplicates.length) return { duplicates };
  }

  const period = input.period && /^\d{4}-\d{2}$/.test(input.period) ? input.period : docDate.toISOString().slice(0, 7);
  const data = {
    type: input.type,
    number: stage === "SETTLE" && old ? old.number : number,
    docDate: stage === "SETTLE" && old ? old.docDate : docDate,
    period,
    vendor,
    amount: stage === "SETTLE" && old ? old.amount : input.amount ?? null,
    requester: stage === "SETTLE" && old ? old.requester : input.requester?.trim() || null,
    status,
    settledAt,
    ruleOverride: old?.ruleOverride ?? !!input.override,
    notes: input.notes?.trim() || null,
    fileUrl: input.fileUrl ?? old?.fileUrl ?? null,
    driveFileId: input.driveFileId ?? old?.driveFileId ?? null,
    fileMimeType: input.fileMimeType ?? old?.fileMimeType ?? null,
  };

  const doc = await prisma.$transaction(async (tx) => {
    const d = old ? await tx.costDocument.update({ where: { id: old.id }, data }) : await tx.costDocument.create({ data: { ...data, createdBy: user.name } });
    await tx.costDocumentLine.deleteMany({ where: { documentId: d.id } }); // biaya project ikut terhapus (cascade), lalu dibuat ulang
    if (lines.length) {
      const accounts = await tx.coaAccount.findMany({ where: { code: { in: lines.map((l) => l.accountCode) } } });
      const accName = new Map(accounts.map((a) => [a.code, a]));
      const budget = await tx.projectBudgetItem.findMany({ where: { projectId: { in: lines.map((l) => l.projectId).filter((x): x is string => !!x) }, accountCode: { in: lines.map((l) => l.accountCode) } }, select: { projectId: true, accountCode: true, category: true } });
      const catOf = new Map(budget.map((b) => [`${b.projectId}|${b.accountCode}`, b.category]));
      for (const l of lines) {
        const line = await tx.costDocumentLine.create({
          data: { documentId: d.id, projectId: l.projectId || null, costCenter: l.costCenter || "06", accountCode: l.accountCode, amount: l.amount, description: l.description?.trim() || null, employeeId: l.employeeId || null },
        });
        if (l.projectId && (l.costCenter || "06") !== "00") {
          const a = accName.get(l.accountCode)!;
          await tx.projectExpense.create({
            data: {
              projectId: l.projectId,
              expenseDate: d.settledAt ?? d.docDate,
              category: catOf.get(`${l.projectId}|${l.accountCode}`) ?? sectionCategory(a.sectionName),
              description: `${d.type}${d.number ? ` ${d.type === "UMK" ? "P" + d.number : d.number}` : ` ${period}`}: ${l.description?.trim() || a.name}`,
              amount: l.amount,
              referenceNo: d.number,
              costLineId: line.id,
              createdBy: user.name,
            },
          });
        }
      }
    }
    return d;
  });
  return { doc, warnings };
}

/**
 * Biaya project yang kemungkinan sama dengan baris dokumen ini: project dan nominal sama, lalu
 * nomor bukti sama atau tanggalnya berdekatan (7 hari). Biaya milik dokumen ini sendiri diabaikan.
 */
export async function findDuplicateExpenses(lines: DocInput["lines"], number: string | null, docDate: Date, selfId?: string): Promise<string[]> {
  const out: string[] = [];
  const costLines = lines.filter((l) => l.projectId && (l.costCenter || "06") !== "00" && l.amount > 0);
  if (!costLines.length) return out;
  const from = new Date(docDate.getTime() - 7 * 86_400_000);
  const to = new Date(docDate.getTime() + 7 * 86_400_000);
  const found = await prisma.projectExpense.findMany({
    where: {
      projectId: { in: costLines.map((l) => l.projectId!) },
      amount: { in: costLines.map((l) => l.amount) },
      OR: [{ costLineId: null }, { costLine: { documentId: { not: selfId ?? "" } } }],
      AND: [{ OR: [...(number ? [{ referenceNo: number }] : []), { expenseDate: { gte: from, lte: to } }] }],
    },
    include: { project: { select: { projectName: true } } },
    take: 20,
  });
  for (const l of costLines) {
    for (const e of found.filter((x) => x.projectId === l.projectId && Math.round(Number(x.amount)) === Math.round(l.amount))) {
      out.push(`${e.project.projectName}: ${rp(Number(e.amount))} sudah tercatat ${e.expenseDate.toISOString().slice(0, 10).split("-").reverse().join("/")}${e.referenceNo ? `, bukti ${e.referenceNo}` : ""} (${e.description}).`);
    }
  }
  return Array.from(new Set(out));
}

export async function cancelCostDocument(id: string, reason: string) {
  const d = await prisma.costDocument.findUnique({ where: { id } });
  if (!d) return "Dokumen tidak ditemukan.";
  if (d.status === "BATAL") return "Dokumen sudah dibatalkan.";
  if (!reason.trim()) return "Alasan pembatalan wajib diisi.";
  await prisma.$transaction([
    prisma.projectExpense.deleteMany({ where: { costLine: { documentId: id } } }),
    prisma.costDocument.update({ where: { id }, data: { status: "BATAL", cancelReason: reason.trim() } }),
  ]);
  return null;
}
