import { NextResponse } from "next/server";
import { requireArea } from "@/lib/auth";
import { employeeTemplateXlsx } from "@/lib/employee-excel";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const buf = await employeeTemplateXlsx();
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="Template_Impor_Pegawai.xlsx"' } });
}
