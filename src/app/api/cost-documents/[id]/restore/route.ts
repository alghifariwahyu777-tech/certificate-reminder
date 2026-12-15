import { NextResponse } from "next/server";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { restoreCostDocument } from "@/lib/cost-docs";

/** Pulihkan dokumen yang dibatalkan; biayanya kembali masuk ke realisasi project. */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("projectCost");
  if ("error" in auth) return auth.error;
  const err = await restoreCostDocument(id, auth.session.name);
  if (err) return NextResponse.json({ message: err }, { status: 400 });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "ProjectMonitoring", entityId: id, description: "Memulihkan dokumen realisasi yang dibatalkan." });
  return NextResponse.json({ success: true });
}
