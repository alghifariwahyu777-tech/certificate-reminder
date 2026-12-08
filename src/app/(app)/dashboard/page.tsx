import Link from "next/link";
import { RUNNING_CERT_WHERE } from "@/lib/brevet-shared";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getDaysRemaining, getJakartaToday } from "@/lib/status";
import { REMINDER_MILESTONES } from "@/lib/reminder";
import { Navbar } from "@/components/layout/Navbar";
import { DashboardTabs } from "@/components/dashboard/DashboardTabs";
import { RecentActivity } from "@/components/dashboard/RecentActivity";
import { ReminderCenter } from "@/components/dashboard/ReminderCenter";
import { ENTITY_ICON } from "@/lib/entity-icons";
import { PageBody } from "@/components/layout/PageBody";
import { Notice } from "@/components/ui/Notice";
import { can } from "@/lib/permissions";
import { StatCard, StatGrid } from "@/components/ui/Stat";
import { buildWeeklySdm } from "@/lib/weekly-sdm";
import { getClientFeaturesEnabled } from "@/lib/features";

export default async function DashboardPage() {
  const session = await getSession();
  const clientFeatures = await getClientFeaturesEnabled();

  // Date boundaries computed once and reused across every count query below,
  // so status ("Active"/"Expiring Soon"/"Expired") stays consistent with
  // lib/status.ts without having to load every row into Node just to filter
  // in JavaScript — each number here is a single COUNT() at the database.
  const today = getJakartaToday();
  const in30 = new Date(today);
  in30.setDate(in30.getDate() + 30);
  const in60 = new Date(today);
  in60.setDate(in60.getDate() + 60);
  const in90 = new Date(today);
  in90.setDate(in90.getDate() + 90);
  const in365 = new Date(today);
  in365.setDate(in365.getDate() + 365);

  const notDeleted = { deletedAt: null } as const;

  const [
    total,
    active,
    expired,
    within30,
    within60,
    within90,
    renewalInProgress,
    upcoming,
    trendRows,
    categories,
    personnelTotal,
    personnelExpired,
    personnelWithin30,
    personnelUpcoming,
    projectOngoing,
    projectCompleted,
    projectExpired,
    projectWithin30,
    projectUpcoming,
    equipmentTotal,
    equipmentExpired,
    equipmentWithin30,
    equipmentUpcoming,
  ] = await Promise.all([
    // sertifikat klien hanya dihitung bila fitur layanan klien aktif (menghemat query)
    clientFeatures ? prisma.certificate.count({ where: notDeleted }) : 0,
    clientFeatures ? prisma.certificate.count({ where: { ...notDeleted, expiryDate: { gt: in30 } } }) : 0,
    clientFeatures ? prisma.certificate.count({ where: { ...notDeleted, expiryDate: { lt: today } } }) : 0,
    clientFeatures ? prisma.certificate.count({ where: { ...notDeleted, expiryDate: { gte: today, lte: in30 } } }) : 0,
    clientFeatures ? prisma.certificate.count({ where: { ...notDeleted, expiryDate: { gte: today, lte: in60 } } }) : 0,
    clientFeatures ? prisma.certificate.count({ where: { ...notDeleted, expiryDate: { gte: today, lte: in90 } } }) : 0,
    clientFeatures
      ? prisma.certificate.count({
          where: { ...notDeleted, expiryDate: { gte: today, lte: in30 }, renewals: { some: {} } },
        })
      : 0,
    clientFeatures
      ? prisma.certificate.findMany({
          where: { ...notDeleted, expiryDate: { lte: in30 } },
          orderBy: { expiryDate: "asc" },
          take: 8,
          include: { category: true },
        })
      : [],
    // Only the one field the trend chart needs — not full rows with joins.
    clientFeatures
      ? prisma.certificate.findMany({
          where: { ...notDeleted, expiryDate: { gte: today, lte: in365 } },
          select: { expiryDate: true },
        })
      : [],
    clientFeatures ? prisma.category.findMany({ include: { _count: { select: { certificates: true } } } }) : [],

    // --- Personnel Certification ---
    prisma.personnelCertification.count({ where: notDeleted }),
    prisma.personnelCertification.count({ where: { ...RUNNING_CERT_WHERE, expiryDate: { lt: today } } }),
    prisma.personnelCertification.count({ where: { ...RUNNING_CERT_WHERE, expiryDate: { gte: today, lte: in30 } } }),
    prisma.personnelCertification.findMany({
      where: { ...RUNNING_CERT_WHERE, expiryDate: { lte: in30 } },
      orderBy: { expiryDate: "asc" },
      take: 8,
      include: { category: true, employee: { select: { name: true } } },
    }),

    // --- Project (ONGOING only — completed/cancelled projects don't need attention) ---
    prisma.project.count({ where: { ...notDeleted, status: "ONGOING" } }),
    prisma.project.count({ where: { ...notDeleted, status: "COMPLETED" } }),
    prisma.project.count({ where: { ...notDeleted, status: "ONGOING", targetEndDate: { lt: today } } }),
    prisma.project.count({
      where: { ...notDeleted, status: "ONGOING", targetEndDate: { gte: today, lte: in30 } },
    }),
    prisma.project.findMany({
      where: { ...notDeleted, status: "ONGOING", targetEndDate: { lte: in30 } },
      orderBy: { targetEndDate: "asc" },
      take: 8,
      include: { category: true },
    }),

    // --- Equipment Calibration ---
    prisma.equipment.count({ where: notDeleted }),
    prisma.equipment.count({ where: { ...notDeleted, nextCalibrationDate: { lt: today } } }),
    prisma.equipment.count({ where: { ...notDeleted, nextCalibrationDate: { gte: today, lte: in30 } } }),
    prisma.equipment.findMany({
      where: { ...notDeleted, nextCalibrationDate: { lte: in30 } },
      orderBy: { nextCalibrationDate: "asc" },
      take: 8,
      include: { category: true, pic: true },
    }),
  ]);

  const chartData = categories.map((c) => ({
    name: c.name,
    total: c._count.certificates,
  }));

  // --- Monthly trend: bucket the lightweight trendRows by month ---
  const monthLabels = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const trendBuckets = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth() + i, 1);
    return {
      key: `${d.getFullYear()}-${d.getMonth()}`,
      month: `${monthLabels[d.getMonth()]} '${String(d.getFullYear()).slice(2)}`,
      total: 0,
    };
  });
  const bucketIndex = new Map(trendBuckets.map((b, i) => [b.key, i]));
  for (const row of trendRows) {
    const expiry = new Date(row.expiryDate);
    const key = `${expiry.getFullYear()}-${expiry.getMonth()}`;
    const idx = bucketIndex.get(key);
    if (idx !== undefined) trendBuckets[idx].total += 1;
  }
  const trendData = trendBuckets.map((b) => ({ month: b.month, total: b.total }));

  // --- Reminder Center + Recent Activity (Admin only) ---
  let pendingReminderCount = 0;
  let recentEmailLogs: {
    id: string;
    certificateNumber: string;
    certificateName: string;
    milestoneDays: number;
    status: "SENT" | "FAILED" | "SKIPPED";
    recipient: string;
    sentAt: string;
  }[] = [];
  let recentActivity: { id: string; userName: string; description: string; createdAt: string }[] = [];

  if (can(session?.role, "system")) {
    // Reminders due today but not sent yet, per data type. Each type is two
    // small queries (matches, then already-sent logs); the four types run in
    // parallel so the page waits for one round trip pair, not four.
    const milestoneWindow = (field: string) =>
      (REMINDER_MILESTONES as readonly number[]).map((days) => {
        const target = new Date(today);
        target.setDate(target.getDate() + days);
        return { [field]: { gte: target, lt: new Date(target.getTime() + 24 * 60 * 60 * 1000) } };
      });
    const pending = <T extends { id: string }>(rows: T[], logged: { id: string | null; milestoneDays: number }[], dateOf: (r: T) => Date) => {
      const set = new Set(logged.map((l) => `${l.id}:${l.milestoneDays}`));
      return rows.filter((r) => !set.has(`${r.id}:${getDaysRemaining(dateOf(r))}`)).length;
    };
    const [pendingCertificates, pendingPersonnel, pendingProjects, pendingEquipment] = await Promise.all([
      (async () => {
        if (!clientFeatures) return 0;
        const rows = await prisma.certificate.findMany({ where: { ...notDeleted, OR: milestoneWindow("expiryDate") }, select: { id: true, expiryDate: true } });
        const logs = await prisma.emailLog.findMany({ where: { certificateId: { in: rows.map((c) => c.id) } }, select: { certificateId: true, milestoneDays: true } });
        return pending(rows, logs.map((l) => ({ id: l.certificateId, milestoneDays: l.milestoneDays })), (r) => r.expiryDate);
      })(),
      (async () => {
        const rows = await prisma.personnelCertification.findMany({ where: { ...RUNNING_CERT_WHERE, OR: milestoneWindow("expiryDate") }, select: { id: true, expiryDate: true } });
        const logs = await prisma.emailLog.findMany({ where: { personnelCertificationId: { in: rows.map((c) => c.id) } }, select: { personnelCertificationId: true, milestoneDays: true } });
        return pending(rows, logs.map((l) => ({ id: l.personnelCertificationId, milestoneDays: l.milestoneDays })), (r) => r.expiryDate!);
      })(),
      (async () => {
        const rows = await prisma.project.findMany({ where: { deletedAt: null, status: "ONGOING", OR: milestoneWindow("targetEndDate") }, select: { id: true, targetEndDate: true } });
        const logs = await prisma.emailLog.findMany({ where: { projectId: { in: rows.map((p) => p.id) } }, select: { projectId: true, milestoneDays: true } });
        return pending(rows, logs.map((l) => ({ id: l.projectId, milestoneDays: l.milestoneDays })), (r) => r.targetEndDate);
      })(),
      (async () => {
        const rows = await prisma.equipment.findMany({ where: { deletedAt: null, OR: milestoneWindow("nextCalibrationDate") }, select: { id: true, nextCalibrationDate: true } });
        const logs = await prisma.emailLog.findMany({ where: { equipmentId: { in: rows.map((e) => e.id) } }, select: { equipmentId: true, milestoneDays: true } });
        return pending(rows, logs.map((l) => ({ id: l.equipmentId, milestoneDays: l.milestoneDays })), (r) => r.nextCalibrationDate);
      })(),
    ]);

    pendingReminderCount = (clientFeatures ? pendingCertificates : 0) + pendingPersonnel + pendingProjects + pendingEquipment;

    const [logs, auditEntries] = await Promise.all([
      prisma.emailLog.findMany({
        where: clientFeatures ? undefined : { certificateId: null },
        orderBy: { sentAt: "desc" },
        take: 6,
        include: {
          certificate: { select: { certificateNumber: true, certificateName: true } },
          personnelCertification: { select: { certificationName: true, employee: { select: { name: true } } } },
          project: { select: { projectNumber: true, projectName: true } },
          equipment: { select: { assetNumber: true, name: true } },
        },
      }),
      // admin cabang: hanya aktivitas pengguna cabangnya
      prisma.user.findUnique({ where: { id: session!.userId }, select: { branchId: true } }).then(async (me) =>
        prisma.auditLog.findMany({
          where: me?.branchId ? { userId: { in: (await prisma.user.findMany({ where: { branchId: me.branchId }, select: { id: true } })).map((u) => u.id) } } : undefined,
          orderBy: { createdAt: "desc" },
          take: 6,
        })
      ),
    ]);

    // satu daftar untuk semua jenis pengingat: sertifikat klien, brevet, project, alat
    const nameOf = (l: (typeof logs)[number]): [string, string] | null =>
      l.certificate
        ? [l.certificate.certificateNumber, l.certificate.certificateName]
        : l.personnelCertification
          ? [l.personnelCertification.employee.name, l.personnelCertification.certificationName]
          : l.project
            ? [l.project.projectNumber, l.project.projectName]
            : l.equipment
              ? [l.equipment.assetNumber || "Alat", l.equipment.name]
              : null;
    recentEmailLogs = logs
      .filter((l) => nameOf(l) !== null)
      .map((l) => ({
        id: l.id,
        certificateNumber: nameOf(l)![0],
        certificateName: nameOf(l)![1],
        milestoneDays: l.milestoneDays,
        status: l.status as "SENT" | "FAILED" | "SKIPPED",
        recipient: l.recipient,
        sentAt: l.sentAt.toISOString(),
      }));
    recentActivity = auditEntries.map((a) => ({
      id: a.id,
      userName: a.userName,
      description: a.description,
      createdAt: a.createdAt.toISOString(),
    }));
  }

  const certificateData = {
    stats: {
      total,
      active,
      expiringSoon: within30,
      expired,
      extraLabel: "Sedang diperpanjang",
      extraValue: renewalInProgress,
    },
    upcoming: upcoming.map((c) => ({
      id: c.id,
      title: c.certificateName,
      subtitle: c.certificateNumber,
      secondary: c.category.name,
      date: c.expiryDate.toISOString(),
      daysRemaining: getDaysRemaining(c.expiryDate),
      detailHref: `/certificate/${c.id}`,
    })),
  };

  const personnelActive = personnelTotal - personnelExpired - personnelWithin30;
  const personnelData = {
    stats: { total: personnelTotal, active: personnelActive, expiringSoon: personnelWithin30, expired: personnelExpired },
    upcoming: personnelUpcoming.map((c) => ({
      id: c.id,
      title: c.certificationName,
      subtitle: c.certificationNumber || "-",
      secondary: `${c.employee.name}, ${c.category.name}`,
      date: c.expiryDate!.toISOString(),
      daysRemaining: getDaysRemaining(c.expiryDate!),
      detailHref: `/personnel-certifications/${c.id}`,
    })),
  };

  const projectActive = projectOngoing - projectExpired - projectWithin30;
  const projectData = {
    stats: {
      total: projectOngoing,
      active: projectActive,
      expiringSoon: projectWithin30,
      expired: projectExpired,
      extraLabel: "Selesai",
      extraValue: projectCompleted,
    },
    upcoming: projectUpcoming.map((p) => ({
      id: p.id,
      title: p.projectName,
      subtitle: p.projectNumber,
      secondary: `${p.clientName}, ${p.category.name}`,
      date: p.targetEndDate.toISOString(),
      daysRemaining: getDaysRemaining(p.targetEndDate),
      detailHref: `/projects/${p.id}`,
    })),
  };

  const equipmentActive = equipmentTotal - equipmentExpired - equipmentWithin30;
  const equipmentData = {
    stats: { total: equipmentTotal, active: equipmentActive, expiringSoon: equipmentWithin30, expired: equipmentExpired },
    upcoming: equipmentUpcoming.map((e) => ({
      id: e.id,
      title: e.name,
      subtitle: e.assetNumber || "-",
      secondary: `${e.pic.name}, ${e.category.name}`,
      date: e.nextCalibrationDate.toISOString(),
      daysRemaining: getDaysRemaining(e.nextCalibrationDate),
      detailHref: `/equipment/${e.id}`,
    })),
  };

  // SDM, UMK, dan pengajuan kalibrasi (integrasi HC Hub, KOMPAS, Inventra)
  const sdm = await buildWeeklySdm();
  const contractAttention = sdm.contractsSoon.length + sdm.contractsExpired;

  // Per-domain breakdown for the cross-domain "Perlu Perhatian" banner —
  // each domain's own Expiring Soon + Expired count.
  const attentionBreakdown = [
    { label: "Project", count: projectWithin30 + projectExpired, href: "/projects/dashboard", icon: ENTITY_ICON.project },
    { label: "Sertifikasi personil", count: personnelWithin30 + personnelExpired, href: "/personnel-certifications", icon: ENTITY_ICON.personnelCert },
    { label: "Kalibrasi alat", count: equipmentWithin30 + equipmentExpired, href: "/equipment", icon: ENTITY_ICON.equipment },
    { label: "Kontrak PTT", count: contractAttention, href: "/employees/contracts", icon: ENTITY_ICON.contract },
    { label: "UMK terlambat", count: sdm.lateUmk, href: "/projects/costs", icon: ENTITY_ICON.costDoc },
    ...(clientFeatures ? [{ label: "Sertifikat klien", count: within30 + expired, href: "/certificate", icon: ENTITY_ICON.certificate }] : []),
  ].filter((d) => d.count > 0);

  return (
    <>
      <Navbar title="Dasbor" subtitle="Ringkasan hal yang perlu ditindaklanjuti" adminName={session?.name || "Admin"} role={session?.role || "ADMIN"} />

      <PageBody>
        {attentionBreakdown.length > 0 && (
          <Notice
            tone="warning"
            title={`${attentionBreakdown.reduce((s, d) => s + d.count, 0)} data perlu ditindaklanjuti`}
            action={attentionBreakdown.map((d) => (
              <Link
                key={d.label}
                href={d.href}
                className="inline-flex items-center gap-1.5 rounded-full border border-signal-soonBorder bg-white px-3 py-1 text-xs font-semibold text-ink hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100"
              >
                <d.icon className="h-3.5 w-3.5 text-slate-500" aria-hidden />
                {d.count} {d.label.toLowerCase()}
              </Link>
            ))}
          >
            Sudah berakhir atau berakhir dalam 30 hari ke depan.
          </Notice>
        )}

        <DashboardTabs
          certificate={certificateData}
          personnel={personnelData}
          project={projectData}
          equipment={equipmentData}
          chartData={chartData}
          trendData={trendData}
          showCertificate={clientFeatures}
        />

        <section aria-label="SDM, UMK, dan pengajuan kalibrasi">
          <h2 className="mb-2 text-[13px] font-semibold text-slate-500">SDM, UMK, dan pengajuan kalibrasi</h2>
          <StatGrid cols={4}>
            <StatCard icon={ENTITY_ICON.employee} label="Pegawai aktif" value={`${sdm.activeEmployees} orang`} sub={`${sdm.ptt} PTT${sdm.pttNoContract ? `, ${sdm.pttNoContract} belum punya kontrak` : ""}`} href="/employees" />
            <StatCard
              icon={ENTITY_ICON.contract}
              label="Kontrak PTT"
              tone={sdm.contractsExpired ? "bad" : sdm.contractsSoon.length ? "warn" : "good"}
              value={`${sdm.contractsSoon.length} segera berakhir`}
              sub={`${sdm.contractsExpired} sudah berakhir, ${sdm.compensationPending} kompensasi belum dibayar`}
              href="/employees/contracts"
            />
            <StatCard icon={ENTITY_ICON.costDoc} label="UMK terbuka" tone={sdm.lateUmk ? "bad" : "default"} value={`${sdm.openUmk.length} UMK`} sub={sdm.lateUmk ? `${sdm.lateUmk} belum diperjab lebih dari 7 hari` : "Tidak ada yang terlambat"} href="/projects/costs" />
            <StatCard icon={ENTITY_ICON.equipment} label="Pengajuan kalibrasi" tone={sdm.calStale ? "warn" : "default"} value={`${sdm.calRequests.length} berjalan`} sub={sdm.calStale ? `${sdm.calStale} tidak bergerak lebih dari 7 hari` : "Semua bergerak"} href="/equipment?tab=pengajuan" />
          </StatGrid>
        </section>

        {can(session?.role, "system") && (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_1.4fr]">
            <RecentActivity items={recentActivity} />
            <ReminderCenter
              pendingCount={pendingReminderCount}
              emailConfigured={!!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD)}
              recentLogs={recentEmailLogs}
            />
          </div>
        )}
      </PageBody>
    </>
  );
}
