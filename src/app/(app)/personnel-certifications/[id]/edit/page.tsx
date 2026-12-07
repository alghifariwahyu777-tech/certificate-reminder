import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { PersonnelCertificationForm } from "@/components/personnel/PersonnelCertificationForm";
import { PageBody } from "@/components/layout/PageBody";

export default async function EditPersonnelCertificationPage(context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const session = await getSession();

  const [certification, employees, categories, projects] = await Promise.all([
    prisma.personnelCertification.findFirst({ where: { id: params.id, deletedAt: null } }),
    prisma.employee.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    prisma.personnelCertificationCategory.findMany({ orderBy: { name: "asc" } }),
    prisma.project.findMany({ where: { deletedAt: null }, orderBy: { projectName: "asc" }, select: { id: true, projectName: true, projectNumber: true } }),
  ]);

  if (!certification) notFound();

  return (
    <>
      <Navbar
        title="Ubah Sertifikasi Personil"
        subtitle={certification.certificationName}
        adminName={session?.name || "Admin"}
        role={session?.role || "ADMIN"}
      />
      <PageBody width="form">
        <PersonnelCertificationForm
          employees={employees.map((e) => ({ id: e.id, name: e.name, position: e.position }))}
          categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          projects={projects.map((p) => ({ id: p.id, name: p.projectName, number: p.projectNumber }))}
          initialData={{
            id: certification.id,
            employeeId: certification.employeeId,
            categoryId: certification.categoryId,
            certificationName: certification.certificationName,
            certificationNumber: certification.certificationNumber || undefined,
            issuingBody: certification.issuingBody || undefined,
            issueDate: certification.issueDate?.toISOString() || undefined,
            validFrom: certification.validFrom?.toISOString() || undefined,
            expiryDate: certification.expiryDate?.toISOString() || undefined,
            isLifetime: certification.isLifetime,
            passStatus: certification.passStatus as "LULUS" | "TIDAK_LULUS",
            trainingType: certification.trainingType || undefined,
            cost: certification.cost !== null ? String(Number(certification.cost)) : undefined,
            invoiceNumber: certification.invoiceNumber || undefined,
            projectId: certification.projectId || undefined,
            portfolio: certification.portfolio || undefined,
            ccEmail: certification.ccEmail || undefined,
            notes: certification.notes || undefined,
            fileUrl: certification.fileUrl || undefined,
            driveFileId: certification.driveFileId || undefined,
            fileMimeType: certification.fileMimeType || undefined,
          }}
        />
      </PageBody>
    </>
  );
}
