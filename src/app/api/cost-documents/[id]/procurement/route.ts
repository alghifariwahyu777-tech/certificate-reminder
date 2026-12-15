import { NextRequest, NextResponse } from "next/server";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { updateProcurement } from "@/lib/cost-docs";
import { procPatchSchema } from "@/lib/cost-docs-schema";

/** Isi tautan RAB, akun, PO, dan BPG per item PR. Nilai biaya diakui dihitung ulang (PR, lalu PO setelah BPG). */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("projectCost");
  if ("error" in auth) return auth.error;
  const parsed = procPatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const r = await updateProcurement(id, parsed.data.patches, auth.session.name);
  if (r.error) return NextResponse.json({ message: r.error }, { status: 400 });
  if (r.changed) await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "ProjectMonitoring", entityId: id, description: `Memperbarui pengadaan (RAB, PO, BPG) untuk ${r.changed} item PR.` });
  return NextResponse.json({ changed: r.changed ?? 0 });
}
