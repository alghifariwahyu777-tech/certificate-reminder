import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { branchSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";
import { branchData, requireCentralAdmin } from "@/lib/branches";
import { withoutBranchScope } from "@/lib/branch-scope";

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireCentralAdmin();
  if ("error" in auth) return auth.error;
  const parsed = branchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const data = branchData(parsed.data);
  const dup = await prisma.branch.findUnique({ where: { code: data.code } });
  if (dup && dup.id !== id) return NextResponse.json({ message: `Kode cabang ${data.code} sudah dipakai.` }, { status: 409 });
  const branch = await prisma.branch.update({ where: { id }, data });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "Branch", entityId: id, description: `Mengubah cabang ${branch.code} (${branch.name}${branch.isActive ? "" : ", nonaktif"}).` });
  return NextResponse.json({ branch });
}

/** Cabang hanya bisa dihapus bila belum punya data dan pengguna; selain itu cukup dinonaktifkan. */
export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireCentralAdmin();
  if ("error" in auth) return auth.error;
  const branch = await prisma.branch.findUnique({ where: { id } });
  if (!branch) return NextResponse.json({ message: "Cabang tidak ditemukan." }, { status: 404 });
  const counts = await withoutBranchScope(() =>
    Promise.all([
      prisma.user.count({ where: { branchId: id } }),
      prisma.employee.count({ where: { branchId: id } }),
      prisma.project.count({ where: { branchId: id } }),
      prisma.equipment.count({ where: { branchId: id } }),
      prisma.certificate.count({ where: { branchId: id } }),
      prisma.costDocument.count({ where: { branchId: id } }),
    ])
  );
  if (counts.some((n) => n > 0)) return NextResponse.json({ message: "Cabang ini sudah punya pengguna atau data. Nonaktifkan saja agar riwayatnya tetap tersimpan." }, { status: 409 });
  await prisma.branch.delete({ where: { id } });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "DELETE", entityType: "Branch", entityId: id, description: `Menghapus cabang ${branch.code} (${branch.name}).` });
  return NextResponse.json({ ok: true });
}
