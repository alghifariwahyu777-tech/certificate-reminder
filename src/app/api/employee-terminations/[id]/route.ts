import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { employeeTerminationSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";
import { applyTermination } from "@/lib/hr";
import { bad, firstError } from "@/lib/hr-api";

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const old = await prisma.employeeTermination.findUnique({ where: { id }, include: { employee: true } });
  if (!old) return bad("Data pemutusan tidak ditemukan.", 404);
  const parsed = employeeTerminationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return bad(firstError(parsed.error));
  const d = parsed.data;
  await prisma.employeeTermination.update({
    where: { id },
    data: { type: d.type, submittedDate: new Date(d.submittedDate), effectiveDate: new Date(d.effectiveDate), reason: d.reason || null, letterComplete: !!d.letterComplete || !!d.fileUrl, fileUrl: d.fileUrl || null, driveFileId: d.driveFileId || null, fileMimeType: d.fileMimeType || null },
  });
  const applied = old.status !== "SELESAI" && (await applyTermination(id));
  if (old.status === "SELESAI") await prisma.employee.update({ where: { id: old.employeeId }, data: { exitDate: new Date(d.effectiveDate) } });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "Employee", entityId: old.employeeId, description: `Mengubah data ${d.type} "${old.employee.name}".` });
  return NextResponse.json({ success: true, applied });
}

/** Membatalkan pemutusan: bila sudah diterapkan, pegawai diaktifkan kembali. */
export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const old = await prisma.employeeTermination.findUnique({ where: { id }, include: { employee: true } });
  if (!old) return bad("Data pemutusan tidak ditemukan.", 404);
  await prisma.$transaction([
    prisma.employeeTermination.delete({ where: { id } }),
    ...(old.status === "SELESAI" ? [prisma.employee.update({ where: { id: old.employeeId }, data: { isActive: true, exitDate: null } })] : []),
  ]);
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "DELETE", entityType: "Employee", entityId: old.employeeId, description: `Membatalkan ${old.type} "${old.employee.name}"${old.status === "SELESAI" ? ", pegawai diaktifkan kembali" : ""}.` });
  return NextResponse.json({ success: true });
}
