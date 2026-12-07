import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { canSeeWage } from "@/lib/privacy";

/** Upah dan kompensasi: Human Capital, Admin, dan Keuangan. */
export async function requireWageAccess() {
  const auth = await requireAuth();
  if ("error" in auth) return auth;
  if (!canSeeWage(auth.session.role)) return { error: NextResponse.json({ message: "Data upah dan kompensasi hanya untuk Human Capital, Keuangan, dan Admin." }, { status: 403 }) };
  return auth;
}
