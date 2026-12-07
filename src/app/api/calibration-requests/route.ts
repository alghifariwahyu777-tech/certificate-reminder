import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { canWriteAnything } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { CAL_OPEN } from "@/lib/calibration-shared";
import { notifyCalibrationManagers, syncCalibrationNotification } from "@/lib/calibration";

const schema = z.object({
  equipmentId: z.string().min(1, "Pilih alat"),
  reason: z.string().trim().min(5, "Jelaskan alasan atau kebutuhan kalibrasi").max(2000),
  requestedDate: z.string().optional().nullable(),
});

/**
 * Ajukan kalibrasi (sumber: Inventra pumaCalibrationRequestCreate). Siapa pun yang dapat mengubah data boleh
 * mengajukan; satu alat hanya boleh punya satu pengajuan yang belum selesai.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;
  if (!canWriteAnything(auth.session.role)) return NextResponse.json({ message: "Akun Anda hanya dapat melihat data." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const eq = await prisma.equipment.findFirst({ where: { id: parsed.data.equipmentId, deletedAt: null } });
  if (!eq) return NextResponse.json({ message: "Alat tidak ditemukan." }, { status: 404 });
  const open = await prisma.calibrationRequest.findFirst({ where: { equipmentId: eq.id, status: { in: CAL_OPEN } } });
  if (open) return NextResponse.json({ message: "Alat ini sudah memiliki pengajuan kalibrasi yang belum selesai." }, { status: 409 });
  const user = await prisma.user.findUnique({ where: { id: auth.session.userId }, select: { email: true } });
  const now = new Date().toISOString();
  const req = await prisma.calibrationRequest.create({
    data: {
      equipmentId: eq.id,
      expiryAtRequest: eq.nextCalibrationDate,
      reason: parsed.data.reason,
      requestedDate: parsed.data.requestedDate ? new Date(parsed.data.requestedDate) : null,
      requestedById: auth.session.userId,
      requestedBy: auth.session.name,
      requesterEmail: user?.email ?? null,
      log: JSON.stringify([{ at: now, status: "DIAJUKAN", note: parsed.data.reason, by: auth.session.name }]),
    },
  });
  await notifyCalibrationManagers(req.id);
  await syncCalibrationNotification(eq.id, { open: true, renotify: true, message: `${auth.session.name} mengajukan kalibrasi alat "${eq.name}${eq.assetNumber ? ` (${eq.assetNumber})` : ""}".` });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "CREATE", entityType: "Equipment", entityId: eq.id, description: `Mengajukan kalibrasi untuk "${eq.name}".` });
  return NextResponse.json({ request: req }, { status: 201 });
}
