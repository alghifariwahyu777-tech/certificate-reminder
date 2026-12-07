import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";

export async function DELETE(_r: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  await prisma.employeeCoaching.delete({ where: { id } }).catch(() => null);
  return NextResponse.json({ success: true });
}
