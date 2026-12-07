import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

const schema = z.object({ year: z.number().int().min(2000).max(2100), amount: z.number().min(0), targetBrevet: z.number().int().min(0).optional().nullable(), targetTraining: z.number().int().min(0).optional().nullable(), notes: z.string().max(500).optional().nullable() });

/** Anggaran pelatihan per tahun (sumber: HC Hub, LMSAnggaran). */
export async function PUT(request: NextRequest) {
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const d = parsed.data;
  const data = { amount: d.amount, targetBrevet: d.targetBrevet ?? null, targetTraining: d.targetTraining ?? null, notes: d.notes || null };
  await prisma.trainingBudget.upsert({ where: { year: d.year }, update: data, create: { year: d.year, ...data } });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "Employee", description: `Menetapkan anggaran pelatihan ${d.year}: Rp ${d.amount.toLocaleString("id-ID")}.` });
  return NextResponse.json({ success: true });
}
