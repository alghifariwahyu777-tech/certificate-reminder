import { prisma } from "@/lib/prisma";
import { ensureCoaMaster } from "@/lib/coa";
import { sectionCategory } from "@/lib/project-rab-import";
import { Prisma } from "@prisma/client";
import { DIVISIONS, isNoPr, recognizedAmounts, procSummary } from "@/lib/rbo-shared";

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

/** Kolom item pengadaan (khusus PR). */
export type ProcFields = {
  itemCode?: string | null;
  itemCategory?: string | null;
  quantity?: number | null;
  uom?: string | null;
  unitPrice?: number | null;
  prAmount?: number | null;
  poNumber?: string | null;
  poDate?: string | null;
  poAmount?: number | null;
  vendor?: string | null;
  bpgNumber?: string | null;
  bpgDate?: string | null;
  importKey?: string | null;
};
export type LineInput = { projectId?: string | null; costCenter?: string; accountCode: string; amount: number; description?: string | null; employeeId?: string | null } & ProcFields;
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
  division?: string | null;
  source?: string | null;
  unitName?: string | null;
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
    prisma.coaAccount.findMany({ where: { code: { in: lines.map((l) => l.accountCode).filter(Boolean) } } }),
    prisma.costCenterCode.findMany({ where: { code: { in: lines.map((l) => l.costCenter || "06") } } }),
    prisma.project.findMany({ where: { id: { in: lines.map((l) => l.projectId).filter((x): x is string => !!x) }, deletedAt: null }, select: { id: true } }),
  ]);
  const acc = new Map(accounts.map((a) => [a.code, a]));
  const cc = new Set(centers.map((c) => c.code));
  const prj = new Set(projects.map((p) => p.id));
  lines.forEach((l, i) => {
    const n = `Baris ${i + 1}: `;
    const seg4 = l.costCenter || "06";
    if (type === "PR") {
      // Item pengadaan: akun dan project boleh menyusul (tab "Perlu ditautkan RAB"); nilai dari PR atau PO.
      if (!l.description?.trim()) errors.push(`${n}uraian barang atau jasa wajib diisi.`);
      if (!((l.prAmount ?? 0) > 0) && !((l.poAmount ?? 0) > 0)) errors.push(`${n}isi nilai PR (atau nilai PO untuk pembelian tanpa PR).`);
      if (l.projectId && !prj.has(l.projectId)) errors.push(`${n}project tidak ditemukan.`);
      if (l.accountCode) {
        const a = acc.get(l.accountCode);
        if (!a) errors.push(`${n}akun "${l.accountCode}" tidak ada di master akun.`);
        else if (!a.isCost) errors.push(`${n}akun ${a.code} bukan akun biaya.`);
      }
      if (l.bpgNumber && !((l.poAmount ?? 0) > 0)) errors.push(`${n}isi nilai PO bila BPG sudah ada.`);
      if (l.bpgNumber && !l.bpgDate) errors.push(`${n}isi tanggal BPG.`);
      return;
    }
    const a = acc.get(l.accountCode);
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
    if (input.type === "PR" && !number) errors.push("Nomor PR wajib diisi (untuk pembelian tanpa PR, isi nomor PO).");
    if (input.type === "VENDOR" && !number) errors.push("Nomor bukti wajib diisi.");
    if (input.type === "VENDOR" && !vendor) errors.push("Nama vendor wajib diisi.");
    if ((input.type === "PTT" || input.type === "SPPD") && !/^\d{4}-\d{2}$/.test(input.period || "")) errors.push("Periode bulan wajib diisi.");
    if ((input.type === "PR" || input.type === "VENDOR") && (await dupNumber())) errors.push(`Nomor ${number} sudah pernah dicatat.`);
    if (input.type === "PR") lines = prepareProcLines(lines, isNoPr(number));
    const chk = await checkLines(input.type, lines);
    errors.push(...chk.errors);
    warnings = chk.warnings;
    if (input.type === "PR") {
      const sum = procSummary(lines.map(procOf));
      const fin = lines.filter((l) => l.bpgNumber && (l.poAmount ?? 0) > 0 && (l.prAmount ?? 0) > 0);
      const fa = fin.reduce((a, l) => a + (l.prAmount ?? 0), 0);
      const fp = fin.reduce((a, l) => a + (l.poAmount ?? 0), 0);
      if (fp > fa) errors.push(`Total nilai PO item yang sudah BPG (${rp(fp)}) tidak boleh melebihi total nilai PR-nya (${rp(fa)}).`);
      if (sum.linked < sum.items) warnings.push(`${sum.items - sum.linked} item belum ditautkan ke project (RAB) dan akun; biayanya baru masuk ke project setelah ditautkan.`);
    }
    if (input.division && !DIVISIONS.some((d) => d.code === input.division)) errors.push("Bidang tidak dikenal.");
  }
  if (errors.length) return { errors };

  // Cegah biaya project tercatat dua kali (mis. sudah diimpor dari Excel atau diinput manual)
  if (!input.confirmDuplicates) {
    const duplicates = await findDuplicateExpenses(lines.filter((l) => l.accountCode), number, docDate, old?.id);
    if (duplicates.length) return { duplicates };
  }

  const period = input.period && /^\d{4}-\d{2}$/.test(input.period) ? input.period : docDate.toISOString().slice(0, 7);
  const data = {
    type: input.type,
    number: stage === "SETTLE" && old ? old.number : number,
    docDate: stage === "SETTLE" && old ? old.docDate : docDate,
    period,
    vendor: input.type === "PR" ? vendor ?? (Array.from(new Set(lines.map((l) => l.vendor?.trim()).filter(Boolean))).join(", ") || null) : vendor,
    amount: stage === "SETTLE" && old ? old.amount : input.type === "PR" ? lines.reduce((a, l) => a + (l.prAmount ?? 0), 0) : input.amount ?? null,
    requester: stage === "SETTLE" && old ? old.requester : input.requester?.trim() || null,
    status,
    settledAt,
    ruleOverride: old?.ruleOverride ?? !!input.override,
    notes: input.notes?.trim() || null,
    division: input.division !== undefined ? input.division || null : old?.division ?? null,
    source: input.type === "PR" ? input.source ?? old?.source ?? "MANUAL" : null,
    unitName: input.unitName !== undefined ? input.unitName || null : old?.unitName ?? null,
    fileUrl: input.fileUrl ?? old?.fileUrl ?? null,
    driveFileId: input.driveFileId ?? old?.driveFileId ?? null,
    fileMimeType: input.fileMimeType ?? old?.fileMimeType ?? null,
  };

  const doc = await prisma.$transaction(async (tx) => {
    const d = old ? await tx.costDocument.update({ where: { id: old.id }, data }) : await tx.costDocument.create({ data: { ...data, createdBy: user.name } });
    await tx.costDocumentLine.deleteMany({ where: { documentId: d.id } }); // biaya project ikut terhapus (cascade), lalu dibuat ulang
    let i = 0;
    for (const l of lines) await tx.costDocumentLine.create({ data: { documentId: d.id, sortOrder: i++, ...lineData(l) } });
    await syncExpenses(tx, d.id, user.name);
    return d;
  }, { timeout: 30_000 });
  return { doc, warnings };
}

const dateOrNull = (s: string | null | undefined) => {
  if (!s) return null;
  const d = new Date(s.length === 10 ? `${s}T00:00:00.000Z` : s);
  return Number.isNaN(d.getTime()) ? null : d;
};

function lineData(l: LineInput) {
  return {
    projectId: l.projectId || null,
    costCenter: l.costCenter || "06",
    accountCode: l.accountCode || null,
    amount: l.amount,
    description: l.description?.trim() || null,
    employeeId: l.employeeId || null,
    itemCode: l.itemCode?.trim() || null,
    itemCategory: l.itemCategory?.trim() || null,
    quantity: l.quantity ?? null,
    uom: l.uom?.trim() || null,
    unitPrice: l.unitPrice ?? null,
    prAmount: l.prAmount ?? null,
    poNumber: l.poNumber?.trim() || null,
    poDate: dateOrNull(l.poDate),
    poAmount: l.poAmount ?? null,
    vendor: l.vendor?.trim() || null,
    bpgNumber: l.bpgNumber?.trim() || null,
    bpgDate: dateOrNull(l.bpgDate),
    importKey: l.importKey || null,
  };
}

const procOf = (l: { prAmount?: number | null; poNumber?: string | null; poAmount?: number | null; bpgNumber?: string | null; projectId?: string | null; accountCode?: string | null }) => ({
  prAmount: Number(l.prAmount ?? 0),
  poNumber: l.poNumber || null,
  poAmount: Number(l.poAmount ?? 0),
  bpgNumber: l.bpgNumber || null,
  projectId: l.projectId || null,
  accountCode: l.accountCode || null,
});

/** Item PR: nilai PR bawaan dari nominal lama (data sebelum v101), lalu nilai diakui dihitung ulang. */
function prepareProcLines(lines: LineInput[], noPr: boolean): LineInput[] {
  const ls = lines.map((l) => {
    const pr = noPr ? 0 : l.prAmount ?? (l.quantity && l.unitPrice ? Math.round(l.quantity * l.unitPrice) : l.amount);
    return { ...l, costCenter: l.costCenter || "06", prAmount: Math.round(Number(pr) || 0), poAmount: l.poAmount ? Math.round(l.poAmount) : null };
  });
  const rec = recognizedAmounts(ls.map(procOf));
  return ls.map((l, i) => ({ ...l, amount: rec[i] }));
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * Bangun ulang biaya project dari baris dokumen: baris biaya (segmen 4 bukan 00) yang menaut project dan akun
 * menjadi Realisasi Biaya project. Dokumen batal dan UMK yang belum diperjab tidak menghasilkan biaya.
 */
export async function syncExpenses(tx: Tx, documentId: string, userName: string) {
  await tx.projectExpense.deleteMany({ where: { costLine: { documentId } } });
  const d = await tx.costDocument.findUnique({ where: { id: documentId }, include: { lines: { include: { account: true } } } });
  if (!d || d.status === "BATAL" || d.status === "TERBUKA") return;
  const eligible = d.lines.filter((l) => l.projectId && l.account && l.account.isCost && l.costCenter !== "00" && Number(l.amount) > 0);
  if (!eligible.length) return;
  const budget = await tx.projectBudgetItem.findMany({
    where: { projectId: { in: eligible.map((l) => l.projectId!) }, accountCode: { in: eligible.map((l) => l.accountCode!) } },
    select: { projectId: true, accountCode: true, category: true },
  });
  const catOf = new Map(budget.map((b) => [`${b.projectId}|${b.accountCode}`, b.category]));
  for (const l of eligible) {
    const ref = d.type === "UMK" && d.number ? "P" + d.number : d.number;
    const proc = d.type === "PR" ? [l.poNumber && `PO ${l.poNumber}`, l.bpgNumber && `BPG ${l.bpgNumber}`].filter(Boolean).join(", ") : "";
    await tx.projectExpense.create({
      data: {
        projectId: l.projectId!,
        expenseDate: d.type === "PR" && l.bpgNumber && l.bpgDate ? l.bpgDate : d.settledAt ?? d.docDate,
        category: catOf.get(`${l.projectId}|${l.accountCode}`) ?? sectionCategory(l.account!.sectionName),
        description: `${d.type}${ref ? ` ${ref}` : ` ${d.period}`}: ${l.description?.trim() || l.account!.name}${proc ? ` (${proc})` : ""}`,
        amount: l.amount,
        referenceNo: d.number,
        costLineId: l.id,
        createdBy: userName,
      },
    });
  }
}

export type ProcPatch = {
  id: string;
  projectId?: string | null;
  accountCode?: string | null;
  poNumber?: string | null;
  poDate?: string | null;
  poAmount?: number | null;
  vendor?: string | null;
  bpgNumber?: string | null;
  bpgDate?: string | null;
};

/** Tautan RAB, akun, PO, dan BPG per item PR (sumber: KOMPAS updatePri_impl). */
export async function updateProcurement(documentId: string, patches: ProcPatch[], userName: string): Promise<{ error?: string; changed?: number }> {
  const d = await prisma.costDocument.findUnique({ where: { id: documentId }, include: { lines: { orderBy: { sortOrder: "asc" } } } });
  if (!d || d.type !== "PR") return { error: "Dokumen PR tidak ditemukan." };
  if (d.status === "BATAL") return { error: "PR yang dibatalkan tidak dapat diubah. Pulihkan dulu." };
  await ensureCoaMaster();
  const byId = new Map(d.lines.map((l) => [l.id, l]));
  const projIds = patches.map((p) => p.projectId).filter((x): x is string => !!x);
  const codes = patches.map((p) => p.accountCode).filter((x): x is string => !!x);
  const [projects, accounts] = await Promise.all([
    prisma.project.findMany({ where: { id: { in: projIds }, deletedAt: null }, select: { id: true } }),
    prisma.coaAccount.findMany({ where: { code: { in: codes } } }),
  ]);
  const prj = new Set(projects.map((p) => p.id));
  const acc = new Map(accounts.map((a) => [a.code, a]));
  const errs: string[] = [];
  const next = d.lines.map((l) => ({ ...l, poDate: l.poDate, bpgDate: l.bpgDate }));
  for (const p of patches) {
    const cur = next.find((x) => x.id === p.id);
    if (!cur || !byId.has(p.id)) return { error: "Item PR tidak ditemukan. Muat ulang halaman." };
    const n = `Item ${cur.sortOrder + 1} (${cur.description ?? "-"}): `;
    if (p.projectId !== undefined) {
      if (p.projectId && !prj.has(p.projectId)) errs.push(`${n}project tidak ditemukan.`);
      cur.projectId = p.projectId || null;
    }
    if (p.accountCode !== undefined) {
      const c = (p.accountCode || "").trim();
      if (c && !/^\d{4}$/.test(c)) errs.push(`${n}akun harus 4 angka.`);
      else if (c && !acc.get(c)) errs.push(`${n}akun ${c} tidak ada di master akun.`);
      else if (c && !acc.get(c)!.isCost) errs.push(`${n}akun ${c} bukan akun biaya.`);
      cur.accountCode = c || null;
    }
    if (p.poNumber !== undefined) cur.poNumber = p.poNumber?.trim().slice(0, 60) || null;
    if (p.vendor !== undefined) cur.vendor = p.vendor?.trim().slice(0, 150) || null;
    if (p.bpgNumber !== undefined) cur.bpgNumber = p.bpgNumber?.trim().slice(0, 60) || null;
    if (p.poAmount !== undefined) cur.poAmount = p.poAmount ? new Prisma.Decimal(Math.round(p.poAmount)) : null;
    if (p.poDate !== undefined) cur.poDate = dateOrNull(p.poDate);
    if (p.bpgDate !== undefined) cur.bpgDate = dateOrNull(p.bpgDate);
    if (cur.bpgNumber && !(Number(cur.poAmount ?? 0) > 0)) errs.push(`${n}isi nilai PO bila BPG sudah ada.`);
    if (cur.bpgNumber && !cur.bpgDate) errs.push(`${n}isi tanggal BPG.`);
  }
  const fin = next.filter((l) => l.bpgNumber && Number(l.poAmount ?? 0) > 0 && Number(l.prAmount ?? 0) > 0);
  const fa = fin.reduce((s, l) => s + Number(l.prAmount), 0);
  const fp = fin.reduce((s, l) => s + Number(l.poAmount), 0);
  if (fp > fa) errs.push(`Total nilai PO item yang sudah BPG (${rp(fp)}) tidak boleh melebihi total nilai PR-nya (${rp(fa)}).`);
  if (errs.length) return { error: errs.join("\n") };
  const rec = recognizedAmounts(next.map((l) => procOf({ ...l, prAmount: Number(l.prAmount ?? 0), poAmount: Number(l.poAmount ?? 0) })));
  let changed = 0;
  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < next.length; i++) {
      const l = next[i];
      const o = byId.get(l.id)!;
      const amount = new Prisma.Decimal(rec[i]);
      const same =
        o.projectId === l.projectId && o.accountCode === l.accountCode && o.poNumber === l.poNumber && o.vendor === l.vendor && o.bpgNumber === l.bpgNumber &&
        Number(o.poAmount ?? 0) === Number(l.poAmount ?? 0) && +(o.poDate ?? 0) === +(l.poDate ?? 0) && +(o.bpgDate ?? 0) === +(l.bpgDate ?? 0) && Number(o.amount) === rec[i];
      if (same) continue;
      changed++;
      await tx.costDocumentLine.update({
        where: { id: l.id },
        data: { projectId: l.projectId, accountCode: l.accountCode, poNumber: l.poNumber, poDate: l.poDate, poAmount: l.poAmount, vendor: l.vendor, bpgNumber: l.bpgNumber, bpgDate: l.bpgDate, amount },
      });
    }
    const vendors = Array.from(new Set(next.map((l) => l.vendor).filter(Boolean)));
    await tx.costDocument.update({ where: { id: d.id }, data: { vendor: vendors.join(", ") || d.vendor } });
    await syncExpenses(tx, d.id, userName);
  }, { timeout: 30_000 });
  return { changed };
}

/** Pulihkan dokumen yang dibatalkan; biaya project dibuat kembali (sumber: KOMPAS batalPr_impl, pulihkan). */
export async function restoreCostDocument(id: string, userName: string) {
  const d = await prisma.costDocument.findUnique({ where: { id }, include: { lines: { select: { id: true } } } });
  if (!d) return "Dokumen tidak ditemukan.";
  if (d.status !== "BATAL") return "Dokumen tidak dalam keadaan dibatalkan.";
  if (d.number && (await prisma.costDocument.findFirst({ where: { type: d.type, number: d.number, status: { not: "BATAL" }, NOT: { id } }, select: { id: true } }))) return `Nomor ${d.number} sudah dipakai dokumen lain yang aktif.`;
  const status = d.type === "UMK" ? (d.lines.length ? "DIPERJAB" : "TERBUKA") : "AKTIF";
  await prisma.$transaction(async (tx) => {
    await tx.costDocument.update({ where: { id }, data: { status, cancelReason: null } });
    await syncExpenses(tx, id, userName);
  });
  return null;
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
