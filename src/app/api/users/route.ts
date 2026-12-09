import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin, hashPassword } from "@/lib/auth";
import { createUserSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";
import { userBranchId, viewedBranchId } from "@/lib/branches";

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  // Admin cabang hanya melihat pengguna cabangnya
  const viewing = await viewedBranchId(auth.session.userId);
  const users = await prisma.user.findMany({
    where: viewing ? { branchId: viewing } : undefined,
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true, branchId: true },
  });

  return NextResponse.json({ users });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const body = await request.json().catch(() => null);
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { message: parsed.error.errors[0]?.message || "Data tidak valid." },
      { status: 400 }
    );
  }

  const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (existing) {
    return NextResponse.json({ message: "Email ini sudah terdaftar." }, { status: 409 });
  }

  // Admin cabang hanya dapat membuat pengguna untuk cabangnya sendiri
  const mine = await userBranchId(auth.session.userId);
  const branchId = mine || parsed.data.branchId || null;
  if (branchId && !(await prisma.branch.findUnique({ where: { id: branchId } }))) {
    return NextResponse.json({ message: "Cabang tidak ditemukan." }, { status: 400 });
  }
  const passwordHash = await hashPassword(parsed.data.password);
  const user = await prisma.user.create({
    data: {
      name: parsed.data.name,
      email: parsed.data.email,
      password: passwordHash,
      role: parsed.data.role,
      branchId,
    },
    select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true, branchId: true },
  });

  await logAudit({
    userId: auth.session.userId,
    userName: auth.session.name,
    action: "CREATE",
    entityType: "User",
    entityId: user.id,
    description: `Menambahkan pengguna "${user.name}" (${user.email}) dengan role ${user.role}.`,
  });

  return NextResponse.json({ user }, { status: 201 });
}
