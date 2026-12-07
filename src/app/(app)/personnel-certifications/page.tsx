import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { PersonnelCertificationListClient } from "@/components/personnel/PersonnelCertificationListClient";
import { PageBody } from "@/components/layout/PageBody";
import { can } from "@/lib/permissions";

export default async function PersonnelCertificationsPage() {
  const session = await getSession();
  const [certifications, categories] = await Promise.all([
    prisma.personnelCertification.findMany({
      where: { deletedAt: null },
      include: { employee: { include: { department: true } }, category: true },
      orderBy: { expiryDate: "asc" },
    }),
    prisma.personnelCertificationCategory.findMany({ orderBy: { name: "asc" } }),
  ]);

  return (
    <>
      <Navbar
        title="Sertifikasi Personil"
        subtitle="Brevet, sertifikat kompetensi, dan pelatihan personil beserta perpanjangannya"
        adminName={session?.name || "Admin"}
        role={session?.role || "ADMIN"}
      />
      <PageBody>
        <PersonnelCertificationListClient
          canManage={can(session?.role, "personnel")}
          categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          initialCertifications={certifications.map((c) => ({
            id: c.id,
            certificationName: c.certificationName,
            certificationNumber: c.certificationNumber,
            categoryId: c.categoryId,
            categoryName: c.category.name,
            employeeId: c.employeeId,
            employeeName: c.employee.name,
            departmentName: c.employee.department?.name || null,
            expiryDate: c.expiryDate?.toISOString() ?? null,
            isLifetime: c.isLifetime,
            passStatus: c.passStatus,
            renewalStatus: c.renewalStatus,
            renewedFromId: c.renewedFromId,
            issuingBody: c.issuingBody,
            fileUrl: c.fileUrl,
          }))}
        />
      </PageBody>
    </>
  );
}
