import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { saveCostDocument } from "@/lib/cost-docs";
import { divisionLabel } from "@/lib/rbo-shared";

export const runtime = "nodejs";
export const maxDuration = 60;

const schema = z.object({
  overwrite: z.boolean().optional(),
  confirmDuplicates: z.boolean().optional(),
  docs: z
    .array(
      z.object({
        umkNumber: z.string().min(1).max(80),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        umkAmount: z.number().positive(),
        division: z.string().max(10).optional().nullable(),
        lines: z.array(z.object({ projectId: z.string().optional().nullable(), accountCode: z.string().regex(/^\d{4}$/), amount: z.number(), description: z.string().max(300).optional().nullable() })).min(1).max(200),
      })
    )
    .min(1)
    .max(40),
});

/** Simpan perjab hasil rekap nota: UMK terbuka diperjab; UMK yang belum ada dibuka lalu langsung diperjab. */
export async function POST(request: NextRequest) {
  const auth = await requireArea("projectCost");
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const user = { name: auth.session.name, role: auth.session.role };
  const canOverride = user.role === "FINANCE" || user.role === "ADMIN";
  const accounts = await prisma.coaAccount.findMany({ where: { code: { in: parsed.data.docs.flatMap((d) => d.lines.map((l) => l.accountCode)) } }, select: { code: true, isCost: true } });
  const isCost = new Map(accounts.map((a) => [a.code, a.isCost]));
  const results: { number: string; ok: boolean; message?: string; warnings?: string[] }[] = [];
  for (const d of parsed.data.docs) {
    const lines = d.lines.map((l) => ({ projectId: isCost.get(l.accountCode) ? l.projectId || null : null, costCenter: isCost.get(l.accountCode) ? "06" : "00", accountCode: l.accountCode, amount: l.amount, description: l.description || null }));
    let doc = await prisma.costDocument.findFirst({ where: { type: "UMK", number: d.umkNumber, status: { not: "BATAL" } } });
    if (doc?.status === "DIPERJAB" && !parsed.data.overwrite) { results.push({ number: d.umkNumber, ok: false, message: "Sudah diperjab; centang \"Timpa perjab yang sudah ada\" untuk mengganti isinya." }); continue; }
    if (!doc) {
      const opened = await saveCostDocument({ type: "UMK", stage: "OPEN", number: d.umkNumber, docDate: d.date, amount: d.umkAmount, requester: d.division ? `Kabid ${divisionLabel(d.division)}` : "Rekap nota", division: d.division ?? null, override: canOverride, confirmDuplicates: true, lines: [] }, user);
      if ("errors" in opened && opened.errors) { results.push({ number: d.umkNumber, ok: false, message: `UMK belum ada dan gagal dibuka: ${opened.errors.join(" ")}` }); continue; }
      doc = opened.doc!;
    }
    const r = await saveCostDocument({ type: "UMK", stage: "SETTLE", docDate: d.date, division: d.division ?? doc.division, confirmDuplicates: parsed.data.confirmDuplicates, notes: "Diimpor dari rekap nota", lines }, user, doc.id);
    if ("errors" in r && r.errors) results.push({ number: d.umkNumber, ok: false, message: r.errors.join(" ") });
    else if ("duplicates" in r && r.duplicates) results.push({ number: d.umkNumber, ok: false, message: `Biaya kemungkinan sudah tercatat: ${r.duplicates.slice(0, 2).join("; ")}` });
    else results.push({ number: d.umkNumber, ok: true, warnings: r.warnings });
  }
  const ok = results.filter((r) => r.ok).length;
  if (ok) await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "ProjectMonitoring", description: `Impor rekap nota perjab UMK: ${ok} perjab tersimpan, ${results.length - ok} dilewati.` });
  return NextResponse.json({ results });
}
