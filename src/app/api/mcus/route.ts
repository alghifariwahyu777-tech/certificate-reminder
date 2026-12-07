import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

const opt = z.string().max(200).optional().nullable();
const schema = z.object({
  employeeIds: z.array(z.string()).min(1, "Pilih minimal satu pegawai").max(300),
  year: z.number().int().min(2000).max(2100),
  mcuDate: opt,
  packageName: opt,
  result: opt,
  paymentStatus: opt,
  budgetSource: opt,
  projectId: opt,
  invoiceAmount: z.number().min(0).optional().nullable(),
  letterNumber: opt,
  letterDate: opt,
  fileUrl: opt,
  driveFileId: opt,
  fileMimeType: opt,
});

/** Catat MCU untuk satu atau beberapa pegawai sekaligus (sumber: HC Hub sheet MCU). */
export async function POST(request: NextRequest) {
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const d = parsed.data;
  const per = d.invoiceAmount ? d.invoiceAmount / d.employeeIds.length : null;
  await prisma.employeeMcu.createMany({
    data: d.employeeIds.map((employeeId) => ({ employeeId, year: d.year, mcuDate: d.mcuDate ? new Date(d.mcuDate) : null, packageName: d.packageName || null, result: d.result || null, paymentStatus: d.paymentStatus || null, budgetSource: d.budgetSource || null, projectId: d.projectId || null, invoiceAmount: per, letterNumber: d.letterNumber || null, letterDate: d.letterDate ? new Date(d.letterDate) : null, fileUrl: d.fileUrl || null, driveFileId: d.driveFileId || null, fileMimeType: d.fileMimeType || null, createdBy: auth.session.name })),
  });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "CREATE", entityType: "Employee", description: `Mencatat MCU ${d.year} untuk ${d.employeeIds.length} pegawai.` });
  return NextResponse.json({ success: true }, { status: 201 });
}
