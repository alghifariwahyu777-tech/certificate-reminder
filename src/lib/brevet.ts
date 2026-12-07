import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { brevetKey } from "@/lib/brevet-shared";
import type { PersonnelCertificationInput } from "@/lib/validations";

/** Data Prisma dari formulir sertifikasi. */
export function certData(d: PersonnelCertificationInput) {
  const t = (v?: string | null) => (v && v.trim() ? v.trim() : null);
  return {
    employeeId: d.employeeId,
    categoryId: d.categoryId,
    certificationName: d.certificationName.trim(),
    certificationNumber: t(d.certificationNumber),
    issuingBody: t(d.issuingBody),
    issueDate: d.issueDate ? new Date(d.issueDate) : null,
    validFrom: d.validFrom ? new Date(d.validFrom) : null,
    expiryDate: d.isLifetime || !d.expiryDate ? null : new Date(d.expiryDate),
    isLifetime: !!d.isLifetime,
    passStatus: d.passStatus || "LULUS",
    trainingType: t(d.trainingType),
    cost: d.cost ? Number(d.cost.replace(/\./g, "")) : null,
    invoiceNumber: t(d.invoiceNumber),
    projectId: d.projectId || null,
    portfolio: t(d.portfolio),
    ccEmail: d.ccEmail || null,
    notes: t(d.notes),
  };
}

/** Tolak data identik (sumber: SIMOB, cekDuplikatBrevet — kunci identik). */
export async function duplicateResponse(data: ReturnType<typeof certData>, selfId?: string): Promise<NextResponse | null> {
  const key = brevetKey(data);
  const same = await prisma.personnelCertification.findMany({
    where: { deletedAt: null, employeeId: data.employeeId, certificationName: { equals: data.certificationName, mode: "insensitive" }, NOT: selfId ? { id: selfId } : undefined },
  });
  const dup = same.find((c) => brevetKey({ ...c, cost: c.cost === null ? null : Number(c.cost) }) === key);
  if (!dup) return null;
  return NextResponse.json({ message: `Data identik sudah ada (${dup.certificationName}${dup.certificationNumber ? `, ${dup.certificationNumber}` : ""}). Periksa daftar sertifikasi pegawai ini.`, duplicateId: dup.id }, { status: 409 });
}
