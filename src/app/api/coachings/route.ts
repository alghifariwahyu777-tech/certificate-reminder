import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

const schema = z.object({
  employeeId: z.string().min(1, "Pilih pegawai"),
  coachingDate: z.string().min(1, "Tanggal wajib diisi"),
  coach: z.string().max(120).optional().nullable(),
  topic: z.string().max(300).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  fileUrl: z.string().optional().nullable(),
  driveFileId: z.string().optional().nullable(),
  fileMimeType: z.string().optional().nullable(),
});

/** Catat coaching; tahun dan triwulan diambil dari tanggalnya (sumber: HC Hub sheet Coaching). */
export async function POST(request: NextRequest) {
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const d = parsed.data;
  const at = new Date(d.coachingDate);
  const emp = await prisma.employee.findUnique({ where: { id: d.employeeId } });
  if (!emp) return NextResponse.json({ message: "Pegawai tidak ditemukan." }, { status: 404 });
  const c = await prisma.employeeCoaching.create({ data: { employeeId: d.employeeId, coachingDate: at, year: at.getUTCFullYear(), quarter: Math.floor(at.getUTCMonth() / 3) + 1, coach: d.coach || null, topic: d.topic || null, notes: d.notes || null, fileUrl: d.fileUrl || null, driveFileId: d.driveFileId || null, fileMimeType: d.fileMimeType || null, createdBy: auth.session.name } });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "CREATE", entityType: "Employee", entityId: emp.id, description: `Mencatat coaching triwulan ${c.quarter} ${c.year} untuk "${emp.name}".` });
  return NextResponse.json({ coaching: c }, { status: 201 });
}
