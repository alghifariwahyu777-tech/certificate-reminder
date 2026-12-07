import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { cancelCostDocument, saveCostDocument } from "@/lib/cost-docs";
import { docSchema } from "@/lib/cost-docs-schema";

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("projectCost");
  if ("error" in auth) return auth.error;
  const parsed = docSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const r = await saveCostDocument(parsed.data, { name: auth.session.name, role: auth.session.role }, id);
  if ("errors" in r && r.errors) return NextResponse.json({ message: r.errors.join("\n") }, { status: 400 });
  if ("duplicates" in r && r.duplicates) return NextResponse.json({ message: "Biaya ini kemungkinan sudah tercatat.", duplicates: r.duplicates }, { status: 409 });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "ProjectMonitoring", entityId: id, description: `Mengubah dokumen realisasi ${r.doc!.type} ${r.doc!.number || r.doc!.period}${r.doc!.status === "DIPERJAB" ? " (perjab)" : ""}.` });
  return NextResponse.json({ document: r.doc, warnings: r.warnings });
}

const cancelSchema = z.object({ reason: z.string().trim().min(3, "Alasan pembatalan wajib diisi").max(500) });

/** Batalkan dokumen: wajib beralasan; biaya project dari dokumen ini ikut dihapus (sumber: KOMPAS cancelRbo_impl). */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("projectCost");
  if ("error" in auth) return auth.error;
  const parsed = cancelSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message }, { status: 400 });
  const err = await cancelCostDocument(id, parsed.data.reason);
  if (err) return NextResponse.json({ message: err }, { status: 400 });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "ProjectMonitoring", entityId: id, description: `Membatalkan dokumen realisasi: ${parsed.data.reason}` });
  return NextResponse.json({ success: true });
}
