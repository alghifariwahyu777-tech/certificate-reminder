import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

const schema = z.object({ action: z.enum(["PERLU", "TIDAK_PERLU", "BATAL"]), note: z.string().max(500).optional() });

/**
 * Keputusan perpanjangan (sumber: SIMOB putuskanPerpanjangan, batalkanPengajuanPerpanjanganDariHC).
 * PERLU → "Menunggu perpanjangan" (pengingat berhenti, masuk antrean proses).
 * TIDAK_PERLU → keluar dari daftar dan pengingat.  BATAL → kembali ke status berjalan.
 * Disederhanakan dari dua tahap (Kabid lalu HC) menjadi satu keputusan oleh peran Personil.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: "Pilihan tidak valid." }, { status: 400 });
  const c = await prisma.personnelCertification.findFirst({ where: { id, deletedAt: null }, include: { employee: true } });
  if (!c) return NextResponse.json({ message: "Sertifikasi tidak ditemukan." }, { status: 404 });
  if (c.renewalStatus === "DIPERPANJANG") return NextResponse.json({ message: "Sertifikasi ini sudah diperpanjang." }, { status: 409 });
  const { action, note } = parsed.data;
  const renewalStatus = action === "PERLU" ? "MENUNGGU" : action === "TIDAK_PERLU" ? "TIDAK_PERLU" : null;
  await prisma.personnelCertification.update({ where: { id }, data: { renewalStatus, renewalNote: note?.trim() || null } });
  const what = action === "PERLU" ? "ditandai perlu diperpanjang" : action === "TIDAK_PERLU" ? "ditandai tidak perlu diperpanjang" : "keputusan perpanjangannya dibatalkan";
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "PersonnelCertification", entityId: id, description: `Sertifikasi "${c.certificationName}" milik ${c.employee.name} ${what}.` });
  return NextResponse.json({ success: true });
}
