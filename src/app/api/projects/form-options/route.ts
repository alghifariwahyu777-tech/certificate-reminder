import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getBranchContext } from "@/lib/branches";
import { ROLE_LABEL, type Role } from "@/lib/permissions";

/** Pilihan untuk form project: nama klien dari Daftar Klien dan akun pengguna untuk PIC (sesuai cabang aktif). */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  const ctx = await getBranchContext(session.userId);
  // pengguna cabang aktif dan pengguna pusat
  const branchWhere = ctx.active ? { OR: [{ branchId: ctx.active.id }, { branchId: null }] } : {};
  const [clients, users] = await Promise.all([
    prisma.client.findMany({ select: { name: true }, orderBy: { name: "asc" }, take: 2000 }),
    prisma.user.findMany({
      where: { ...branchWhere, isActive: true, role: { in: ["PM", "ADMIN", "MANAGEMENT", "QHSE", "FINANCE", "HC"] } },
      select: { name: true, email: true, role: true },
      orderBy: { name: "asc" },
      take: 1000,
    }),
  ]);
  return NextResponse.json({
    clients: [...new Set(clients.map((c) => c.name))],
    people: users
      .map((u) => ({ name: u.name, email: u.email, role: ROLE_LABEL[u.role as Role] ?? u.role }))
      .sort((a, b) => (a.role === "Project Manager" ? -1 : 0) - (b.role === "Project Manager" ? -1 : 0) || a.name.localeCompare(b.name)),
  });
}
