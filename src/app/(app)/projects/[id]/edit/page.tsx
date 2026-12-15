import { redirect, notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { ProjectForm } from "@/components/project/ProjectForm";
import { PageBody } from "@/components/layout/PageBody";
import { can } from "@/lib/permissions";

export default async function EditProjectPage(context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const session = await getSession();
  if (!session) redirect("/login");
  if (!can(session.role, "project")) redirect(`/projects/${params.id}`);

  const [project, categories] = await Promise.all([
    prisma.project.findFirst({ where: { id: params.id, deletedAt: null } }),
    prisma.projectCategory.findMany({ orderBy: { name: "asc" } }),
  ]);
  if (!project) notFound();

  return (
    <>
      <Navbar title="Ubah Project" subtitle={project.projectName} adminName={session.name} role={session.role} />
      <PageBody width="form">
        <ProjectForm
          usePackages={project.usePackages}
          categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          initialData={{
            id: project.id,
            projectNumber: project.projectNumber,
            projectName: project.projectName,
            categoryId: project.categoryId,
            clientName: project.clientName,
            pic: project.pic,
            picEmail: project.picEmail || "",
            ccEmail: project.ccEmail || "",
            contractValue: project.contractValue?.toString() || "",
            startDate: project.startDate?.toISOString() || "",
            targetEndDate: project.targetEndDate.toISOString(),
            actualEndDate: project.actualEndDate?.toISOString() || "",
            status: project.status as "ONGOING" | "COMPLETED" | "CANCELLED",
            simpleTracking: project.simpleTracking,
            division: project.division || "",
            description: project.description || "",
            notes: project.notes || "",
            province: project.province || "",
            latitude: project.latitude?.toString() ?? "",
            longitude: project.longitude?.toString() ?? "",
            fileUrl: project.fileUrl,
            driveFileId: project.driveFileId,
            fileMimeType: project.fileMimeType,
          }}
        />
      </PageBody>
    </>
  );
}
