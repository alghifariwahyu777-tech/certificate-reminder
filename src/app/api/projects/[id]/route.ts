import { syncProjectLinks } from "@/lib/project-links";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withoutBranchScope } from "@/lib/branch-scope";
import { getSession, projectDenied, requireAdmin, requireArea } from "@/lib/auth";
import { projectSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const session = await getSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  const project = await prisma.project.findFirst({
    where: { id: params.id, deletedAt: null },
    include: { category: true, addenda: { orderBy: { createdAt: "desc" } } },
  });
  if (!project) return NextResponse.json({ message: "Project tidak ditemukan." }, { status: 404 });

  return NextResponse.json({ project });
}

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const auth = await requireArea("project");
  if ("error" in auth) return auth.error;

  const project = await prisma.project.findFirst({ where: { id: params.id, deletedAt: null } });
  if (!project) return NextResponse.json({ message: "Project tidak ditemukan." }, { status: 404 });
  const denied = projectDenied(auth.session, project, "project");
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const parsed = projectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { message: parsed.error.errors[0]?.message || "Data tidak valid." },
      { status: 400 }
    );
  }

  if (parsed.data.projectNumber !== project.projectNumber) {
    const duplicate = await withoutBranchScope(() => prisma.project.findUnique({ where: { projectNumber: parsed.data.projectNumber } }));
    if (duplicate) {
      return NextResponse.json({ message: "Nomor project ini sudah dipakai." }, { status: 409 });
    }
  }

  const updated = await prisma.project.update({
    where: { id: params.id },
    data: {
      projectNumber: parsed.data.projectNumber,
      projectName: parsed.data.projectName,
      categoryId: parsed.data.categoryId,
      clientName: parsed.data.clientName,
      pic: parsed.data.pic,
      picEmail: parsed.data.picEmail || null,
      ccEmail: parsed.data.ccEmail || null,
      // with paket pekerjaan these three are the totals of the packages, kept by the package routes
      ...(project.usePackages
        ? {}
        : {
            contractValue: parsed.data.contractValue || null,
            startDate: parsed.data.startDate ? new Date(parsed.data.startDate) : null,
            targetEndDate: new Date(parsed.data.targetEndDate),
          }),
      actualEndDate: parsed.data.actualEndDate ? new Date(parsed.data.actualEndDate) : null,
      status: parsed.data.status,
      // paket pekerjaan selalu memakai jadwal kegiatan, jadi tidak bisa sederhana
      ...(parsed.data.division !== undefined ? { division: parsed.data.division || null } : {}),
      ...(parsed.data.simpleTracking !== undefined ? { simpleTracking: project.usePackages ? false : parsed.data.simpleTracking } : {}),
      description: parsed.data.description || null,
      notes: parsed.data.notes || null,
      province: parsed.data.province || null,
      latitude: parsed.data.latitude ? Number(parsed.data.latitude) : null,
      longitude: parsed.data.longitude ? Number(parsed.data.longitude) : null,
      ...(parsed.data.fileUrl
        ? {
            fileUrl: parsed.data.fileUrl,
            driveFileId: parsed.data.driveFileId || null,
            fileMimeType: parsed.data.fileMimeType || null,
          }
        : {}),
    },
    include: { category: true },
  });

  // klien baru otomatis masuk Daftar Klien; PIC ditautkan ke akun pengguna lewat email
  await syncProjectLinks(updated.id);

  await logAudit({
    userId: auth.session.userId,
    userName: auth.session.name,
    action: "UPDATE",
    entityType: "Project",
    entityId: updated.id,
    description: `Mengubah data project "${updated.projectName}" (${updated.projectNumber}).`,
  });

  return NextResponse.json({ project: updated });
}

export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const project = await prisma.project.findFirst({ where: { id: params.id, deletedAt: null } });
  if (!project) return NextResponse.json({ message: "Project tidak ditemukan." }, { status: 404 });

  await prisma.project.update({ where: { id: params.id }, data: { deletedAt: new Date() } });

  await logAudit({
    userId: auth.session.userId,
    userName: auth.session.name,
    action: "DELETE",
    entityType: "Project",
    entityId: project.id,
    description: `Memindahkan project "${project.projectName}" (${project.projectNumber}) ke Trash.`,
  });

  return NextResponse.json({ success: true });
}

/** Attach, replace or remove only the contract document (from the "Dokumen kontrak" card). */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const auth = await requireArea("project");
  if ("error" in auth) return auth.error;
  const project = await prisma.project.findFirst({ where: { id: params.id, deletedAt: null } });
  if (!project) return NextResponse.json({ message: "Project tidak ditemukan." }, { status: 404 });
  const denied = projectDenied(auth.session, project, "project");
  if (denied) return denied;

  const body = (await request.json().catch(() => null)) as { fileUrl?: string | null; driveFileId?: string | null; fileMimeType?: string | null } | null;
  if (!body || !("fileUrl" in body)) return NextResponse.json({ message: "Data tidak valid." }, { status: 400 });
  const fileUrl = body.fileUrl || null;
  if (fileUrl && !fileUrl.startsWith("/api/files/")) return NextResponse.json({ message: "Dokumen tidak valid." }, { status: 400 });

  await prisma.project.update({
    where: { id: params.id },
    data: { fileUrl, driveFileId: fileUrl ? body.driveFileId || null : null, fileMimeType: fileUrl ? body.fileMimeType || null : null },
  });
  await logAudit({
    userId: auth.session.userId,
    userName: auth.session.name,
    action: "UPDATE",
    entityType: "Project",
    entityId: project.id,
    description: `${fileUrl ? (project.fileUrl ? "Mengganti" : "Mengunggah") : "Menghapus"} dokumen kontrak project "${project.projectName}" (${project.projectNumber}).`,
  });
  return NextResponse.json({ success: true });
}
