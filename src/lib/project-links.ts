/**
 * Tautan project ke Daftar Klien dan ke akun pengguna PIC.
 *
 * - Nama klien di project dicocokkan (tanpa beda huruf besar/kecil dan spasi)
 *   dengan Daftar Klien cabang yang sama; bila belum ada, klien baru dibuat,
 *   sehingga Daftar Klien selalu ikut bertambah.
 * - Email PIC dicocokkan dengan akun pengguna aktif; tautan ini dipakai untuk
 *   "Project saya" dan "Tugas Saya" per orang.
 */
import { prisma } from "@/lib/prisma";
import { withoutBranchScope } from "@/lib/branch-scope";

export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/** Cari klien dengan nama yang sama di cabang ini, atau buat baru. */
export async function resolveClient(name: string, branchId: string | null): Promise<{ id: string; name: string } | null> {
  const n = normalizeName(name);
  if (!n) return null;
  return withoutBranchScope(async () => {
    const found = await prisma.client.findFirst({
      where: { branchId, name: { equals: n, mode: "insensitive" } },
      select: { id: true, name: true },
    });
    if (found) return found;
    try {
      return await prisma.client.create({ data: { name: n.slice(0, 200), branchId }, select: { id: true, name: true } });
    } catch {
      // dibuat bersamaan oleh permintaan lain
      return prisma.client.findFirst({ where: { branchId, name: { equals: n, mode: "insensitive" } }, select: { id: true, name: true } });
    }
  });
}

/** Akun pengguna aktif dengan email PIC ini. */
export async function resolvePicUser(email: string | null | undefined): Promise<string | null> {
  const e = (email || "").trim();
  if (!e) return null;
  const u = await withoutBranchScope(() =>
    prisma.user.findFirst({ where: { email: { equals: e, mode: "insensitive" }, isActive: true }, select: { id: true } })
  );
  return u?.id ?? null;
}

/** Perbarui clientId, nama klien (ejaan Daftar Klien), dan picUserId satu project. */
export async function syncProjectLinks(projectId: string): Promise<void> {
  await withoutBranchScope(async () => {
    const p = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, clientName: true, branchId: true, picEmail: true, clientId: true, picUserId: true },
    });
    if (!p) return;
    const client = await resolveClient(p.clientName, p.branchId);
    const picUserId = await resolvePicUser(p.picEmail);
    const data: { clientId?: string | null; clientName?: string; picUserId?: string | null } = {};
    if (client && client.id !== p.clientId) data.clientId = client.id;
    if (client && client.name !== p.clientName) data.clientName = client.name;
    if (picUserId !== p.picUserId) data.picUserId = picUserId;
    if (Object.keys(data).length) await prisma.project.update({ where: { id: p.id }, data });
  });
}

/** Tautkan semua project yang belum punya klien/PIC tertaut (dipakai setelah memuat data contoh). */
export async function syncAllProjectLinks(): Promise<number> {
  const rows = await withoutBranchScope(() =>
    prisma.project.findMany({
      where: { OR: [{ clientId: null }, { picUserId: null, picEmail: { not: null } }] },
      select: { id: true },
    })
  );
  for (const r of rows) await syncProjectLinks(r.id);
  return rows.length;
}
