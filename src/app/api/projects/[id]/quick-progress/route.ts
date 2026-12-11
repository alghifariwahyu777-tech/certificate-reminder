import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { projectDenied, requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { getJakartaToday } from "@/lib/status";

const schema = z.object({
  actualPercent: z.number().min(0, "Progres minimal 0%").max(100, "Progres maksimal 100%"),
  summary: z.string().max(1000, "Catatan maksimal 1000 karakter").optional(),
});

/**
 * Progres cepat untuk project sederhana: satu angka persen hari ini.
 * 100% sekaligus menandai project selesai dengan tanggal selesai hari ini.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("project");
  if ("error" in auth) return auth.error;
  const project = await prisma.project.findFirst({ where: { id, deletedAt: null } });
  if (!project) return NextResponse.json({ message: "Project tidak ditemukan." }, { status: 404 });
  const denied = projectDenied(auth.session, project, "project");
  if (denied) return denied;
  if (project.status !== "ONGOING") return NextResponse.json({ message: "Project ini sudah tidak berjalan." }, { status: 400 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const pct = Math.round(parsed.data.actualPercent * 10) / 10;
  const today = getJakartaToday();
  const done = pct >= 100;

  await prisma.$transaction([
    // satu laporan per hari: angka terbaru hari ini menggantikan yang lama
    prisma.projectProgressReport.deleteMany({ where: { projectId: id, reportDate: today, source: "MANUAL" } }),
    prisma.projectProgressReport.create({
      data: { projectId: id, reportDate: today, actualPercent: pct, summary: parsed.data.summary?.trim() || null, createdBy: auth.session.name },
    }),
    ...(done ? [prisma.project.update({ where: { id }, data: { status: "COMPLETED", actualEndDate: today } })] : []),
  ]);
  await logAudit({
    userId: auth.session.userId,
    userName: auth.session.name,
    action: "UPDATE",
    entityType: "Project",
    entityId: id,
    description: done ? `Menandai project "${project.projectName}" selesai.` : `Memperbarui progres project "${project.projectName}" menjadi ${pct}%.`,
  });
  return NextResponse.json({ ok: true, completed: done });
}
