import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { BRANCH_VIEW_COOKIE } from "@/lib/branch-scope";

/** Pengguna pusat memilih cabang yang ingin dilihat (kosong = semua cabang). */
export async function POST(request: NextRequest) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;
  const me = await prisma.user.findUnique({ where: { id: auth.session.userId }, select: { branchId: true } });
  if (me?.branchId) return NextResponse.json({ message: "Akun cabang hanya dapat melihat data cabangnya sendiri." }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { branchId?: string | null };
  const res = NextResponse.json({ ok: true });
  if (!body.branchId) {
    res.cookies.delete(BRANCH_VIEW_COOKIE);
    return res;
  }
  const b = await prisma.branch.findUnique({ where: { id: body.branchId } });
  if (!b || !b.isActive) return NextResponse.json({ message: "Cabang tidak ditemukan." }, { status: 404 });
  res.cookies.set(BRANCH_VIEW_COOKIE, b.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
