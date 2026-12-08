import { getClientFeaturesEnabled } from "@/lib/features";
import { prisma } from "@/lib/prisma";
import { RUNNING_CERT_WHERE } from "@/lib/brevet-shared";
import { getCertificateStatus, getDaysRemaining } from "@/lib/status";

/**
 * Ensures every certificate currently in "Expiring Soon" or "Expired" state
 * has a corresponding Notification row. Safe to call repeatedly — the
 * unique constraint on (certificateId, type) means a certificate already
 * flagged for a given type is never duplicated. A certificate that moves
 * from "Expiring Soon" to "Expired" naturally gets a *new* notification,
 * since that's a different `type`.
 */
/** Sinkronisasi cukup sekali per beberapa menit per server; notifikasi tidak berubah secepat itu. */
const SYNC_EVERY_MS = 5 * 60_000;
let lastSyncAt = 0;
let running: Promise<void> | null = null;

export async function syncNotifications(opts: { force?: boolean } = {}): Promise<void> {
  if (!opts.force && Date.now() - lastSyncAt < SYNC_EVERY_MS) return;
  if (running) return running;
  running = doSync()
    .then(() => {
      lastSyncAt = Date.now();
    })
    .finally(() => {
      running = null;
    });
  return running;
}

async function doSync(): Promise<void> {
  // sertifikat klien hanya dipantau bila fitur layanan klien aktif
  const clientFeatures = await getClientFeaturesEnabled();
  const candidates = !clientFeatures ? [] : await prisma.certificate.findMany({
    where: { deletedAt: null },
    select: { id: true, certificateName: true, certificateNumber: true, expiryDate: true },
  });

  const toCreate: { certificateId: string; type: string; message: string }[] = [];

  for (const cert of candidates) {
    const status = getCertificateStatus(cert.expiryDate);
    if (status !== "EXPIRING_SOON" && status !== "EXPIRED") continue;

    const days = getDaysRemaining(cert.expiryDate);
    const message =
      status === "EXPIRED"
        ? `Sertifikat "${cert.certificateName}" (${cert.certificateNumber}) telah kedaluwarsa ${Math.abs(days)} hari lalu.`
        : `Sertifikat "${cert.certificateName}" (${cert.certificateNumber}) akan berakhir dalam ${days} hari.`;

    toCreate.push({ certificateId: cert.id, type: status, message });
  }

  if (toCreate.length > 0) {
    await prisma.notification.createMany({ data: toCreate.map((n) => ({ certificateId: n.certificateId, type: n.type, message: n.message, audience: "INTERNAL" })), skipDuplicates: true }); // satu query; yang sudah ada dibiarkan (status NEW/READ/DONE tetap)
  }

  await Promise.all([syncPersonnelNotifications(), syncProjectNotifications(), syncEquipmentNotifications()]);
}

async function syncPersonnelNotifications(): Promise<void> {
  const candidates = await prisma.personnelCertification.findMany({
    where: RUNNING_CERT_WHERE,
    select: {
      id: true,
      certificationName: true,
      certificationNumber: true,
      expiryDate: true,
      employee: { select: { name: true } },
    },
  });

  const toCreate: { personnelCertificationId: string; type: string; message: string }[] = [];

  for (const cert of candidates) {
    if (!cert.expiryDate) continue;
    const status = getCertificateStatus(cert.expiryDate);
    if (status !== "EXPIRING_SOON" && status !== "EXPIRED") continue;

    const days = getDaysRemaining(cert.expiryDate);
    const label = cert.certificationNumber ? `${cert.certificationName} (${cert.certificationNumber})` : cert.certificationName;
    const message =
      status === "EXPIRED"
        ? `Sertifikasi "${label}" milik ${cert.employee.name} telah kedaluwarsa ${Math.abs(days)} hari lalu.`
        : `Sertifikasi "${label}" milik ${cert.employee.name} akan berakhir dalam ${days} hari.`;

    toCreate.push({ personnelCertificationId: cert.id, type: status, message });
  }

  if (toCreate.length === 0) return;

  await prisma.notification.createMany({ data: toCreate.map((n) => ({
          personnelCertificationId: n.personnelCertificationId,
          type: n.type,
          message: n.message,
          audience: "INTERNAL",
        })), skipDuplicates: true }); // satu query; yang sudah ada dibiarkan (status NEW/READ/DONE tetap)
}

async function syncProjectNotifications(): Promise<void> {
  const candidates = await prisma.project.findMany({
    where: { deletedAt: null, status: "ONGOING" }, // only projects still in progress
    select: { id: true, projectName: true, projectNumber: true, targetEndDate: true },
  });

  const toCreate: { projectId: string; type: string; message: string }[] = [];

  for (const project of candidates) {
    const status = getCertificateStatus(project.targetEndDate);
    if (status !== "EXPIRING_SOON" && status !== "EXPIRED") continue;

    const days = getDaysRemaining(project.targetEndDate);
    const message =
      status === "EXPIRED"
        ? `Project "${project.projectName}" (${project.projectNumber}) telah melewati target selesai ${Math.abs(days)} hari lalu.`
        : `Project "${project.projectName}" (${project.projectNumber}) akan mencapai target selesai dalam ${days} hari.`;

    toCreate.push({ projectId: project.id, type: status, message });
  }

  if (toCreate.length === 0) return;

  await prisma.notification.createMany({ data: toCreate.map((n) => ({ projectId: n.projectId, type: n.type, message: n.message, audience: "INTERNAL" })), skipDuplicates: true }); // satu query; yang sudah ada dibiarkan (status NEW/READ/DONE tetap)
}

async function syncEquipmentNotifications(): Promise<void> {
  const candidates = await prisma.equipment.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, assetNumber: true, nextCalibrationDate: true, pic: { select: { isActive: true } } },
  });

  const toCreate: { equipmentId: string; type: string; message: string }[] = [];

  for (const equipment of candidates) {
    if (!equipment.pic.isActive) continue; // consistent with the reminder-email skip rule

    const status = getCertificateStatus(equipment.nextCalibrationDate);
    if (status !== "EXPIRING_SOON" && status !== "EXPIRED") continue;

    const days = getDaysRemaining(equipment.nextCalibrationDate);
    const label = equipment.assetNumber ? `${equipment.name} (${equipment.assetNumber})` : equipment.name;
    const message =
      status === "EXPIRED"
        ? `Kalibrasi alat "${label}" telah jatuh tempo ${Math.abs(days)} hari lalu.`
        : `Kalibrasi alat "${label}" akan jatuh tempo dalam ${days} hari.`;

    toCreate.push({ equipmentId: equipment.id, type: status, message });
  }

  if (toCreate.length === 0) return;

  await prisma.notification.createMany({ data: toCreate.map((n) => ({ equipmentId: n.equipmentId, type: n.type, message: n.message, audience: "INTERNAL" })), skipDuplicates: true }); // satu query; yang sudah ada dibiarkan (status NEW/READ/DONE tetap)
}

// --- Application lifecycle notifications ---
// Unlike syncNotifications() above (a periodic idempotent sync), these fire
// once at a specific user action (submit, review, approve, issue), so a
// plain create() is correct — two real actions should produce two real
// notifications, there's nothing to deduplicate.

export async function notifyApplicationSubmitted(params: {
  applicationId: string;
  applicationNumber: string;
  clientName: string;
  serviceName: string;
  isResubmission: boolean;
}) {
  const message = params.isResubmission
    ? `${params.clientName} mengajukan ulang permohonan ${params.applicationNumber} (${params.serviceName}) setelah revisi.`
    : `Permohonan baru ${params.applicationNumber} (${params.serviceName}) dari ${params.clientName}.`;

  await prisma.notification.create({
    data: {
      applicationId: params.applicationId,
      audience: "INTERNAL",
      type: "APP_SUBMITTED",
      message,
    },
  });
}

export async function notifyDocumentRevisionRequested(params: {
  applicationId: string;
  applicationNumber: string;
  documentTypeName: string;
}) {
  await prisma.notification.create({
    data: {
      applicationId: params.applicationId,
      audience: "CLIENT",
      type: "APP_REVISION_REQUIRED",
      message: `Dokumen "${params.documentTypeName}" pada permohonan ${params.applicationNumber} perlu direvisi. Silakan unggah ulang.`,
    },
  });
}

export async function notifyApplicationApproved(params: { applicationId: string; applicationNumber: string }) {
  await prisma.notification.create({
    data: {
      applicationId: params.applicationId,
      audience: "CLIENT",
      type: "APP_APPROVED",
      message: `Permohonan ${params.applicationNumber} telah disetujui dan akan diproses lebih lanjut.`,
    },
  });
}

export async function notifyCertificateIssued(params: {
  applicationId: string;
  applicationNumber: string;
  certificateNumber: string;
}) {
  await prisma.notification.create({
    data: {
      applicationId: params.applicationId,
      audience: "CLIENT",
      type: "APP_CERTIFICATE_ISSUED",
      message: `Sertifikat ${params.certificateNumber} untuk permohonan ${params.applicationNumber} telah diterbitkan.`,
    },
  });
}
