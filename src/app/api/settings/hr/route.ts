import { NextRequest, NextResponse } from "next/server";
import { denyBranchUser } from "@/lib/branches";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

const schema = z.object({
  branchCode: z.string().trim().min(2, "Kode cabang minimal 2 huruf").max(10, "Kode cabang maksimal 10 huruf").regex(/^[A-Za-z0-9]+$/, "Kode cabang hanya huruf dan angka"),
  hrReminderRecipients: z.string().max(2000).optional(),
  contractWarningDays: z.number().int().min(31, "Minimal 31 hari").max(180, "Maksimal 180 hari"),
  umkMaxAmount: z.number().min(0).max(1e12).optional(),
  umkPerWeek: z.number().int().min(1).max(20).optional(),
});

export async function PUT(request: NextRequest) {
  const auth = await requireArea("system");
  if ("error" in auth) return auth.error;
  const centralOnly = await denyBranchUser(auth.session.userId);
  if (centralOnly) return centralOnly;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const emails = (parsed.data.hrReminderRecipients || "").split(/[\s,;]+/).filter(Boolean);
  const invalid = emails.find((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (invalid) return NextResponse.json({ message: `Alamat email tidak valid: ${invalid}` }, { status: 400 });
  const data = { branchCode: parsed.data.branchCode.toUpperCase(), hrReminderRecipients: emails.join(", ") || null, contractWarningDays: parsed.data.contractWarningDays, ...(parsed.data.umkMaxAmount !== undefined ? { umkMaxAmount: parsed.data.umkMaxAmount } : {}), ...(parsed.data.umkPerWeek !== undefined ? { umkPerWeek: parsed.data.umkPerWeek } : {}) };
  await prisma.appSettings.upsert({ where: { id: "default" }, update: data, create: { id: "default", ...data } });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "Auth", description: "Mengubah pengaturan cabang (kode cabang, pengingat kontrak, batas UMK)." });
  return NextResponse.json({ success: true });
}
