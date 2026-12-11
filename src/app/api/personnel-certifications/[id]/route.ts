import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, requireArea } from "@/lib/auth";
import { personnelCertificationSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";
import { certData, duplicateResponse } from "@/lib/brevet";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const session = await getSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  const certification = await prisma.personnelCertification.findFirst({
    where: { id: params.id, deletedAt: null },
    include: { employee: { include: { department: true } }, category: true },
  });
  if (!certification) return NextResponse.json({ message: "Data tidak ditemukan." }, { status: 404 });

  return NextResponse.json({ certification });
}

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;

  const body = await request.json().catch(() => null);
  const parsed = personnelCertificationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { message: parsed.error.errors[0]?.message || "Data tidak valid." },
      { status: 400 }
    );
  }

  const data = certData(parsed.data);
  const dup = await duplicateResponse(data, params.id);
  if (dup) return dup;
  const certification = await prisma.personnelCertification.update({
    where: { id: params.id },
    data: {
      ...data,
      ...(parsed.data.fileUrl
        ? {
            fileUrl: parsed.data.fileUrl,
            driveFileId: parsed.data.driveFileId || null,
            fileMimeType: parsed.data.fileMimeType || null,
          }
        : {}),
    },
    include: { employee: { select: { id: true, name: true, email: true, employeeId: true } }, category: true },
  });

  await logAudit({
    userId: auth.session.userId,
    userName: auth.session.name,
    action: "UPDATE",
    entityType: "PersonnelCertification",
    entityId: certification.id,
    description: `Mengubah sertifikasi "${certification.certificationName}" milik ${certification.employee.name}.`,
  });

  return NextResponse.json({ certification });
}

export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;

  const certification = await prisma.personnelCertification.findFirst({
    where: { id: params.id, deletedAt: null },
    include: { employee: true },
  });
  if (!certification) return NextResponse.json({ message: "Data tidak ditemukan." }, { status: 404 });

  // Menghapus hasil perpanjangan mengembalikan data lama ke status berjalan (sumber: SIMOB bukaKembaliPerpanjangan)
  await prisma.$transaction([
    prisma.personnelCertification.update({ where: { id: params.id }, data: { deletedAt: new Date(), renewedFromId: null } }),
    ...(certification.renewedFromId ? [prisma.personnelCertification.update({ where: { id: certification.renewedFromId }, data: { renewalStatus: null } })] : []),
  ]);

  await logAudit({
    userId: auth.session.userId,
    userName: auth.session.name,
    action: "DELETE",
    entityType: "PersonnelCertification",
    entityId: params.id,
    description: `Menghapus (ke Sampah) sertifikasi "${certification.certificationName}" milik ${certification.employee.name}.`,
  });

  return NextResponse.json({ success: true });
}
