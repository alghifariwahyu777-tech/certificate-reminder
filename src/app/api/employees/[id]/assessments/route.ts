import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { employeeAssessmentSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";
import { ASSESSMENT_VALID_YEARS } from "@/lib/hr-shared";
import { bad, firstError } from "@/lib/hr-api";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const employee = await prisma.employee.findUnique({ where: { id } });
  if (!employee) return bad("Pegawai tidak ditemukan.", 404);
  const parsed = employeeAssessmentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return bad(firstError(parsed.error));
  const d = parsed.data;
  const at = new Date(d.assessmentDate);
  // sumber: HC Hub — asesmen berlaku 2 tahun
  const exp = d.expiryDate ? new Date(d.expiryDate) : new Date(Date.UTC(at.getUTCFullYear() + ASSESSMENT_VALID_YEARS, at.getUTCMonth(), at.getUTCDate()));
  if (exp < at) return bad("Tanggal berlaku tidak boleh sebelum tanggal asesmen.");
  const a = await prisma.employeeAssessment.create({
    data: { employeeId: id, assessmentDate: at, expiryDate: exp, result: d.result || null, institution: d.institution || null, notes: d.notes || null, fileUrl: d.fileUrl || null, driveFileId: d.driveFileId || null, fileMimeType: d.fileMimeType || null, createdBy: auth.session.name },
  });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "CREATE", entityType: "Employee", entityId: id, description: `Mencatat asesmen psikologi "${employee.name}".` });
  return NextResponse.json({ assessment: a }, { status: 201 });
}
