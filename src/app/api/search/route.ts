import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { NAV_GROUPS, SETTINGS_SECTIONS, visibleGroups } from "@/lib/nav";
import { getClientFeaturesEnabled } from "@/lib/features";
import type { Role } from "@/lib/permissions";

export type SearchHit = { group: string; title: string; sub?: string; href: string };

/**
 * Pencarian global: menu, project, klien, karyawan, alat, dan dokumen biaya.
 * Mengikuti cabang aktif pengguna (lewat pembatasan cabang Prisma), maksimal 6 hasil per kelompok.
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  const q = (req.nextUrl.searchParams.get("q") || "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ hits: [] });
  const has = { contains: q, mode: "insensitive" as const };
  const lower = q.toLowerCase();

  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { branchId: true } });
  const clientFeatures = await getClientFeaturesEnabled();
  const ctx = { role: session.role as Role, isBranchUser: !!user?.branchId, clientFeatures };
  const pages: SearchHit[] = [...visibleGroups(NAV_GROUPS, ctx), ...visibleGroups(SETTINGS_SECTIONS, ctx)]
    .flatMap((g) => g.items)
    .filter((i) => i.label.toLowerCase().includes(lower) || (i.description || "").toLowerCase().includes(lower))
    .slice(0, 5)
    .map((i) => ({ group: "Menu", title: i.label, sub: i.description, href: i.href }));

  const [projects, clients, employees, equipment, docs] = await Promise.all([
    prisma.project.findMany({
      where: { deletedAt: null, OR: [{ projectName: has }, { projectNumber: has }, { clientName: has }, { pic: has }] },
      select: { id: true, projectName: true, projectNumber: true, clientName: true, status: true },
      orderBy: [{ status: "desc" }, { targetEndDate: "desc" }], // berjalan dulu, lalu selesai
      take: 6,
    }),
    prisma.client.findMany({ where: { name: has }, select: { id: true, name: true, _count: { select: { projects: true } } }, orderBy: { name: "asc" }, take: 6 }),
    prisma.employee.findMany({
      where: { OR: [{ name: has }, { employeeId: has }, { position: has }] },
      select: { id: true, name: true, position: true, isActive: true },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      take: 6,
    }),
    prisma.equipment.findMany({
      where: { deletedAt: null, OR: [{ name: has }, { assetNumber: has }, { serialNumber: has }] },
      select: { id: true, name: true, assetNumber: true, serialNumber: true },
      orderBy: { name: "asc" },
      take: 6,
    }),
    prisma.costDocument.findMany({
      where: { number: has },
      select: { id: true, type: true, number: true, lines: { where: { projectId: { not: null } }, select: { projectId: true, project: { select: { projectName: true } } }, take: 1 } },
      take: 6,
    }),
  ]);

  const status: Record<string, string> = { ONGOING: "Berjalan", COMPLETED: "Selesai", CANCELLED: "Dibatalkan" };
  const hits: SearchHit[] = [
    ...pages,
    ...projects.map((p) => ({ group: "Project", title: p.projectName, sub: `${p.projectNumber}, ${p.clientName}, ${status[p.status] ?? p.status}`, href: `/projects/${p.id}` })),
    ...clients.map((c) => ({ group: "Klien", title: c.name, sub: c._count.projects ? `${c._count.projects} project` : "Belum ada project", href: c._count.projects ? `/projects?client=${c.id}` : "/clients" })),
    ...employees.map((e) => ({ group: "Karyawan", title: e.name, sub: [e.position, e.isActive ? null : "tidak aktif"].filter(Boolean).join(", ") || undefined, href: `/employees/${e.id}` })),
    ...equipment.map((e) => ({ group: "Alat", title: e.name, sub: e.assetNumber || e.serialNumber || undefined, href: `/equipment/${e.id}` })),
    ...docs.map((d) => ({
      group: "Dokumen biaya",
      title: `${d.type} ${d.number}`,
      sub: d.lines[0]?.project?.projectName,
      href: d.lines[0]?.projectId ? `/projects/${d.lines[0].projectId}#keuangan/biaya` : "/projects/costs",
    })),
  ];
  return NextResponse.json({ hits });
}
