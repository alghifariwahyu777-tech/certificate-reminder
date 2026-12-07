import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { branchSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";
import { branchData, requireCentralAdmin } from "@/lib/branches";

export async function GET() {
  const auth = await requireArea("system");
  if ("error" in auth) return auth.error;
  return NextResponse.json({ branches: await prisma.branch.findMany({ orderBy: { code: "asc" } }) });
}

export async function POST(request: NextRequest) {
  const auth = await requireCentralAdmin();
  if ("error" in auth) return auth.error;
  const parsed = branchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const data = branchData(parsed.data);
  if (await prisma.branch.findUnique({ where: { code: data.code } })) return NextResponse.json({ message: `Kode cabang ${data.code} sudah dipakai.` }, { status: 409 });
  const branch = await prisma.branch.create({ data });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "CREATE", entityType: "Branch", entityId: branch.id, description: `Menambahkan cabang ${branch.code} (${branch.name}).` });
  return NextResponse.json({ branch }, { status: 201 });
}
