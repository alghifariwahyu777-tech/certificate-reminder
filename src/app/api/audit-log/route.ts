import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { viewedBranchId } from "@/lib/branches";

export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search")?.trim() || "";
  const action = searchParams.get("action") || "";
  const entityType = searchParams.get("entityType") || "";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize") || "20", 10)));

  const where: Prisma.AuditLogWhereInput = {};
  if (search) {
    where.OR = [
      { userName: { contains: search } },
      { description: { contains: search } },
    ];
  }
  if (action) where.action = action;
  if (entityType) where.entityType = entityType;
  // Admin cabang hanya melihat aktivitas pengguna cabangnya
  const mine = await viewedBranchId(auth.session.userId); // cabang pengguna, atau cabang pilihan pengguna pusat
  if (mine) {
    const users = await prisma.user.findMany({ where: { branchId: mine }, select: { id: true } });
    where.userId = { in: users.map((u) => u.id) };
  }

  const [total, logs] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return NextResponse.json({
    logs,
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  });
}
