import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { bad } from "@/lib/hr-api";

export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const old = await prisma.employeeAssessment.findUnique({ where: { id }, include: { employee: true } });
  if (!old) return bad("Asesmen tidak ditemukan.", 404);
  await prisma.employeeAssessment.delete({ where: { id } });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "DELETE", entityType: "Employee", entityId: old.employeeId, description: `Menghapus asesmen psikologi "${old.employee.name}".` });
  return NextResponse.json({ success: true });
}
