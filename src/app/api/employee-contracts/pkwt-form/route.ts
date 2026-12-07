import { NextRequest, NextResponse } from "next/server";
import { requireArea } from "@/lib/auth";
import { pkwtFormXlsx } from "@/lib/compensation";
import { logAudit } from "@/lib/audit";

export const runtime = "nodejs";

/** ?ids=a,b,c → Formulir Rincian PKWT (format pusat). */
export async function GET(request: NextRequest) {
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const ids = (request.nextUrl.searchParams.get("ids") || "").split(",").filter(Boolean).slice(0, 300);
  if (!ids.length) return NextResponse.json({ message: "Pilih minimal satu kontrak." }, { status: 400 });
  const buf = await pkwtFormXlsx(ids);
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "EXPORT", entityType: "Employee", description: `Mengunduh Formulir Rincian PKWT untuk ${ids.length} kontrak (berisi NIK dan upah).` });
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="Formulir_Rincian_PKWT.xlsx"` } });
}
