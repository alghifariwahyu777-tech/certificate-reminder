import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { getJakartaToday } from "@/lib/status";

/** PM (project) dan QHSE (alat) boleh mengatur alat yang dipakai di project. */
function canManage(role: string | undefined) {
  return can(role, "project") || can(role, "equipment");
}

const DAY_MS = 86_400_000;

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = await getSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  const project = await prisma.project.findFirst({ where: { id, deletedAt: null }, select: { id: true, targetEndDate: true, startDate: true } });
  if (!project) return NextResponse.json({ message: "Project tidak ditemukan." }, { status: 404 });

  const today = getJakartaToday().getTime();
  const [uses, all] = await Promise.all([
    prisma.projectEquipment.findMany({
      where: { projectId: id, equipment: { deletedAt: null } },
      include: { equipment: { select: { id: true, name: true, assetNumber: true, serialNumber: true, nextCalibrationDate: true, condition: true, pic: { select: { name: true } } } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.equipment.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true, assetNumber: true, serialNumber: true, nextCalibrationDate: true },
      orderBy: { name: "asc" },
      take: 3000,
    }),
  ]);
  const used = new Set(uses.map((u) => u.equipmentId));
  const items = uses.map((u) => {
    const next = u.equipment.nextCalibrationDate.getTime();
    const until = (u.endDate ?? project.targetEndDate).getTime();
    const warning =
      next < today
        ? { tone: "bad" as const, text: `Kalibrasi sudah habis ${Math.round((today - next) / DAY_MS)} hari lalu. Jangan dipakai sebelum dikalibrasi ulang.` }
        : next <= until
          ? { tone: "warn" as const, text: "Kalibrasi habis sebelum masa pakai di project ini selesai. Jadwalkan kalibrasi." }
          : null;
    return {
      id: u.id,
      equipmentId: u.equipmentId,
      name: u.equipment.name,
      code: u.equipment.assetNumber || u.equipment.serialNumber || "",
      pic: u.equipment.pic?.name ?? "",
      condition: u.equipment.condition,
      nextCalibrationDate: u.equipment.nextCalibrationDate.toISOString(),
      startDate: u.startDate?.toISOString() ?? null,
      endDate: u.endDate?.toISOString() ?? null,
      notes: u.notes,
      warning,
    };
  });
  return NextResponse.json({
    items,
    canManage: canManage(session.role),
    available: all
      .filter((e) => !used.has(e.id))
      .map((e) => ({ id: e.id, label: `${e.name}${e.assetNumber || e.serialNumber ? ` (${e.assetNumber || e.serialNumber})` : ""}`, expired: e.nextCalibrationDate.getTime() < today })),
  });
}

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = await getSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (!canManage(session.role)) return NextResponse.json({ message: "Hanya PM, QHSE, atau Administrator yang dapat mengatur alat project." }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { equipmentId?: string; startDate?: string; endDate?: string; notes?: string } | null;
  if (!body?.equipmentId) return NextResponse.json({ message: "Pilih alat terlebih dahulu." }, { status: 400 });
  const [project, eq] = await Promise.all([
    prisma.project.findFirst({ where: { id, deletedAt: null }, select: { id: true, projectName: true } }),
    prisma.equipment.findFirst({ where: { id: body.equipmentId, deletedAt: null }, select: { id: true, name: true } }),
  ]);
  if (!project) return NextResponse.json({ message: "Project tidak ditemukan." }, { status: 404 });
  if (!eq) return NextResponse.json({ message: "Alat tidak ditemukan di cabang ini." }, { status: 404 });
  const start = body.startDate ? new Date(body.startDate) : null;
  const end = body.endDate ? new Date(body.endDate) : null;
  if ((start && isNaN(start.getTime())) || (end && isNaN(end.getTime()))) return NextResponse.json({ message: "Tanggal tidak valid." }, { status: 400 });
  if (start && end && end < start) return NextResponse.json({ message: "Tanggal selesai tidak boleh sebelum tanggal mulai." }, { status: 400 });
  const exists = await prisma.projectEquipment.findFirst({ where: { projectId: id, equipmentId: eq.id } });
  if (exists) return NextResponse.json({ message: "Alat ini sudah tercatat di project ini." }, { status: 409 });
  const row = await prisma.projectEquipment.create({
    data: { projectId: id, equipmentId: eq.id, startDate: start, endDate: end, notes: body.notes?.slice(0, 300) || null, createdBy: session.name },
  });
  await logAudit({
    userId: session.userId,
    userName: session.name,
    action: "CREATE",
    entityType: "Project",
    entityId: id,
    description: `Menambahkan alat "${eq.name}" ke project "${project.projectName}".`,
  });
  return NextResponse.json({ id: row.id }, { status: 201 });
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = await getSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (!canManage(session.role)) return NextResponse.json({ message: "Hanya PM, QHSE, atau Administrator yang dapat mengatur alat project." }, { status: 403 });
  const useId = req.nextUrl.searchParams.get("use") || "";
  const row = await prisma.projectEquipment.findFirst({ where: { id: useId, projectId: id }, include: { equipment: { select: { name: true } }, project: { select: { projectName: true } } } });
  if (!row) return NextResponse.json({ message: "Data tidak ditemukan." }, { status: 404 });
  await prisma.projectEquipment.delete({ where: { id: row.id } });
  await logAudit({
    userId: session.userId,
    userName: session.name,
    action: "DELETE",
    entityType: "Project",
    entityId: id,
    description: `Melepas alat "${row.equipment.name}" dari project "${row.project.projectName}".`,
  });
  return NextResponse.json({ success: true });
}
