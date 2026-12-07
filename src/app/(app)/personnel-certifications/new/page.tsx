import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { PersonnelCertificationForm } from "@/components/personnel/PersonnelCertificationForm";
import { PageBody } from "@/components/layout/PageBody";

export default async function NewPersonnelCertificationPage({ searchParams }: { searchParams: Promise<{ employeeId?: string }> }) {
  const { employeeId } = await searchParams;
  const session = await getSession();
  const [employees, categories, projects] = await Promise.all([
    prisma.employee.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    prisma.personnelCertificationCategory.findMany({ orderBy: { name: "asc" } }),
    prisma.project.findMany({ where: { deletedAt: null }, orderBy: { projectName: "asc" }, select: { id: true, projectName: true, projectNumber: true } }),
  ]);

  return (
    <>
      <Navbar
        title="Tambah Sertifikasi Personil"
        subtitle="Catat sertifikasi baru milik personil"
        adminName={session?.name || "Admin"}
        role={session?.role || "ADMIN"}
      />
      <PageBody width="form">
        <PersonnelCertificationForm
          employees={employees.map((e) => ({ id: e.id, name: e.name, position: e.position }))}
          categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          projects={projects.map((p) => ({ id: p.id, name: p.projectName, number: p.projectNumber }))}
          defaultEmployeeId={employeeId}
        />
      </PageBody>
    </>
  );
}
