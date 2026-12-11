import { prisma } from "@/lib/prisma";
import { withoutBranchScope } from "@/lib/branch-scope";
import { brandedEmail, esc, sendHtmlMail, appUrl, button } from "@/lib/mail-layout";
import { getJakartaToday } from "@/lib/status";
import { expiryLevel, formatContractNumber, parseContractSeq, hasContract, needsAssessment, type ExpiryLevel } from "@/lib/hr-shared";
import { formatDate } from "@/lib/utils";

export async function getHrSettings() {
  const s = await prisma.appSettings.findUnique({ where: { id: "default" } });
  return {
    branchCode: s?.branchCode || "CAB",
    recipients: s?.hrReminderRecipients || "",
    warnDays: s?.contractWarningDays ?? 60,
  };
}

/** Kode cabang untuk penomoran: cabang pegawai, atau kode di Pengaturan bila pegawai belum punya cabang. */
async function branchCodeFor(employeeId?: string | null): Promise<string> {
  if (employeeId) {
    const e = await withoutBranchScope(() => prisma.employee.findUnique({ where: { id: employeeId }, select: { branch: { select: { code: true } } } }));
    if (e?.branch?.code) return e.branch.code;
  }
  return (await getHrSettings()).branchCode;
}

/**
 * Nomor kontrak berikutnya untuk tahun tanggal pembuatan: nomor terbesar tahun itu + 1
 * (sumber: HC Hub, PKWT.gs nomorKontrakBerikut_). Urutan berjalan per cabang, karena kode
 * cabang ada di dalam nomor (0001/KODE-ROMAWI/HC/TAHUN).
 */
export async function nextContractNumber(issueDate: Date, employeeId?: string | null): Promise<string> {
  const branchCode = await branchCodeFor(employeeId);
  const year = new Date(issueDate.getTime() + 7 * 3_600_000).getUTCFullYear();
  const mark = { contains: `/${branchCode}-`, endsWith: `/HC/${year}` };
  // urutan dipakai bersama nomor kontrak dan nomor BAST kompensasi (sumber: HC Hub, nomorKontrakBerikut_)
  const [rows, basts] = await withoutBranchScope(() =>
    Promise.all([
      prisma.employeeContract.findMany({ where: { contractNumber: mark }, select: { contractNumber: true } }),
      prisma.employeeCompensation.findMany({ where: { bastNumber: mark }, select: { bastNumber: true } }),
    ])
  );
  const max = [...rows.map((r) => r.contractNumber), ...basts.map((b) => b.bastNumber || "")].reduce((m, n) => Math.max(m, parseContractSeq(n, year) ?? 0), 0);
  return formatContractNumber(max + 1, branchCode, issueDate);
}

type ContractLite = { id: string; contractType: string; startDate: Date; endDate: Date; contractNumber: string };

/** Kontrak periode terakhir: Awal/Perpanjangan dengan tanggal selesai paling akhir (amandemen tidak membuka periode). */
export function currentPeriod<T extends ContractLite>(contracts: T[]): T | null {
  const periods = contracts.filter((c) => c.contractType !== "AMANDEMEN");
  const pool = periods.length ? periods : contracts;
  return pool.reduce<T | null>((best, c) => (!best || c.endDate > best.endDate ? c : best), null);
}

export type HrReminderItem = {
  key: string;
  kind: "KONTRAK" | "ASESMEN";
  level: ExpiryLevel;
  days: number;
  employeeId: string;
  name: string;
  title: string;
  detail: string;
  branchId: string | null;
  /** email PM project tempat PTT Proyek ditempatkan, ikut ditembuskan (CC) */
  pmEmail: string | null;
};

/**
 * Kejadian pengingat SDM hari ini (sumber: HC Hub, Modul.gs kumpulkanPengingat_):
 * - kontrak PTT (periode terakhir) berakhir dalam ambang hari (bawaan 60) sampai 90 hari sesudahnya;
 * - PTT Reguler tanpa asesmen psikologi, atau asesmennya akan/sudah kedaluwarsa.
 * Pegawai yang sudah dijadwalkan resign/PHK tidak diingatkan kontraknya.
 */
export async function collectHrReminders(): Promise<HrReminderItem[]> {
  const { warnDays } = await getHrSettings();
  const employees = await prisma.employee.findMany({
    where: { isActive: true, employeeType: { in: ["PTT Reguler", "PTT Proyek"] } },
    include: {
      contracts: { select: { id: true, contractType: true, startDate: true, endDate: true, contractNumber: true } },
      assessments: { orderBy: { expiryDate: "desc" }, take: 1 },
      terminations: { where: { status: "DIJADWALKAN" }, select: { id: true } },
      project: { select: { projectName: true, picEmail: true } },
    },
  });
  const out: HrReminderItem[] = [];
  for (const e of employees) {
    if (hasContract(e.employeeType) && !e.terminations.length) {
      const c = currentPeriod(e.contracts);
      if (c) {
        const { level, days } = expiryLevel(c.endDate, warnDays);
        if (days !== null && level !== "Aktif" && days >= -90) {
          out.push({
            key: `KONTRAK|${c.id}|${level}`,
            kind: "KONTRAK",
            level,
            days,
            employeeId: e.id,
            name: e.name,
            title: days < 0 ? "Kontrak PKWT telah berakhir" : "Kontrak PKWT akan berakhir",
            detail: `${c.contractNumber}, berakhir ${formatDate(c.endDate)}${e.project ? `, ${e.project.projectName}` : ""}`,
            branchId: e.branchId,
            pmEmail: e.employeeType === "PTT Proyek" ? e.project?.picEmail || null : null,
          });
        }
      }
    }
    if (needsAssessment(e.employeeType)) {
      const a = e.assessments[0];
      if (!a) {
        out.push({ key: `ASESMEN|${e.id}|Belum Ada`, kind: "ASESMEN", level: "Belum Ada", days: -99999, employeeId: e.id, name: e.name, title: "Belum ada asesmen psikologi", detail: "PTT Reguler wajib memiliki asesmen psikologi (berlaku 2 tahun) untuk perpanjangan kontrak.", branchId: e.branchId, pmEmail: null });
      } else {
        const { level, days } = expiryLevel(a.expiryDate, warnDays);
        if (days !== null && level !== "Aktif") {
          out.push({ key: `ASESMEN|${a.id}|${level}`, kind: "ASESMEN", level, days, employeeId: e.id, name: e.name, title: days < 0 ? "Asesmen psikologi kedaluwarsa" : "Asesmen psikologi akan kedaluwarsa", detail: `Berlaku sampai ${formatDate(a.expiryDate)}`, branchId: e.branchId, pmEmail: null });
        }
      }
    }
  }
  return out.sort((a, b) => a.days - b.days);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const emails = (v: string | null | undefined) => (v || "").split(/[\s,;]+/).filter((e) => EMAIL_RE.test(e)).map((e) => e.toLowerCase());

/**
 * Penerima ringkasan satu cabang (sumber: HC Hub, penerimaPengingat_, dibuat per cabang):
 * daftar penerima cabang, atau pengguna HC aktif cabang itu, atau daftar di Pengaturan,
 * atau pengguna HC pusat, atau Admin aktif.
 */
async function hrRecipients(branchId: string | null, configured: string): Promise<string[]> {
  if (branchId) {
    const b = await prisma.branch.findUnique({ where: { id: branchId }, select: { hrReminderRecipients: true } });
    const list = emails(b?.hrReminderRecipients);
    if (list.length) return Array.from(new Set(list));
    const hc = await prisma.user.findMany({ where: { isActive: true, role: "HC", branchId }, select: { email: true } });
    if (hc.length) return hc.map((u) => u.email);
  }
  const list = emails(configured);
  if (list.length) return Array.from(new Set(list));
  const hc = await prisma.user.findMany({ where: { isActive: true, role: "HC", branchId: null }, select: { email: true } });
  if (hc.length) return hc.map((u) => u.email);
  const admins = await prisma.user.findMany({ where: { isActive: true, role: "ADMIN" }, select: { email: true } });
  return admins.map((u) => u.email);
}

const LEVEL_COLOR: Record<string, string> = { Expired: "#B42318", "H-30": "#C2410C", "H-60": "#A16207", "Belum Ada": "#6D28D9" };

/**
 * Kirim SATU email ringkasan per cabang berisi kejadian baru saja; setiap kunci dicatat di HrReminderLog
 * sehingga satu kejadian pada satu level hanya dikirim sekali (sumber: HC Hub, jalankanPengingat_).
 * PM project ikut ditembuskan untuk kontrak PTT Proyek di project-nya.
 */
export async function runHrReminders(): Promise<{ items: HrReminderItem[]; status: "SENT" | "FAILED" | "SKIPPED" | "NONE"; error?: string }> {
  const all = await collectHrReminders();
  if (!all.length) return { items: [], status: "NONE" };
  const sent = await prisma.hrReminderLog.findMany({ where: { key: { in: all.map((i) => i.key) }, status: "SENT" }, select: { key: true } });
  const done = new Set(sent.map((s) => s.key));
  const fresh = all.filter((i) => !done.has(i.key));
  if (!fresh.length) return { items: [], status: "NONE" };

  const { recipients: configured } = await getHrSettings();
  const byBranch = new Map<string, HrReminderItem[]>();
  for (const i of fresh) {
    const k = i.branchId || "";
    byBranch.set(k, [...(byBranch.get(k) || []), i]);
  }
  const results: { status: "SENT" | "FAILED" | "SKIPPED"; error?: string }[] = [];
  for (const [branchKey, items] of byBranch) {
    const branchId = branchKey || null;
    const branch = branchId ? await prisma.branch.findUnique({ where: { id: branchId }, select: { name: true } }) : null;
    const to = await hrRecipients(branchId, configured);
    const cc = Array.from(new Set(items.map((i) => i.pmEmail).filter((e): e is string => !!e && EMAIL_RE.test(e)).map((e) => e.toLowerCase()))).filter((e) => !to.includes(e));
    const r = await sendSummary(items, to, cc, branch?.name || null);
    results.push(r);
    // Hanya SENT yang dianggap selesai; FAILED/SKIPPED (mis. email belum dikonfigurasi) dicoba lagi pada run berikutnya.
    const recipient = [...to, ...cc.map((e) => `cc:${e}`)].join(", ") || "-";
    for (const i of items) {
      await prisma.hrReminderLog.upsert({
        where: { key: i.key },
        create: { key: i.key, kind: i.kind, level: i.level, subject: `${i.name}: ${i.title}`, recipient, status: r.status, error: r.error },
        update: { status: r.status, error: r.error, recipient, sentAt: new Date() },
      });
    }
  }
  const status = results.some((r) => r.status === "SENT") ? "SENT" : results.some((r) => r.status === "FAILED") ? "FAILED" : "SKIPPED";
  return { items: fresh, status, error: results.find((r) => r.error)?.error };
}

async function sendSummary(fresh: HrReminderItem[], to: string[], cc: string[], branchName: string | null): Promise<{ status: "SENT" | "FAILED" | "SKIPPED"; error?: string }> {
  const groups: Record<string, HrReminderItem[]> = {};
  for (const i of fresh) (groups[i.kind === "KONTRAK" ? "Kontrak PKWT" : "Asesmen psikologi"] ||= []).push(i);
  const body =
    `<p style="margin:0 0 14px">Ringkasan pengingat SDM${branchName ? ` ${esc(branchName)}` : ""} per ${esc(formatDate(getJakartaToday()))}: <b>${fresh.length} hal baru</b> perlu ditindaklanjuti.</p>` +
    Object.entries(groups)
      .map(
        ([g, items]) =>
          `<h3 style="margin:16px 0 6px;color:#123F6B;font-size:15px">${esc(g)} (${items.length})</h3><table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px">` +
          items
            .map(
              (i) =>
                `<tr><td style="border:1px solid #E2E8F0;padding:7px 9px;width:84px;white-space:nowrap"><b style="color:${LEVEL_COLOR[i.level] || "#334155"}">${esc(i.level === "Expired" ? "Berakhir" : i.level)}</b></td><td style="border:1px solid #E2E8F0;padding:7px 9px"><b>${esc(i.name)}</b>, ${esc(i.title)}<br><span style="color:#64748B">${esc(i.detail)}</span></td></tr>`
            )
            .join("") +
          `</table>`
      )
      .join("") +
    (cc.length ? `<p style="margin:14px 0 0;color:#64748B;font-size:12px">Ditembuskan ke PM project untuk kontrak PTT Proyek.</p>` : "") +
    `<p style="margin:18px 0 0">${button(appUrl("/employees/contracts"), "Buka Kontrak Pegawai")}</p>`;
  const html = brandedEmail({ kicker: "Pengingat Kontrak dan Asesmen Pegawai", body });
  if (!to.length) return { status: "SKIPPED", error: "Belum ada penerima: isi penerima pengingat SDM di Pengaturan, Cabang atau Pengaturan, atau buat pengguna HC." };
  const r = await sendHtmlMail({ to: to.join(", "), cc: cc.length ? cc.join(", ") : undefined, subject: `[SIMPRO] Pengingat SDM${branchName ? ` ${branchName}` : ""}: ${fresh.length} hal`, html });
  return { status: r.status, error: r.errorMessage };
}

/**
 * Terapkan resign/PHK: pegawai jadi nonaktif bila tanggal efektif sudah tiba ATAU surat bertanda tangan
 * sudah diunggah (sumber: HC Hub, Modul.gs terapkanResign_).
 */
export async function applyTermination(id: string): Promise<boolean> {
  const t = await prisma.employeeTermination.findUnique({ where: { id } });
  if (!t || t.status === "SELESAI") return false;
  const today = getJakartaToday();
  if (t.effectiveDate > today && !t.fileUrl) return false;
  await prisma.$transaction([
    prisma.employee.update({ where: { id: t.employeeId }, data: { isActive: false, exitDate: t.effectiveDate } }),
    prisma.employeeTermination.update({ where: { id }, data: { status: "SELESAI", appliedAt: new Date() } }),
  ]);
  return true;
}

export async function applyDueTerminations(): Promise<number> {
  const due = await prisma.employeeTermination.findMany({ where: { status: "DIJADWALKAN" }, select: { id: true } });
  let n = 0;
  for (const t of due) if (await applyTermination(t.id)) n++;
  return n;
}

/** Ubah isian formulir pegawai (sudah tervalidasi) menjadi data Prisma. */
export function employeeData(d: import("@/lib/validations").EmployeeInput) {
  const t = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
  const dt = (v: string | null | undefined) => (v ? new Date(v) : null);
  return {
    name: d.name.trim(),
    employeeId: t(d.employeeId),
    position: t(d.position),
    departmentId: d.departmentId || null,
    email: d.email.trim(),
    isActive: d.isActive,
    employeeType: d.employeeType || "PT",
    // NIK/NPWP/rekening tidak dikirim ke halaman; bila tidak diisi ulang (undefined) nilai lama dipertahankan
    ...(d.nik !== undefined ? { nik: t(d.nik) } : {}),
    birthPlace: t(d.birthPlace),
    birthDate: dt(d.birthDate),
    gender: t(d.gender),
    religion: t(d.religion),
    maritalStatus: t(d.maritalStatus),
    childrenCount: d.childrenCount ?? null,
    education: t(d.education),
    major: t(d.major),
    ...(d.npwp !== undefined ? { npwp: t(d.npwp) } : {}),
    phone: t(d.phone),
    address: t(d.address),
    bankName: t(d.bankName),
    ...(d.bankAccount !== undefined ? { bankAccount: t(d.bankAccount) } : {}),
    jobLevel: t(d.jobLevel),
    field: t(d.field),
    portfolio: t(d.portfolio),
    workUnit: t(d.workUnit),
    workLocation: t(d.workLocation),
    structuralRole: t(d.structuralRole),
    lsCompany: d.employeeType === "LS" ? t(d.lsCompany) : null,
    projectId: d.employeeType === "PTT Proyek" || d.employeeType === "LS" ? d.projectId || null : null,
    joinDate: dt(d.joinDate),
    notes: t(d.notes),
  };
}
