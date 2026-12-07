import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { requireCentralAdmin } from "@/lib/branches";
import { withoutBranchScope } from "@/lib/branch-scope";

/** Masukkan semua data yang belum punya cabang ke cabang ini (Admin pusat). */
export async function POST(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireCentralAdmin();
  if ("error" in auth) return auth.error;
  const branch = await prisma.branch.findUnique({ where: { id } });
  if (!branch) return NextResponse.json({ message: "Cabang tidak ditemukan." }, { status: 404 });
  const data = { branchId: id };
  const where = { branchId: null };
  const counts = await withoutBranchScope(() =>
    prisma.$transaction([
      prisma.employee.updateMany({ where, data }),
      prisma.project.updateMany({ where, data }),
      prisma.equipment.updateMany({ where, data }),
      prisma.certificate.updateMany({ where, data }),
      prisma.costDocument.updateMany({ where, data }),
      prisma.trainingRequest.updateMany({ where, data }),
    ])
  );
  const total = counts.reduce((s, c) => s + c.count, 0);
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "Branch", entityId: id, description: `Memasukkan ${total} data tanpa cabang ke ${branch.name}.` });
  return NextResponse.json({ moved: total });
}
