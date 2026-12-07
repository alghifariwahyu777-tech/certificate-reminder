import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { employeeTerminationSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";
import { applyTermination } from "@/lib/hr";
import { bad, firstError } from "@/lib/hr-api";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const employee = await prisma.employee.findUnique({ where: { id } });
  if (!employee) return bad("Pegawai tidak ditemukan.", 404);
  const open = await prisma.employeeTermination.findFirst({ where: { employeeId: id, status: "DIJADWALKAN" } });
  if (open) return bad("Pegawai ini sudah punya pemutusan yang dijadwalkan.", 409);
  const parsed = employeeTerminationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return bad(firstError(parsed.error));
  const d = parsed.data;
  const t = await prisma.employeeTermination.create({
    data: { employeeId: id, type: d.type, submittedDate: new Date(d.submittedDate), effectiveDate: new Date(d.effectiveDate), reason: d.reason || null, letterComplete: !!d.letterComplete || !!d.fileUrl, fileUrl: d.fileUrl || null, driveFileId: d.driveFileId || null, fileMimeType: d.fileMimeType || null, createdBy: auth.session.name },
  });
  const applied = await applyTermination(t.id);
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "CREATE", entityType: "Employee", entityId: id, description: `Mencatat ${d.type} untuk "${employee.name}"${applied ? " (langsung diterapkan, pegawai nonaktif)" : ", dijadwalkan"}.` });
  return NextResponse.json({ termination: t, applied }, { status: 201 });
}
