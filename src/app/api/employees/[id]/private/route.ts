import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { canSeePrivate } from "@/lib/privacy";

/** Buka NIK, NPWP, dan rekening satu pegawai. Hanya HC/Admin, dan setiap pembukaan dicatat. */
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;
  if (!canSeePrivate(auth.session.role)) return NextResponse.json({ message: "Data pribadi pegawai hanya dapat dibuka oleh Human Capital dan Admin." }, { status: 403 });
  const e = await prisma.employee.findUnique({ where: { id }, select: { name: true, nik: true, npwp: true, bankName: true, bankAccount: true } });
  if (!e) return NextResponse.json({ message: "Pegawai tidak ditemukan." }, { status: 404 });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "VIEW_PRIVATE", entityType: "Employee", entityId: id, description: `Membuka NIK, NPWP, dan rekening pegawai "${e.name}".` });
  return NextResponse.json({ nik: e.nik, npwp: e.npwp, bankName: e.bankName, bankAccount: e.bankAccount }, { headers: { "Cache-Control": "no-store" } });
}
