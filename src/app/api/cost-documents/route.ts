import { NextRequest, NextResponse } from "next/server";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { saveCostDocument } from "@/lib/cost-docs";
import { docSchema } from "@/lib/cost-docs-schema";

export async function POST(request: NextRequest) {
  const auth = await requireArea("projectCost");
  if ("error" in auth) return auth.error;
  const parsed = docSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const r = await saveCostDocument(parsed.data, { name: auth.session.name, role: auth.session.role });
  if ("errors" in r && r.errors) return NextResponse.json({ message: r.errors.join("\n") }, { status: 400 });
  if ("duplicates" in r && r.duplicates) return NextResponse.json({ message: "Biaya ini kemungkinan sudah tercatat.", duplicates: r.duplicates }, { status: 409 });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "CREATE", entityType: "ProjectMonitoring", entityId: r.doc!.id, description: `Mencatat dokumen realisasi ${r.doc!.type} ${r.doc!.number || r.doc!.period}.` });
  return NextResponse.json({ document: r.doc, warnings: r.warnings }, { status: 201 });
}
