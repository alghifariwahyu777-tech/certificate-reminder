import { getClientFeaturesEnabled } from "@/lib/features";
import { prisma } from "@/lib/prisma";
import { withoutBranchScope } from "@/lib/branch-scope";
import { RUNNING_CERT_WHERE } from "@/lib/brevet-shared";
import { getDaysRemaining } from "@/lib/status";
import { sendReminderEmail } from "@/lib/email";
import { sendPersonnelReminderEmail } from "@/lib/personnel-email";
import { sendProjectReminderEmail } from "@/lib/project-email";
import { sendEquipmentReminderEmail } from "@/lib/equipment-email";
import { runProjectMonitoringAlerts } from "@/lib/project-alerts";
import { takeWeeklySnapshots } from "@/lib/project-snapshots";
import { runWeeklyReport } from "@/lib/weekly-report-send";
import { applyDueTerminations, runHrReminders } from "@/lib/hr";
import { LEVEL_LABEL } from "@/lib/hr-shared";

/** Reminder milestones per spec: days remaining before expiry (0 = expiry day itself). */
export const REMINDER_MILESTONES = [90, 60, 30, 14, 7, 3, 1, 0] as const;

export type ReminderRunSummary = {
  checked: number;
  sent: number;
  failed: number;
  skipped: number;
  details: {
    certificateNumber: string;
    certificateName: string;
    milestoneDays: number;
    label?: string; // shown instead of "H-{milestoneDays}" for non-milestone alerts (project realisasi)
    status: "SENT" | "FAILED" | "SKIPPED";
    errorMessage?: string;
  }[];
};

/**
 * Checks every certificate AND every personnel certification against the
 * same reminder milestone schedule, sending an email for anything that
 * lands exactly on a milestone today. Each (record, milestone) pair is
 * only ever sent once — tracked via EmailLog's unique constraints — so
 * running this check multiple times in a day is always safe.
 */
export async function runReminderCheck(): Promise<ReminderRunSummary> {
  const summary: ReminderRunSummary = { checked: 0, sent: 0, failed: 0, skipped: 0, details: [] };

  // Every ACTIVE supervisor is CC'd on every reminder across all four
  // domains — fetched once per run rather than per record, since it's the
  // same list regardless of which certificate/project/equipment triggered
  // the email. Toggling a supervisor active/inactive here immediately
  // changes who's CC'd everywhere on the next run.
  // Atasan per cabang: atasan cabang menerima tembusan data cabangnya; atasan pusat (tanpa cabang) menerima semua.
  const activeSupervisors = await withoutBranchScope(() =>
    prisma.supervisor.findMany({ where: { isActive: true }, select: { email: true, branchId: true } })
  );
  const supervisorCc: SupervisorCc = (branchId) =>
    activeSupervisors.filter((s) => !s.branchId || s.branchId === branchId).map((s) => s.email).join(", ") || undefined;

  await runCertificateReminders(summary, supervisorCc);
  await runPersonnelReminders(summary, supervisorCc);
  await runProjectReminders(summary, supervisorCc);
  await runProjectMonitoringAlerts(summary, supervisorCc);
  // Project monitoring — weekly rhythm. Each step is independent: one
  // failing (e.g. SMTP down) must not stop the others or the reminders above.
  await safely("snapshot mingguan", () => takeWeeklySnapshots());
  await safely("laporan mingguan", () => runWeeklyReport(summary));
  await runEquipmentReminders(summary, supervisorCc);
  // SDM (sumber: HC Hub Kendari): resign/PHK terjadwal, lalu ringkasan kontrak PKWT dan asesmen
  await safely("pemutusan terjadwal", () => applyDueTerminations());
  await safely("pengingat SDM", async () => {
    const r = await runHrReminders();
    for (const i of r.items) {
      summary.checked += 1;
      if (r.status === "SENT") summary.sent += 1;
      else if (r.status === "FAILED") summary.failed += 1;
      else summary.skipped += 1;
      summary.details.push({ certificateNumber: i.kind === "KONTRAK" ? "Kontrak" : "Asesmen", certificateName: `${i.name}: ${i.title}`, milestoneDays: Math.max(0, i.days), label: LEVEL_LABEL[i.level as keyof typeof LEVEL_LABEL] ?? i.level, status: r.status === "NONE" ? "SKIPPED" : r.status, errorMessage: r.error });
    }
  });

  return summary;
}

async function safely(label: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (err) {
    console.error(`Reminder job, ${label} gagal:`, err);
  }
}

/** Combines the global active-Supervisor CC list with a record's own legacy ccEmail (if any), so old free-text CC entries keep working alongside the new centralized list. */
export type SupervisorCc = (branchId: string | null | undefined) => string | undefined;

function combineCc(supervisorCc: string | undefined, legacyCcEmail: string | null | undefined): string | undefined {
  return [supervisorCc, legacyCcEmail].filter(Boolean).join(", ") || undefined;
}

async function runCertificateReminders(summary: ReminderRunSummary, supervisorCc: SupervisorCc): Promise<void> {
  if (!(await getClientFeaturesEnabled())) return; // fitur layanan klien sedang dimatikan
  const certificates = await prisma.certificate.findMany({
    where: { deletedAt: null },
    include: { category: true, client: true },
  });

  for (const cert of certificates) {
    const daysRemaining = getDaysRemaining(cert.expiryDate);
    const milestone = REMINDER_MILESTONES.find((m) => m === daysRemaining);
    if (milestone === undefined) continue;

    summary.checked += 1;

    const alreadySent = await prisma.emailLog.findUnique({
      where: { certificateId_milestoneDays: { certificateId: cert.id, milestoneDays: milestone } },
    });
    if (alreadySent) continue;

    // Send to whichever of Email PIC / company email is actually filled in
    // — both if both are present. Previously this depended on whether the
    // certificate came from the Application flow (assuming a manually
    // entered PIC email couldn't be trusted), but an Admin editing PIC
    // Email by hand is just as much a deliberate, verified entry as one
    // that arrived via a client's own portal submission — the field being
    // filled in is what matters, not how the certificate was created.
    const recipients = Array.from(new Set([cert.picEmail, cert.client.email].filter((e): e is string => !!e)));

    if (recipients.length === 0) {
      const reason = "Email PIC dan email perusahaan klien belum diisi.";
      await prisma.emailLog.create({
        data: {
          certificateId: cert.id,
          milestoneDays: milestone,
          recipient: "-",
          status: "SKIPPED",
          errorMessage: reason,
        },
      });
      summary.skipped += 1;
      summary.details.push({
        certificateNumber: cert.certificateNumber,
        certificateName: cert.certificateName,
        milestoneDays: milestone,
        status: "SKIPPED",
        errorMessage: reason,
      });
      continue;
    }

    const recipientList = recipients.join(", ");
    const result = await sendReminderEmail({
      to: recipientList,
      cc: combineCc(supervisorCc(cert.branchId), cert.ccEmail),
      data: {
        certificateName: cert.certificateName,
        certificateNumber: cert.certificateNumber,
        categoryName: cert.category.name,
        clientName: cert.client.name,
        pic: cert.pic,
        expiryDate: cert.expiryDate,
        daysRemaining,
      },
    });

    await prisma.emailLog.create({
      data: {
        certificateId: cert.id,
        milestoneDays: milestone,
        recipient: recipientList,
        cc: combineCc(supervisorCc(cert.branchId), cert.ccEmail),
        status: result.status,
        errorMessage: "errorMessage" in result ? result.errorMessage : null,
      },
    });

    if (result.status === "SENT") summary.sent += 1;
    else if (result.status === "FAILED") summary.failed += 1;
    else summary.skipped += 1;

    summary.details.push({
      certificateNumber: cert.certificateNumber,
      certificateName: cert.certificateName,
      milestoneDays: milestone,
      status: result.status,
      errorMessage: "errorMessage" in result ? result.errorMessage : undefined,
    });
  }
}

async function runPersonnelReminders(summary: ReminderRunSummary, supervisorCc: SupervisorCc): Promise<void> {
  const certifications = await prisma.personnelCertification.findMany({
    where: RUNNING_CERT_WHERE,
    include: { category: true, employee: { include: { department: true } } },
  });

  for (const cert of certifications) {
    if (!cert.expiryDate) continue;
    const daysRemaining = getDaysRemaining(cert.expiryDate);
    const milestone = REMINDER_MILESTONES.find((m) => m === daysRemaining);
    if (milestone === undefined) continue;

    summary.checked += 1;

    // Inactive staff still get logged as SKIPPED (not silently ignored) —
    // otherwise the Dashboard's pending count (which has no way to know
    // about this exclusion) would count this as forever-pending, since
    // clicking "Kirim Reminder Sekarang" would never actually resolve it.
    if (!cert.employee.isActive) {
      await prisma.emailLog.create({
        data: {
          personnelCertificationId: cert.id,
          milestoneDays: milestone,
          recipient: "-",
          status: "SKIPPED",
          errorMessage: "Personil sudah tidak aktif.",
        },
      });
      summary.skipped += 1;
      summary.details.push({
        certificateNumber: cert.certificationNumber || "-",
        certificateName: `${cert.certificationName} (${cert.employee.name})`,
        milestoneDays: milestone,
        status: "SKIPPED",
        errorMessage: "Personil sudah tidak aktif.",
      });
      continue;
    }

    const alreadySent = await prisma.emailLog.findUnique({
      where: {
        personnelCertificationId_milestoneDays: { personnelCertificationId: cert.id, milestoneDays: milestone },
      },
    });
    if (alreadySent) continue;

    if (!cert.employee.email) {
      await prisma.emailLog.create({
        data: {
          personnelCertificationId: cert.id,
          milestoneDays: milestone,
          recipient: "-",
          status: "SKIPPED",
          errorMessage: "Email personil belum diisi.",
        },
      });
      summary.skipped += 1;
      summary.details.push({
        certificateNumber: cert.certificationNumber || "-",
        certificateName: `${cert.certificationName} (${cert.employee.name})`,
        milestoneDays: milestone,
        status: "SKIPPED",
        errorMessage: "Email personil belum diisi.",
      });
      continue;
    }

    const result = await sendPersonnelReminderEmail({
      to: cert.employee.email,
      cc: combineCc(supervisorCc(cert.employee.branchId), cert.ccEmail),
      data: {
        employeeName: cert.employee.name,
        position: cert.employee.position,
        departmentName: cert.employee.department?.name || null,
        certificationName: cert.certificationName,
        certificationNumber: cert.certificationNumber,
        categoryName: cert.category.name,
        expiryDate: cert.expiryDate,
        daysRemaining,
      },
    });

    await prisma.emailLog.create({
      data: {
        personnelCertificationId: cert.id,
        milestoneDays: milestone,
        recipient: cert.employee.email,
        cc: combineCc(supervisorCc(cert.employee.branchId), cert.ccEmail),
        status: result.status,
        errorMessage: "errorMessage" in result ? result.errorMessage : null,
      },
    });

    if (result.status === "SENT") summary.sent += 1;
    else if (result.status === "FAILED") summary.failed += 1;
    else summary.skipped += 1;

    summary.details.push({
      certificateNumber: cert.certificationNumber || "-",
      certificateName: `${cert.certificationName} (${cert.employee.name})`,
      milestoneDays: milestone,
      status: result.status,
      errorMessage: "errorMessage" in result ? result.errorMessage : undefined,
    });
  }
}

async function runProjectReminders(summary: ReminderRunSummary, supervisorCc: SupervisorCc): Promise<void> {
  const projects = await prisma.project.findMany({
    where: { deletedAt: null, status: "ONGOING" }, // only chase reminders for projects still in progress
    include: { category: true },
  });

  for (const project of projects) {
    const daysRemaining = getDaysRemaining(project.targetEndDate);
    const milestone = REMINDER_MILESTONES.find((m) => m === daysRemaining);
    if (milestone === undefined) continue;

    summary.checked += 1;

    const alreadySent = await prisma.emailLog.findUnique({
      where: { projectId_milestoneDays: { projectId: project.id, milestoneDays: milestone } },
    });
    if (alreadySent) continue;

    if (!project.picEmail) {
      await prisma.emailLog.create({
        data: {
          projectId: project.id,
          milestoneDays: milestone,
          recipient: "-",
          status: "SKIPPED",
          errorMessage: "Email PIC belum diisi untuk project ini.",
        },
      });
      summary.skipped += 1;
      summary.details.push({
        certificateNumber: project.projectNumber,
        certificateName: project.projectName,
        milestoneDays: milestone,
        status: "SKIPPED",
        errorMessage: "Email PIC belum diisi.",
      });
      continue;
    }

    const result = await sendProjectReminderEmail({
      to: project.picEmail,
      cc: combineCc(supervisorCc(project.branchId), project.ccEmail),
      data: {
        projectNumber: project.projectNumber,
        projectName: project.projectName,
        categoryName: project.category.name,
        clientName: project.clientName,
        pic: project.pic,
        targetEndDate: project.targetEndDate,
        daysRemaining,
      },
    });

    await prisma.emailLog.create({
      data: {
        projectId: project.id,
        milestoneDays: milestone,
        recipient: project.picEmail,
        cc: combineCc(supervisorCc(project.branchId), project.ccEmail),
        status: result.status,
        errorMessage: "errorMessage" in result ? result.errorMessage : null,
      },
    });

    if (result.status === "SENT") summary.sent += 1;
    else if (result.status === "FAILED") summary.failed += 1;
    else summary.skipped += 1;

    summary.details.push({
      certificateNumber: project.projectNumber,
      certificateName: project.projectName,
      milestoneDays: milestone,
      status: result.status,
      errorMessage: "errorMessage" in result ? result.errorMessage : undefined,
    });
  }
}

async function runEquipmentReminders(summary: ReminderRunSummary, supervisorCc: SupervisorCc): Promise<void> {
  const equipmentList = await prisma.equipment.findMany({
    where: { deletedAt: null },
    include: { category: true, pic: true },
  });

  for (const equipment of equipmentList) {
    // pengajuan kalibrasi sudah "Diproses" untuk masa berlaku ini: pengingat berhenti (sumber: Inventra, Pengingat Untuk Masa Berlaku)
    if (equipment.reminderProcessedFor && equipment.reminderProcessedFor.getTime() === equipment.nextCalibrationDate.getTime()) continue;
    const daysRemaining = getDaysRemaining(equipment.nextCalibrationDate);
    const milestone = REMINDER_MILESTONES.find((m) => m === daysRemaining);
    if (milestone === undefined) continue;

    summary.checked += 1;

    if (!equipment.pic.isActive) {
      await prisma.emailLog.create({
        data: {
          equipmentId: equipment.id,
          milestoneDays: milestone,
          recipient: "-",
          status: "SKIPPED",
          errorMessage: "PIC alat sudah tidak aktif.",
        },
      });
      summary.skipped += 1;
      summary.details.push({
        certificateNumber: equipment.assetNumber || "-",
        certificateName: `${equipment.name} (${equipment.pic.name})`,
        milestoneDays: milestone,
        status: "SKIPPED",
        errorMessage: "PIC alat sudah tidak aktif.",
      });
      continue;
    }

    const alreadySent = await prisma.emailLog.findUnique({
      where: { equipmentId_milestoneDays: { equipmentId: equipment.id, milestoneDays: milestone } },
    });
    if (alreadySent) continue;

    if (!equipment.pic.email) {
      await prisma.emailLog.create({
        data: {
          equipmentId: equipment.id,
          milestoneDays: milestone,
          recipient: "-",
          status: "SKIPPED",
          errorMessage: "Email PIC belum diisi.",
        },
      });
      summary.skipped += 1;
      summary.details.push({
        certificateNumber: equipment.assetNumber || "-",
        certificateName: `${equipment.name} (${equipment.pic.name})`,
        milestoneDays: milestone,
        status: "SKIPPED",
        errorMessage: "Email PIC belum diisi.",
      });
      continue;
    }

    const result = await sendEquipmentReminderEmail({
      to: equipment.pic.email,
      cc: combineCc(supervisorCc(equipment.branchId), equipment.ccEmail),
      data: {
        name: equipment.name,
        assetNumber: equipment.assetNumber,
        categoryName: equipment.category.name,
        brand: equipment.brand,
        model: equipment.model,
        picName: equipment.pic.name,
        nextCalibrationDate: equipment.nextCalibrationDate,
        daysRemaining,
      },
    });

    await prisma.emailLog.create({
      data: {
        equipmentId: equipment.id,
        milestoneDays: milestone,
        recipient: equipment.pic.email,
        cc: combineCc(supervisorCc(equipment.branchId), equipment.ccEmail),
        status: result.status,
        errorMessage: "errorMessage" in result ? result.errorMessage : null,
      },
    });

    if (result.status === "SENT") summary.sent += 1;
    else if (result.status === "FAILED") summary.failed += 1;
    else summary.skipped += 1;

    summary.details.push({
      certificateNumber: equipment.assetNumber || "-",
      certificateName: `${equipment.name} (${equipment.pic.name})`,
      milestoneDays: milestone,
      status: result.status,
      errorMessage: "errorMessage" in result ? result.errorMessage : undefined,
    });
  }
}
