import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { PageBody } from "@/components/layout/PageBody";
import { can, canWriteAnything } from "@/lib/permissions";
import { getJakartaToday } from "@/lib/status";
import { Development } from "@/components/hr/Development";

export default async function DevelopmentPage({ searchParams }: { searchParams: Promise<{ tab?: string; tahun?: string }> }) {
  const sp = await searchParams;
  const session = await getSession();
  const today = getJakartaToday();
  const year = Number(sp.tahun) || today.getUTCFullYear();
  const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  const [requests, employees, categories, projects, coachings, mcus, budgets, certs] = await Promise.all([
    prisma.trainingRequest.findMany({ orderBy: { createdAt: "desc" }, take: 200, include: { participants: { include: { employee: { select: { name: true, employeeType: true } } } }, project: { select: { projectName: true } } } }),
    prisma.employee.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, employeeType: true, position: true, field: true, structuralRole: true, joinDate: true } }),
    prisma.personnelCertificationCategory.findMany({ orderBy: { name: "asc" } }),
    prisma.project.findMany({ where: { deletedAt: null, status: "ONGOING" }, orderBy: { projectName: "asc" }, select: { id: true, projectName: true, projectNumber: true } }),
    prisma.employeeCoaching.findMany({ where: { year }, orderBy: { coachingDate: "desc" } }),
    prisma.employeeMcu.findMany({ orderBy: [{ year: "desc" }, { mcuDate: "desc" }], take: 400, include: { employee: { select: { name: true, employeeType: true } } } }),
    prisma.trainingBudget.findMany({ orderBy: { year: "desc" } }),
    prisma.personnelCertification.findMany({ where: { deletedAt: null, issueDate: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } }, select: { id: true, certificationName: true, trainingType: true, cost: true, issueDate: true, employee: { select: { name: true, employeeType: true } } } }),
  ]);
  return (
    <>
      <Navbar title="Pengembangan Pegawai" subtitle="Pengajuan pelatihan, coaching triwulan, MCU, dan anggaran pelatihan" adminName={session?.name || "Admin"} role={session?.role || "ADMIN"} />
      <PageBody>
        <Development
          initialTab={(["pelatihan", "coaching", "mcu", "anggaran"].includes(sp.tab || "") ? sp.tab : "pelatihan") as "pelatihan"}
          year={year}
          canManage={can(session?.role, "personnel")}
          canRequest={canWriteAnything(session?.role)}
          employees={employees.map((e) => ({ ...e, joinDate: iso(e.joinDate) }))}
          categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          projects={projects.map((p) => ({ id: p.id, name: p.projectName, number: p.projectNumber }))}
          requests={requests.map((r) => ({
            id: r.id, requestType: r.requestType, trainingName: r.trainingName, trainingType: r.trainingType, businessIssue: r.businessIssue, neededBy: iso(r.neededBy), quota: r.quota,
            estimatedCost: r.estimatedCost === null ? null : Number(r.estimatedCost), proposedVendor: r.proposedVendor, projectId: r.projectId, projectName: r.project?.projectName ?? null, portfolio: r.portfolio,
            requiresAgreement: r.requiresAgreement, status: r.status, startDate: iso(r.startDate), endDate: iso(r.endDate), vendor: r.vendor, location: r.location, method: r.method,
            cost: r.cost === null ? null : Number(r.cost), invoiceNumber: r.invoiceNumber, validityMonths: r.validityMonths, categoryId: r.categoryId, hcNote: r.hcNote, requestedBy: r.requestedBy, createdAt: iso(r.createdAt)!,
            participants: r.participants.map((p) => ({ id: p.id, employeeId: p.employeeId, name: p.employee.name, employeeType: p.employee.employeeType, result: p.result, certificateNumber: p.certificateNumber, certFileUrl: p.certFileUrl, agreementNumber: p.agreementNumber, agreementFileUrl: p.agreementFileUrl, certificationId: p.certificationId })),
          }))}
          coachings={coachings.map((c) => ({ id: c.id, employeeId: c.employeeId, quarter: c.quarter, date: iso(c.coachingDate)!, coach: c.coach, topic: c.topic, fileUrl: c.fileUrl }))}
          mcus={mcus.map((m) => ({ id: m.id, employeeId: m.employeeId, name: m.employee.name, employeeType: m.employee.employeeType, year: m.year, date: iso(m.mcuDate), packageName: m.packageName, result: m.result, paymentStatus: m.paymentStatus, budgetSource: m.budgetSource, invoiceAmount: m.invoiceAmount === null ? null : Number(m.invoiceAmount), letterNumber: m.letterNumber, fileUrl: m.fileUrl }))}
          budgets={sumBudgetsPerYear(budgets)}
          realization={certs.map((c) => ({ id: c.id, name: c.certificationName, type: c.trainingType, cost: c.cost === null ? 0 : Number(c.cost), date: iso(c.issueDate)!, employee: c.employee.name, employeeType: c.employee.employeeType }))}
          today={iso(today)!}
        />
      </PageBody>
    </>
  );
}

/** Anggaran disimpan per cabang; pengguna pusat yang melihat semua cabang mendapat jumlahnya per tahun. */
function sumBudgetsPerYear(rows: { year: number; amount: unknown; targetBrevet: number | null; targetTraining: number | null; notes: string | null }[]) {
  const byYear = new Map<number, { year: number; amount: number; targetBrevet: number | null; targetTraining: number | null; notes: string | null }>();
  for (const b of rows) {
    const cur = byYear.get(b.year);
    if (!cur) byYear.set(b.year, { year: b.year, amount: Number(b.amount), targetBrevet: b.targetBrevet, targetTraining: b.targetTraining, notes: b.notes });
    else byYear.set(b.year, { year: b.year, amount: cur.amount + Number(b.amount), targetBrevet: (cur.targetBrevet ?? 0) + (b.targetBrevet ?? 0), targetTraining: (cur.targetTraining ?? 0) + (b.targetTraining ?? 0), notes: "Jumlah seluruh cabang" });
  }
  return [...byYear.values()];
}
