import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withoutBranchScope } from "@/lib/branch-scope";
import type { EmployeeContractInput } from "@/lib/validations";

export const bad = (message: string, status = 400) => NextResponse.json({ message }, { status });
export const firstError = (e: { errors: { message: string }[] }) => e.errors[0]?.message || "Data tidak valid.";

/** Data kontrak siap simpan + validasi lintas data (induk amandemen milik pegawai yang sama, nomor unik). */
export async function contractData(employeeId: string, d: EmployeeContractInput, selfId?: string) {
  if (d.parentId) {
    const parent = await prisma.employeeContract.findUnique({ where: { id: d.parentId } });
    if (!parent || parent.employeeId !== employeeId) return { error: bad("Kontrak induk tidak ditemukan pada pegawai ini.") };
    if (parent.id === selfId) return { error: bad("Kontrak tidak bisa menjadi induk dirinya sendiri.") };
  }
  const number = d.contractNumber?.trim();
  if (number) {
    const dup = await withoutBranchScope(() => prisma.employeeContract.findFirst({ where: { contractNumber: number, NOT: selfId ? { id: selfId } : undefined } }));
    if (dup) return { error: bad(`Nomor kontrak ${number} sudah dipakai.`, 409) };
  }
  let amendmentNo: number | null = null;
  if (d.contractType === "AMANDEMEN" && d.parentId) {
    const siblings = await prisma.employeeContract.count({ where: { parentId: d.parentId, NOT: selfId ? { id: selfId } : undefined } });
    amendmentNo = siblings + 1;
  }
  const allowances = (d.otherAllowances || []).filter((a: { name: string; amount: number }) => a.name.trim());
  return {
    data: {
      contractType: d.contractType,
      parentId: d.contractType === "AMANDEMEN" ? d.parentId || null : null,
      amendmentNo,
      issueDate: new Date(d.issueDate),
      startDate: new Date(d.startDate),
      endDate: new Date(d.endDate),
      projectId: d.projectId || null,
      position: d.position?.trim() || null,
      basicWage: d.basicWage ?? null,
      attendanceAllowance: d.attendanceAllowance ?? null,
      absenceDeduction: d.absenceDeduction ?? null,
      otherAllowances: allowances.length ? JSON.stringify(allowances) : null,
      notes: d.notes?.trim() || null,
      fileUrl: d.fileUrl || null,
      driveFileId: d.driveFileId || null,
      fileMimeType: d.fileMimeType || null,
    },
    number: number || null,
  };
}
