import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { CAL_LABEL, CAL_NEXT, CAL_STATUS, type CalLogEntry, type CalStatus } from "@/lib/calibration-shared";
import { notifyRequester, syncCalibrationNotification } from "@/lib/calibration";

const schema = z.object({
  status: z.enum(CAL_STATUS),
  note: z.string().trim().min(1, "Catatan tindak lanjut wajib diisi").max(2000),
  // diisi saat Selesai: masa berlaku baru alat (sumber: Inventra pumaAssetCalibrationUpdate)
  lastCalibrationDate: z.string().optional().nullable(),
  nextCalibrationDate: z.string().optional().nullable(),
  calibrationNumber: z.string().max(100).optional().nullable(),
  calibratedBy: z.string().max(200).optional().nullable(),
  fileUrl: z.string().optional().nullable(),
  driveFileId: z.string().optional().nullable(),
  fileMimeType: z.string().optional().nullable(),
});

/** Tindak lanjut pengelola alat, berurutan (sumber: Inventra pumaCalibrationRequestUpdate). */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("equipment");
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const req = await prisma.calibrationRequest.findUnique({ where: { id }, include: { equipment: true } });
  if (!req) return NextResponse.json({ message: "Pengajuan tidak ditemukan." }, { status: 404 });
  const cur = req.status as CalStatus;
  const d = parsed.data;
  if (cur === "SELESAI" || cur === "DITOLAK") return NextResponse.json({ message: "Pengajuan ini sudah ditutup." }, { status: 409 });
  if (!CAL_NEXT[cur].includes(d.status)) return NextResponse.json({ message: `Dari "${CAL_LABEL[cur]}" hanya bisa ke: ${CAL_NEXT[cur].map((s) => CAL_LABEL[s]).join(", ")}.` }, { status: 400 });
  if (d.status === "SELESAI" && !d.nextCalibrationDate) return NextResponse.json({ message: "Isi tanggal kalibrasi berikutnya (masa berlaku baru) untuk menyelesaikan." }, { status: 400 });

  const log: CalLogEntry[] = req.log ? JSON.parse(req.log) : [];
  log.push({ at: new Date().toISOString(), status: d.status, note: d.note, by: auth.session.name });
  const tx = [prisma.calibrationRequest.update({ where: { id }, data: { status: d.status, log: JSON.stringify(log.slice(-50)), handledBy: auth.session.name } })];
  // "Diproses": pengingat untuk masa berlaku ini sudah ditangani — email pengingat berhenti
  if (d.status === "DIPROSES") {
    tx.push(prisma.equipment.update({ where: { id: req.equipmentId }, data: { reminderProcessedAt: new Date(), reminderProcessedFor: req.equipment.nextCalibrationDate, reminderProcessedBy: auth.session.name } }) as never);
  }
  if (d.status === "SELESAI") {
    tx.push(
      prisma.equipment.update({
        where: { id: req.equipmentId },
        data: {
          lastCalibrationDate: d.lastCalibrationDate ? new Date(d.lastCalibrationDate) : new Date(),
          nextCalibrationDate: new Date(d.nextCalibrationDate!),
          ...(d.calibrationNumber ? { calibrationNumber: d.calibrationNumber } : {}),
          ...(d.calibratedBy ? { calibratedBy: d.calibratedBy } : {}),
          ...(d.fileUrl ? { fileUrl: d.fileUrl, driveFileId: d.driveFileId || null, fileMimeType: d.fileMimeType || null } : {}),
          reminderProcessedAt: null,
          reminderProcessedFor: null,
          reminderProcessedBy: null,
        },
      }) as never
    );
  }
  await prisma.$transaction(tx);
  await notifyRequester(id);
  await syncCalibrationNotification(req.equipmentId, d.status === "SELESAI" || d.status === "DITOLAK" ? { open: false } : { open: true, message: `Pengajuan kalibrasi "${req.equipment.name}": ${CAL_LABEL[d.status]}.` });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "Equipment", entityId: req.equipmentId, description: `Pengajuan kalibrasi "${req.equipment.name}": ${CAL_LABEL[d.status]}. ${d.note}` });
  return NextResponse.json({ success: true });
}
