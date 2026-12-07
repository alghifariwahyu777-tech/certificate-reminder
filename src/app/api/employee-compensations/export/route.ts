import { NextResponse } from "next/server";
import { requireWageAccess } from "@/lib/privacy-server";
import { logAudit } from "@/lib/audit";
import { compensationXlsx } from "@/lib/compensation";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireWageAccess();
  if ("error" in auth) return auth.error;
  const buf = await compensationXlsx();
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "EXPORT", entityType: "Employee", description: "Mengunduh rekap kompensasi PTT (berisi NIK dan upah)." });
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="Rekap_Kompensasi_PTT.xlsx"` } });
}
