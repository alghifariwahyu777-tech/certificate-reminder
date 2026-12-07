import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, requireArea } from "@/lib/auth";
import { personnelCertificationSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";
import { certData, duplicateResponse } from "@/lib/brevet";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  const certifications = await prisma.personnelCertification.findMany({
    where: { deletedAt: null },
    include: { employee: { include: { department: true } }, category: true },
    orderBy: { expiryDate: "asc" },
  });

  return NextResponse.json({ certifications });
}

export async function POST(request: NextRequest) {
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
  const dup = await duplicateResponse(data);
  if (dup) return dup;
  const certification = await prisma.personnelCertification.create({
    data: { ...data, fileUrl: parsed.data.fileUrl || null, driveFileId: parsed.data.driveFileId || null, fileMimeType: parsed.data.fileMimeType || null },
    include: { employee: { select: { id: true, name: true, email: true, employeeId: true } }, category: true },
  });

  await logAudit({
    userId: auth.session.userId,
    userName: auth.session.name,
    action: "CREATE",
    entityType: "PersonnelCertification",
    entityId: certification.id,
    description: `Menambahkan sertifikasi "${certification.certificationName}" untuk ${certification.employee.name}.`,
  });

  return NextResponse.json({ certification }, { status: 201 });
}
