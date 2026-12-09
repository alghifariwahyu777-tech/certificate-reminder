import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { getBranchContext } from "@/lib/branches";

const schema = z.object({ year: z.number().int().min(2000).max(2100), amount: z.number().min(0), targetBrevet: z.number().int().min(0).optional().nullable(), targetTraining: z.number().int().min(0).optional().nullable(), notes: z.string().max(500).optional().nullable() });

/** Anggaran pelatihan per tahun per cabang (sumber: HC Hub, LMSAnggaran). */
export async function PUT(request: NextRequest) {
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const d = parsed.data;
  const data = { amount: d.amount, targetBrevet: d.targetBrevet ?? null, targetTraining: d.targetTraining ?? null, notes: d.notes || null };
  // anggaran dicatat per cabang: pengguna pusat memilih cabangnya dulu di pemilih cabang
  const ctx = await getBranchContext(auth.session.userId);
  if (ctx.isCentral && !ctx.active) return NextResponse.json({ message: "Anggaran dicatat per cabang. Pilih cabang dulu di pemilih cabang (kanan atas)." }, { status: 400 });
  const existing = await prisma.trainingBudget.findFirst({ where: { year: d.year } }); // otomatis dibatasi ke cabang aktif
  if (existing) await prisma.trainingBudget.update({ where: { id: existing.id }, data });
  else await prisma.trainingBudget.create({ data: { year: d.year, branchId: ctx.active!.id, ...data } });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "Employee", description: `Menetapkan anggaran pelatihan ${ctx.active!.name} ${d.year}: Rp ${d.amount.toLocaleString("id-ID")}.` });
  return NextResponse.json({ success: true });
}
