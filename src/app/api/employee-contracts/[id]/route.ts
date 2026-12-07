import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { employeeContractSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";
import { bad, contractData, firstError } from "@/lib/hr-api";

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const old = await prisma.employeeContract.findUnique({ where: { id }, include: { employee: true } });
  if (!old) return bad("Kontrak tidak ditemukan.", 404);
  const parsed = employeeContractSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return bad(firstError(parsed.error));
  const r = await contractData(old.employeeId, parsed.data, id);
  if ("error" in r) return r.error;
  const contract = await prisma.employeeContract.update({ where: { id }, data: { ...r.data, contractNumber: r.number || old.contractNumber } });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "Employee", entityId: old.employeeId, description: `Mengubah kontrak ${contract.contractNumber} milik "${old.employee.name}".` });
  return NextResponse.json({ contract });
}

export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const old = await prisma.employeeContract.findUnique({ where: { id }, include: { employee: true, _count: { select: { amendments: true } } } });
  if (!old) return bad("Kontrak tidak ditemukan.", 404);
  if (old._count.amendments) return bad(`Kontrak ini punya ${old._count.amendments} amandemen. Hapus amandemennya dulu.`, 409);
  await prisma.employeeContract.delete({ where: { id } });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "DELETE", entityType: "Employee", entityId: old.employeeId, description: `Menghapus kontrak ${old.contractNumber} milik "${old.employee.name}".` });
  return NextResponse.json({ success: true });
}
