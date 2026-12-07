import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { requireWageAccess } from "@/lib/privacy-server";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("SIGNED"), fileUrl: z.string().min(1, "Unggah BAST bertanda tangan"), driveFileId: z.string().optional().nullable(), fileMimeType: z.string().optional().nullable() }),
  z.object({ action: z.literal("PAID"), paidDate: z.string().min(1, "Tanggal bayar wajib diisi") }),
]);

/** Siklus BAST: dibuat → bertanda tangan diunggah → dibayar (sumber: HC Hub, Kompensasi.gs). */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  // BAST bertanda tangan: Human Capital; tandai dibayar: juga Keuangan
  const auth = parsed.data.action === "PAID" ? await requireWageAccess() : await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const k = await prisma.employeeCompensation.findUnique({ where: { id }, include: { employee: true } });
  if (!k) return NextResponse.json({ message: "Kompensasi tidak ditemukan." }, { status: 404 });
  const d = parsed.data;
  if (d.action === "SIGNED") {
    await prisma.employeeCompensation.update({ where: { id }, data: { fileUrl: d.fileUrl, driveFileId: d.driveFileId || null, fileMimeType: d.fileMimeType || null, status: k.status === "DIBAYAR" ? "DIBAYAR" : "BAST_TTD" } });
  } else {
    if (!k.fileUrl) return NextResponse.json({ message: "Unggah BAST bertanda tangan sebelum menandai sudah dibayar." }, { status: 400 });
    await prisma.employeeCompensation.update({ where: { id }, data: { status: "DIBAYAR", paidDate: new Date(d.paidDate) } });
  }
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "Employee", entityId: k.employeeId, description: `Kompensasi "${k.employee.name}": ${d.action === "SIGNED" ? "BAST bertanda tangan diunggah" : "ditandai sudah dibayar"}.` });
  return NextResponse.json({ success: true });
}

export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const k = await prisma.employeeCompensation.findUnique({ where: { id }, include: { employee: true } });
  if (!k) return NextResponse.json({ message: "Kompensasi tidak ditemukan." }, { status: 404 });
  if (k.status === "DIBAYAR") return NextResponse.json({ message: "Kompensasi yang sudah dibayar tidak dapat dihapus." }, { status: 409 });
  await prisma.employeeCompensation.delete({ where: { id } });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "DELETE", entityType: "Employee", entityId: k.employeeId, description: `Menghapus kompensasi ${k.bastNumber} "${k.employee.name}".` });
  return NextResponse.json({ success: true });
}
