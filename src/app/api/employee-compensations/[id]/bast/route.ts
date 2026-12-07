import { NextRequest, NextResponse } from "next/server";
import { requireWageAccess } from "@/lib/privacy-server";
import { logAudit } from "@/lib/audit";
import { bastPdf } from "@/lib/compensation";

export const runtime = "nodejs";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireWageAccess();
  if ("error" in auth) return auth.error;
  const r = await bastPdf(id);
  if (!r) return NextResponse.json({ message: "Kompensasi tidak ditemukan." }, { status: 404 });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "EXPORT", entityType: "Employee", entityId: id, description: `Membuka BAST kompensasi ${r.name}.` });
  return new NextResponse(new Uint8Array(r.pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${r.name}"` } });
}
