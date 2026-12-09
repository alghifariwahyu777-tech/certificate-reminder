import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireArea } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { BRANCH_VIEW_COOKIE } from "@/lib/branch-scope";

export type BranchLite = { id: string; code: string; name: string };

export type BranchContext = {
  /** pengguna pusat: boleh melihat semua cabang dan memilih satu cabang */
  isCentral: boolean;
  /** cabang yang sedang aktif (cabang pengguna, atau pilihan pengguna pusat); null = semua cabang */
  active: BranchLite | null;
  branches: BranchLite[];
};

/** Konteks cabang untuk tampilan (pemilih cabang di header). */
export async function getBranchContext(userId: string): Promise<BranchContext> {
  const [user, branches] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { branch: { select: { id: true, code: true, name: true } } } }),
    prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
  ]);
  if (user?.branch) return { isCentral: false, active: user.branch, branches: [user.branch] };
  const view = (await cookies()).get(BRANCH_VIEW_COOKIE)?.value;
  return { isCentral: true, active: branches.find((b) => b.id === view) || null, branches };
}

/** Cabang yang sedang dilihat: cabang pengguna, atau cabang pilihan pengguna pusat di pemilih cabang (null = semua). Untuk menyaring daftar, bukan untuk hak akses. */
export async function viewedBranchId(userId: string): Promise<string | null> {
  const mine = await userBranchId(userId);
  if (mine) return mine;
  const view = (await cookies()).get(BRANCH_VIEW_COOKIE)?.value;
  if (!view) return null;
  return (await prisma.branch.findUnique({ where: { id: view }, select: { id: true } }))?.id ?? null;
}

/** Cabang milik pengguna (null = pengguna pusat). */
export async function userBranchId(userId: string): Promise<string | null> {
  return (await prisma.user.findUnique({ where: { id: userId }, select: { branchId: true } }))?.branchId ?? null;
}

const cleanEmails = (v?: string | null) => Array.from(new Set((v || "").split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))).join(", ") || null;

export function branchData(d: import("@/lib/validations").BranchInput) {
  return { code: d.code.toUpperCase(), name: d.name.trim(), address: d.address?.trim() || null, hrReminderRecipients: cleanEmails(d.hrReminderRecipients), weeklyReportRecipients: cleanEmails(d.weeklyReportRecipients), isActive: d.isActive };
}

/** Hanya Admin pusat yang mengelola daftar cabang. */
export async function requireCentralAdmin() {
  const auth = await requireArea("system");
  if ("error" in auth) return auth;
  if (await userBranchId(auth.session.userId)) return { error: NextResponse.json({ message: "Daftar cabang hanya dapat diubah oleh Admin pusat." }, { status: 403 }) };
  return auth;
}


/**
 * Pengaturan bersama (pengaturan umum, template email, divisi, kategori, master akun, layanan)
 * berlaku untuk semua cabang, jadi hanya pengguna pusat yang dapat mengubahnya.
 */
export async function denyBranchUser(userId: string): Promise<NextResponse | null> {
  if (await userBranchId(userId)) return NextResponse.json({ message: "Pengaturan ini berlaku untuk semua cabang dan diubah oleh pusat." }, { status: 403 });
  return null;
}
