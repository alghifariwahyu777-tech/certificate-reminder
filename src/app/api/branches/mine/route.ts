import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { userBranchId } from "@/lib/branches";

const emails = z
  .string()
  .max(2000)
  .optional()
  .nullable()
  .refine((v) => (v || "").split(/[\s,;]+/).filter(Boolean).every((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)), "Ada alamat email yang tidak valid");
const schema = z.object({ hrReminderRecipients: emails, weeklyReportRecipients: emails });
const clean = (v?: string | null) => Array.from(new Set((v || "").split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))).join(", ") || null;

/** Admin cabang mengatur penerima email cabangnya sendiri. */
export async function PUT(request: NextRequest) {
  const auth = await requireArea("system");
  if ("error" in auth) return auth.error;
  const mine = await userBranchId(auth.session.userId);
  if (!mine) return NextResponse.json({ message: "Akun pusat mengatur penerima tiap cabang di Pengaturan, Cabang." }, { status: 400 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const b = await prisma.branch.update({
    where: { id: mine },
    data: { hrReminderRecipients: clean(parsed.data.hrReminderRecipients), weeklyReportRecipients: clean(parsed.data.weeklyReportRecipients) },
  });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "Branch", entityId: mine, description: `Mengubah penerima email ${b.name}.` });
  return NextResponse.json({ ok: true });
}
