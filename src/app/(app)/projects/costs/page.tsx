import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { PageBody } from "@/components/layout/PageBody";
import { can } from "@/lib/permissions";
import { getCoaOptions } from "@/lib/coa";
import { CostDocuments, type CostDoc } from "@/components/project/CostDocuments";

export default async function CostDocumentsPage() {
  const session = await getSession();
  const [coa, docs, projects, employees, settings] = await Promise.all([
    getCoaOptions(),
    prisma.costDocument.findMany({
      orderBy: { docDate: "desc" },
      take: 400,
      include: { lines: { include: { project: { select: { projectName: true } }, account: { select: { name: true } }, employee: { select: { name: true } } } } },
    }),
    prisma.project.findMany({ where: { deletedAt: null, status: "ONGOING" }, orderBy: { projectName: "asc" }, select: { id: true, projectName: true, projectNumber: true } }),
    prisma.employee.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, employeeType: true } }),
    prisma.appSettings.findUnique({ where: { id: "default" } }),
  ]);
  const iso = (d: Date | null) => (d ? d.toISOString() : null);
  const data: CostDoc[] = docs.map((d) => ({
    id: d.id,
    type: d.type as CostDoc["type"],
    number: d.number,
    docDate: d.docDate.toISOString(),
    period: d.period,
    vendor: d.vendor,
    amount: d.amount === null ? null : Number(d.amount),
    requester: d.requester,
    status: d.status,
    settledAt: iso(d.settledAt),
    cancelReason: d.cancelReason,
    notes: d.notes,
    fileUrl: d.fileUrl,
    createdBy: d.createdBy,
    lines: d.lines.map((l) => ({ id: l.id, projectId: l.projectId, projectName: l.project?.projectName ?? null, costCenter: l.costCenter, accountCode: l.accountCode, accountName: l.account.name, amount: Number(l.amount), description: l.description, employeeId: l.employeeId, employeeName: l.employee?.name ?? null })),
  }));
  return (
    <>
      <Navbar title="Realisasi Biaya" subtitle="Dokumen UMK, PR, vendor, payroll PTT, dan SPPD; biaya otomatis masuk ke project" adminName={session?.name || "Admin"} role={session?.role || "ADMIN"} />
      <PageBody>
        <CostDocuments
          docs={data}
          canManage={can(session?.role, "projectCost")}
          options={{
            projects: projects.map((p) => ({ id: p.id, name: p.projectName, number: p.projectNumber })),
            employees: employees.map((e) => ({ id: e.id, name: e.name, type: e.employeeType })),
            accounts: coa.accounts,
            centers: coa.centers,
            umkMax: Number(settings?.umkMaxAmount ?? 25000000),
            umkPerWeek: settings?.umkPerWeek ?? 2,
          }}
        />
      </PageBody>
    </>
  );
}
