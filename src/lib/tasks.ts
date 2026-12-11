import { getClientFeaturesEnabled } from "@/lib/features";
import { prisma } from "@/lib/prisma";
import { coachingCutoff } from "@/lib/hr-shared";
import { RUNNING_CERT_WHERE } from "@/lib/brevet-shared";
import { getJakartaToday } from "@/lib/status";
import { getProjectPortfolio } from "@/lib/project-monitoring";
import { getPersonnelMapping } from "@/lib/personnel-mapping";
import { buildAttention, type TaskOwner } from "@/lib/project-tasks";
import type { Role } from "@/lib/permissions";
import { collectHrReminders } from "@/lib/hr";
import { CAL_OPEN } from "@/lib/calibration-shared";

/**
 * Everything the departments have to act on, in one list. Each task names the
 * department that acts and links straight to the place where it is done, so
 * the work that passes between PM, QHSE, HC, Keuangan and management is
 * visible to all of them.
 */
export type Task = {
  key: string;
  owner: TaskOwner;
  tone: "bad" | "warn";
  title: string;
  /** Project name, or the kind of data for tasks outside projects. */
  subject: string;
  href: string;
  /** project yang bersangkutan, bila tugas ini milik satu project */
  projectId?: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Which department's tasks a role sees first. */
export function ownerOfRole(role: Role | string | undefined): TaskOwner | null {
  switch (role) {
    case "PM":
    case "QHSE":
    case "HC":
    case "FINANCE":
    case "MANAGEMENT":
    case "ADMIN":
      return role;
    default:
      return null;
  }
}

/** `portfolio`: data monitoring yang sudah dimuat halaman (mis. Dasbor), agar tidak dihitung dua kali. */
export async function getTasks(opts: { portfolio?: Awaited<ReturnType<typeof getProjectPortfolio>> } = {}): Promise<Task[]> {
  const today = getJakartaToday();
  const t = today.getTime();
  const in30 = new Date(t + 30 * DAY_MS);
  const notDeleted = { deletedAt: null } as const;

  const year = today.getUTCFullYear();
  const quarter = Math.floor(today.getUTCMonth() / 3) + 1;
  const quarterEnd = Date.UTC(year, quarter * 3, 0);
  const [lnaWaiting, mustCoach, coached, compPending, umkLate] = await Promise.all([
    prisma.trainingRequest.count({ where: { status: "DIAJUKAN" } }),
    // hanya pegawai yang sudah wajib coaching triwulan ini (lihat coachingRequired)
    prisma.employee.count({ where: { isActive: true, employeeType: { in: ["PT", "PTT Reguler"] }, OR: [{ joinDate: null }, { joinDate: { lte: coachingCutoff(year, quarter) } }] } }),
    prisma.employeeCoaching.findMany({ where: { year, quarter, employee: { isActive: true, employeeType: { in: ["PT", "PTT Reguler"] }, OR: [{ joinDate: null }, { joinDate: { lte: coachingCutoff(year, quarter) } }] } }, distinct: ["employeeId"], select: { employeeId: true } }),
    prisma.employeeCompensation.count({ where: { status: { not: "DIBAYAR" } } }),
    prisma.costDocument.count({ where: { type: "UMK", status: "TERBUKA", docDate: { lt: new Date(t - 7 * DAY_MS) } } }),
  ]);
  const [hrItems, calWaiting, calStale, renewWaiting, pttNoContract] = await Promise.all([
    collectHrReminders(),
    prisma.calibrationRequest.count({ where: { status: "DIAJUKAN", equipment: { deletedAt: null } } }),
    // pengajuan belum ditangani lebih dari 7 hari (sumber: Inventra, pengingat mingguan pengajuan manual)
    prisma.calibrationRequest.count({ where: { status: { in: CAL_OPEN }, updatedAt: { lt: new Date(t - 7 * DAY_MS) }, equipment: { deletedAt: null } } }),
    prisma.personnelCertification.count({ where: { deletedAt: null, renewalStatus: "MENUNGGU" } }),
    prisma.employee.count({ where: { isActive: true, employeeType: { in: ["PTT Reguler", "PTT Proyek"] }, contracts: { none: {} } } }),
  ]);
  const [portfolio, mapping, persExpired, persSoon, eqExpired, eqSoon, certExpired, certSoon, appsWaiting, latePackages] = await Promise.all([
    opts.portfolio ?? getProjectPortfolio(),
    getPersonnelMapping(false),
    prisma.personnelCertification.count({ where: { ...RUNNING_CERT_WHERE, expiryDate: { lt: today } } }),
    prisma.personnelCertification.count({ where: { ...RUNNING_CERT_WHERE, expiryDate: { gte: today, lte: in30 } } }),
    prisma.equipment.count({ where: { ...notDeleted, nextCalibrationDate: { lt: today } } }),
    prisma.equipment.count({ where: { ...notDeleted, nextCalibrationDate: { gte: today, lte: in30 } } }),
    prisma.certificate.count({ where: { ...notDeleted, expiryDate: { lt: today } } }),
    prisma.certificate.count({ where: { ...notDeleted, expiryDate: { gte: today, lte: in30 } } }),
    prisma.application.count({ where: { status: { in: ["SUBMITTED", "DOCUMENT_REVIEW"] } } }),
    // paket pekerjaan still running after its target date
    prisma.projectPackage.findMany({
      where: { status: "ONGOING", endDate: { lt: today }, project: { deletedAt: null, status: "ONGOING", usePackages: true } },
      select: { id: true, sequence: true, name: true, endDate: true, project: { select: { id: true, projectName: true } } },
      orderBy: { endDate: "asc" },
      take: 50,
    }),
  ]);

  const tasks: Task[] = buildAttention(portfolio.rows, portfolio.today).map((a, i) => ({
    key: `p${i}`,
    owner: a.owner,
    tone: a.tone,
    title: a.text,
    subject: a.name,
    href: `/projects/${a.id}${a.at ? `#${a.at}` : ""}`,
    projectId: a.id,
  }));

  // QHSE: alat yang dipakai project berjalan tetapi kalibrasinya habis sebelum masa pakai selesai
  const eqUses = await prisma.projectEquipment.findMany({
    where: { project: { deletedAt: null, status: "ONGOING" }, equipment: { deletedAt: null } },
    select: { endDate: true, equipment: { select: { id: true, name: true, nextCalibrationDate: true } }, project: { select: { id: true, projectName: true, targetEndDate: true } } },
    take: 500,
  });
  for (const u of eqUses) {
    const until = u.endDate ?? u.project.targetEndDate;
    const next = u.equipment.nextCalibrationDate;
    if (next > until) continue;
    const expired = next.getTime() < t;
    tasks.push({
      key: `eq-${u.equipment.id}-${u.project.id}`,
      owner: "QHSE",
      tone: expired ? "bad" : "warn",
      title: expired
        ? `Alat ${u.equipment.name} dipakai di project ini, tetapi kalibrasinya sudah habis. Kalibrasi ulang atau ganti alat.`
        : `Kalibrasi alat ${u.equipment.name} habis ${next.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}, sebelum masa pakai di project selesai.`,
      subject: u.project.projectName,
      href: `/equipment/${u.equipment.id}`,
      projectId: u.project.id,
    });
  }

  // PM: packages still running after their target date
  for (const p of latePackages) {
    const days = Math.max(1, Math.round((t - p.endDate.getTime()) / DAY_MS));
    tasks.push({
      key: `pkg-${p.id}`,
      owner: "PM",
      tone: "bad",
      title: `Paket ${p.sequence} (${p.name}) lewat target selesai ${days} hari. Selesaikan, tandai selesai, atau perbarui tanggalnya.`,
      subject: p.project.projectName,
      href: `/projects/${p.project.id}?paket=${p.id}#jadwal/milestone`,
      projectId: p.project.id,
    });
  }

  // Human Capital: certifications of people who are on a running project
  for (const p of mapping) {
    const expired = p.warnings.filter((w) => w.expired);
    if (expired.length)
      tasks.push({
        key: `hc-${p.employeeId}`,
        owner: "HC",
        tone: "bad",
        title: `${p.name} bertugas di ${p.activeProjects} project dengan sertifikasi yang sudah berakhir: ${expired.map((w) => w.name).join(", ")}.`,
        subject: "Penugasan personil",
        href: "/projects/personnel",
      });
  }
  if (persExpired) tasks.push({ key: "hc-exp", owner: "HC", tone: "bad", title: `${persExpired} sertifikasi personil sudah berakhir.`, subject: "Sertifikasi personil", href: "/personnel-certifications" });
  if (persSoon) tasks.push({ key: "hc-soon", owner: "HC", tone: "warn", title: `${persSoon} sertifikasi personil berakhir dalam 30 hari.`, subject: "Sertifikasi personil", href: "/personnel-certifications" });

  // Human Capital: kontrak PKWT dan asesmen (sumber: HC Hub, kumpulkanPengingat_)
  const contracts = hrItems.filter((i) => i.kind === "KONTRAK");
  const ended = contracts.filter((i) => i.days < 0);
  const soon = contracts.filter((i) => i.days >= 0);
  if (ended.length) tasks.push({ key: "hc-kontrak-exp", owner: "HC", tone: "bad", title: `${ended.length} kontrak PTT sudah berakhir, pegawai masih aktif: ${ended.slice(0, 3).map((i) => i.name).join(", ")}${ended.length > 3 ? ", dan lainnya" : ""}. Perpanjang atau catat pemutusan.`, subject: "Kontrak pegawai", href: "/employees/contracts" });
  if (soon.length) tasks.push({ key: "hc-kontrak-soon", owner: "HC", tone: soon.some((i) => i.level === "H-30") ? "bad" : "warn", title: `${soon.length} kontrak PTT berakhir dalam ${Math.max(...soon.map((i) => i.days))} hari ke depan: ${soon.slice(0, 3).map((i) => i.name).join(", ")}${soon.length > 3 ? ", dan lainnya" : ""}.`, subject: "Kontrak pegawai", href: "/employees/contracts" });
  if (pttNoContract) tasks.push({ key: "hc-kontrak-none", owner: "HC", tone: "warn", title: `${pttNoContract} pegawai PTT belum punya kontrak tercatat, sehingga tidak bisa diingatkan.`, subject: "Kontrak pegawai", href: "/employees/contracts" });
  const asesmen = hrItems.filter((i) => i.kind === "ASESMEN");
  if (asesmen.length) tasks.push({ key: "hc-asesmen", owner: "HC", tone: "warn", title: `${asesmen.length} PTT Reguler belum punya asesmen psikologi atau asesmennya akan/sudah habis.`, subject: "Asesmen psikologi", href: "/employees/contracts" });
  if (renewWaiting) tasks.push({ key: "hc-renew", owner: "HC", tone: "warn", title: `${renewWaiting} sertifikasi ditandai perlu diperpanjang dan menunggu sertifikat baru dicatat.`, subject: "Sertifikasi personil", href: "/personnel-certifications" });

  if (lnaWaiting) tasks.push({ key: "hc-lna", owner: "HC", tone: "warn", title: `${lnaWaiting} pengajuan pelatihan menunggu dijadwalkan.`, subject: "Pengembangan pegawai", href: "/employees/development" });
  // coaching: diingatkan pada 21 hari terakhir triwulan (sumber: HC Hub, kumpulkanPengingat_)
  const daysLeft = Math.round((quarterEnd - t) / DAY_MS);
  if (daysLeft <= 21 && mustCoach > coached.length) tasks.push({ key: "hc-coach", owner: "HC", tone: daysLeft <= 7 ? "bad" : "warn", title: `${mustCoach - coached.length} pegawai belum coaching triwulan ${quarter}; batas ${daysLeft} hari lagi.`, subject: "Coaching triwulan", href: "/employees/development?tab=coaching" });
  if (compPending) tasks.push({ key: "hc-comp", owner: "HC", tone: "warn", title: `${compPending} kompensasi PTT belum dibayar.`, subject: "Kompensasi", href: "/employees/contracts" });
  // Keuangan: UMK belum diperjab lewat seminggu (sumber: KOMPAS, aturan UMK)
  if (umkLate) tasks.push({ key: "f-umk", owner: "FINANCE", tone: "bad", title: `${umkLate} UMK belum diperjab lebih dari seminggu; pengajuan UMK berikutnya tertahan.`, subject: "Realisasi biaya", href: "/projects/costs" });

  // QHSE: pengajuan kalibrasi (sumber: Inventra)
  if (calWaiting) tasks.push({ key: "q-req", owner: "QHSE", tone: "warn", title: `${calWaiting} pengajuan kalibrasi baru menunggu ditinjau.`, subject: "Kalibrasi alat", href: "/equipment?tab=pengajuan" });
  if (calStale) tasks.push({ key: "q-req-stale", owner: "QHSE", tone: "bad", title: `${calStale} pengajuan kalibrasi tidak diperbarui lebih dari 7 hari.`, subject: "Kalibrasi alat", href: "/equipment?tab=pengajuan" });

  // QHSE: calibration
  if (eqExpired) tasks.push({ key: "q-exp", owner: "QHSE", tone: "bad", title: `${eqExpired} alat sudah melewati jadwal kalibrasi.`, subject: "Kalibrasi alat", href: "/equipment" });
  if (eqSoon) tasks.push({ key: "q-soon", owner: "QHSE", tone: "warn", title: `${eqSoon} alat harus dikalibrasi dalam 30 hari.`, subject: "Kalibrasi alat", href: "/equipment" });

  // Admin: client certificates and applications (hanya bila fitur layanan klien aktif)
  const clientFeatures = await getClientFeaturesEnabled();
  if (clientFeatures && appsWaiting) tasks.push({ key: "a-app", owner: "ADMIN", tone: "warn", title: `${appsWaiting} permohonan klien menunggu pemeriksaan.`, subject: "Permohonan", href: "/applications" });
  if (clientFeatures && certExpired) tasks.push({ key: "a-exp", owner: "ADMIN", tone: "bad", title: `${certExpired} sertifikat klien sudah berakhir.`, subject: "Sertifikat klien", href: "/certificate" });
  if (clientFeatures && certSoon) tasks.push({ key: "a-soon", owner: "ADMIN", tone: "warn", title: `${certSoon} sertifikat klien berakhir dalam 30 hari.`, subject: "Sertifikat klien", href: "/certificate" });

  // Management: decisions, not data entry
  const ongoing = portfolio.rows.filter((r) => r.status === "ONGOING");
  const critical = ongoing.filter((r) => r.summary.health === "KRITIS");
  if (critical.length)
    tasks.push({
      key: "m-crit",
      owner: "MANAGEMENT",
      tone: "bad",
      title: `${critical.length} project berstatus kritis memerlukan keputusan: ${critical.slice(0, 3).map((r) => r.projectName).join(", ")}${critical.length > 3 ? ", dan lainnya" : ""}.`,
      subject: "Portofolio project",
      href: "/projects/dashboard#ringkasan",
    });
  const below = ongoing.filter((r) => r.margin.belowTarget);
  if (below.length) {
    const gap = below.reduce((s, r) => s + r.margin.targetGap, 0);
    tasks.push({
      key: "m-margin",
      owner: "MANAGEMENT",
      tone: "warn",
      title: `${below.length} project diproyeksikan di bawah target margin, total kekurangan ${(gap / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 0 })} juta rupiah.`,
      subject: "Portofolio project",
      href: "/projects/dashboard#keuangan",
    });
  }

  return tasks.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "bad" ? -1 : 1));
}
