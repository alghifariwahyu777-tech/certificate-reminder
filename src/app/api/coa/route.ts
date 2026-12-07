import { NextRequest, NextResponse } from "next/server";
import { denyBranchUser } from "@/lib/branches";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { ensureCoaMaster } from "@/lib/coa";

const schema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ACCOUNT"), code: z.string().regex(/^\d{4}$/, "Kode akun harus 4 digit"), name: z.string().trim().min(2).max(160), section: z.string().max(10).optional(), active: z.boolean().optional(), create: z.boolean().optional() }),
  z.object({ kind: z.literal("CENTER"), code: z.string().regex(/^\d{2}$/, "Kode segmen 4 harus 2 digit"), name: z.string().trim().min(2).max(160), active: z.boolean().optional(), create: z.boolean().optional() }),
]);

/**
 * Ubah atau tambah isi master (sumber: KOMPAS saveMaster_impl). Akun yang sudah dipakai tidak dihapus,
 * cukup dinonaktifkan (sumber: KOMPAS masterUsed_ — perubahan dicek terhadap pemakaian).
 */
export async function POST(request: NextRequest) {
  const auth = await requireArea("system");
  if ("error" in auth) return auth.error;
  const centralOnly = await denyBranchUser(auth.session.userId);
  if (centralOnly) return centralOnly;
  await ensureCoaMaster();
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const d = parsed.data;
  if (d.kind === "ACCOUNT") {
    const exists = await prisma.coaAccount.findUnique({ where: { code: d.code } });
    if (d.create && exists) return NextResponse.json({ message: `Akun ${d.code} sudah ada.` }, { status: 409 });
    if (!d.create && !exists) return NextResponse.json({ message: "Akun tidak ditemukan." }, { status: 404 });
    if (exists && d.active === false) {
      const used = await prisma.costDocumentLine.count({ where: { accountCode: d.code } });
      if (used) await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "ProjectMonitoring", description: `Menonaktifkan akun ${d.code} yang sudah dipakai di ${used} baris biaya (data lama tetap).` });
    }
    const sec = d.section || exists?.section || "X";
    await prisma.coaAccount.upsert({
      where: { code: d.code },
      update: { name: d.name, ...(d.active !== undefined ? { active: d.active } : {}) },
      create: { code: d.code, name: d.name, section: sec, sectionName: sec === "NER" ? "Non biaya" : `Seksi ${sec}`, isCost: sec !== "NER", sortOrder: 9999 },
    });
  } else {
    const exists = await prisma.costCenterCode.findUnique({ where: { code: d.code } });
    if (d.create && exists) return NextResponse.json({ message: `Segmen ${d.code} sudah ada.` }, { status: 409 });
    await prisma.costCenterCode.upsert({ where: { code: d.code }, update: { name: d.name, ...(d.active !== undefined ? { active: d.active } : {}) }, create: { code: d.code, name: d.name } });
  }
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: d.create ? "CREATE" : "UPDATE", entityType: "ProjectMonitoring", description: `Master ${d.kind === "ACCOUNT" ? "akun" : "segmen 4"} ${d.code}: ${d.name}${d.active === false ? " (nonaktif)" : ""}.` });
  return NextResponse.json({ success: true });
}
