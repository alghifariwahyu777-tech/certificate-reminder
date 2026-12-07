import { prisma } from "@/lib/prisma";
import { appUrl, brandedEmail, button, esc, sendHtmlMail } from "@/lib/mail-layout";
import { rolesFor } from "@/lib/permissions";
import { CAL_LABEL, type CalLogEntry, type CalStatus } from "@/lib/calibration-shared";
import { formatDate } from "@/lib/utils";

/** Kabari pengelola alat (peran dengan hak Kalibrasi) bahwa ada pengajuan baru. */
export async function notifyCalibrationManagers(requestId: string) {
  const r = await prisma.calibrationRequest.findUnique({ where: { id: requestId }, include: { equipment: { include: { category: true } } } });
  if (!r) return;
  const users = await prisma.user.findMany({ where: { isActive: true, role: { in: [...rolesFor("equipment")] } }, select: { email: true } });
  if (!users.length) return;
  const body = `<p>Ada pengajuan kalibrasi baru.</p>
<table cellpadding="0" cellspacing="0" style="font-size:13px;border-collapse:collapse">
<tr><td style="padding:3px 12px 3px 0;color:#64748B">Alat</td><td><b>${esc(r.equipment.name)}</b>${r.equipment.assetNumber ? ` (${esc(r.equipment.assetNumber)})` : ""}</td></tr>
<tr><td style="padding:3px 12px 3px 0;color:#64748B">Unit pemilik</td><td>${esc(r.equipment.ownerUnit || "-")}</td></tr>
<tr><td style="padding:3px 12px 3px 0;color:#64748B">Masa berlaku</td><td>${esc(formatDate(r.equipment.nextCalibrationDate))}</td></tr>
<tr><td style="padding:3px 12px 3px 0;color:#64748B">Diajukan oleh</td><td>${esc(r.requestedBy)}</td></tr>
<tr><td style="padding:3px 12px 3px 0;color:#64748B">Alasan</td><td>${esc(r.reason)}</td></tr></table>
<p style="margin-top:16px">${button(appUrl("/equipment?tab=pengajuan"), "Tindak lanjuti pengajuan")}</p>`;
  await sendHtmlMail({ to: users.map((u) => u.email).join(", "), subject: `[Reminder System] Pengajuan kalibrasi: ${r.equipment.name}`, html: brandedEmail({ kicker: "Pengajuan Kalibrasi Alat", body }) });
}

/** Kabari pengaju setiap kali status berubah (sumber: Inventra pumaSendTrackedNotice). */
export async function notifyRequester(requestId: string) {
  const r = await prisma.calibrationRequest.findUnique({ where: { id: requestId }, include: { equipment: true } });
  if (!r?.requesterEmail) return;
  const log: CalLogEntry[] = r.log ? JSON.parse(r.log) : [];
  const last = log[log.length - 1];
  const body = `<p>Pengajuan kalibrasi Anda untuk <b>${esc(r.equipment.name)}</b> diperbarui menjadi <b>${esc(CAL_LABEL[r.status as CalStatus])}</b>.</p>
${last?.note ? `<p style="color:#475569">Catatan: ${esc(last.note)}</p>` : ""}
<p style="margin-top:16px">${button(appUrl("/equipment?tab=pengajuan"), "Lihat pengajuan")}</p>`;
  await sendHtmlMail({ to: r.requesterEmail, subject: `[Reminder System] Kalibrasi ${r.equipment.name}: ${CAL_LABEL[r.status as CalStatus]}`, html: brandedEmail({ kicker: "Pengajuan Kalibrasi Alat", body }) });
}

/**
 * Notifikasi di aplikasi untuk pengajuan kalibrasi (satu per alat): dibuat/diperbarui saat ada pengajuan,
 * ditandai selesai saat pengajuan selesai atau ditolak.
 */
export async function syncCalibrationNotification(equipmentId: string, opts: { open: boolean; message?: string; renotify?: boolean }) {
  if (opts.open) {
    await prisma.notification.upsert({
      where: { equipmentId_type: { equipmentId, type: "CAL_REQUEST" } },
      update: { message: opts.message!, ...(opts.renotify ? { status: "NEW" } : {}) },
      create: { equipmentId, type: "CAL_REQUEST", message: opts.message!, audience: "INTERNAL" },
    });
  } else {
    await prisma.notification.updateMany({ where: { equipmentId, type: "CAL_REQUEST" }, data: { status: "DONE" } });
  }
}
