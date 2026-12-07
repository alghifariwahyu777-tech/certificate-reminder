import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { nextContractNumber } from "@/lib/hr";

export async function GET(request: NextRequest) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;
  const d = request.nextUrl.searchParams.get("date");
  const date = d && !Number.isNaN(Date.parse(d)) ? new Date(d) : new Date();
  return NextResponse.json({ contractNumber: await nextContractNumber(date, request.nextUrl.searchParams.get("employeeId")) });
}
