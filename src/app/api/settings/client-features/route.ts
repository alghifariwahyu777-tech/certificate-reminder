import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { denyBranchUser } from "@/lib/branches";
import { logAudit } from "@/lib/audit";

/** Menyalakan atau mematikan fitur layanan klien (pengaturan pusat). Data tidak berubah. */
export async function PUT(request: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const centralOnly = await denyBranchUser(auth.session.userId);
  if (centralOnly) return centralOnly;
  const parsed = z.object({ enabled: z.boolean() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: "Data tidak valid." }, { status: 400 });
  const { enabled } = parsed.data;
  await prisma.appSettings.upsert({ where: { id: "default" }, update: { clientFeaturesEnabled: enabled }, create: { id: "default", clientFeaturesEnabled: enabled } });
  await logAudit({
    userId: auth.session.userId,
    userName: auth.session.name,
    action: "UPDATE",
    entityType: "Settings",
    description: enabled ? "Mengaktifkan fitur layanan klien." : "Menyembunyikan fitur layanan klien.",
  });
  return NextResponse.json({ enabled });
}
