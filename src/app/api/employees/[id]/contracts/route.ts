import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { employeeContractSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";
import { nextContractNumber } from "@/lib/hr";
import { bad, contractData, firstError } from "@/lib/hr-api";
import { hasContract } from "@/lib/hr-shared";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const employee = await prisma.employee.findUnique({ where: { id } });
  if (!employee) return bad("Pegawai tidak ditemukan.", 404);
  // sumber: HC Hub — PKWT hanya untuk PTT Reguler dan PTT Proyek
  if (!hasContract(employee.employeeType)) return bad(`Kontrak PKWT hanya untuk PTT Reguler dan PTT Proyek. Jenis pegawai ini: ${employee.employeeType}.`);
  const parsed = employeeContractSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return bad(firstError(parsed.error));
  const r = await contractData(id, parsed.data);
  if ("error" in r) return r.error;
  const contractNumber = r.number || (await nextContractNumber(new Date(parsed.data.issueDate), id));
  const contract = await prisma.employeeContract.create({ data: { ...r.data, employeeId: id, contractNumber, createdBy: auth.session.name } });
  // PTT Proyek: project pada kontrak menjadi project penempatan pegawai bila belum diisi
  if (contract.projectId && !employee.projectId && employee.employeeType === "PTT Proyek") {
    await prisma.employee.update({ where: { id }, data: { projectId: contract.projectId } });
  }
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "CREATE", entityType: "Employee", entityId: id, description: `Menambahkan kontrak ${contract.contractNumber} untuk "${employee.name}".` });
  return NextResponse.json({ contract }, { status: 201 });
}
