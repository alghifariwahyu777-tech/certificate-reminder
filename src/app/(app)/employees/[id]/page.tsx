import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { PageBody } from "@/components/layout/PageBody";
import { can } from "@/lib/permissions";
import { getEmployeeOptions, toFormValue } from "@/lib/hr-queries";
import { getHrSettings } from "@/lib/hr";
import { getJakartaToday } from "@/lib/status";
import { EmployeeDetail } from "@/components/hr/EmployeeDetail";
import { canSeePrivate, canSeeWage, maskPrivate } from "@/lib/privacy";

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

export default async function EmployeeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  const e = await prisma.employee.findUnique({
    where: { id },
    include: {
      department: { select: { name: true } },
      project: { select: { projectName: true } },
      contracts: { include: { project: { select: { projectName: true } } } },
      terminations: { orderBy: { effectiveDate: "desc" } },
      assessments: { orderBy: { expiryDate: "desc" } },
      coachings: { orderBy: { coachingDate: "desc" }, take: 12 },
      mcus: { orderBy: [{ year: "desc" }], take: 10 },
      compensations: { select: { contractId: true, rounded: true, status: true, bastNumber: true } },
      certifications: { where: { deletedAt: null }, include: { category: { select: { name: true } } }, orderBy: { expiryDate: "asc" } },
      assignments: { include: { project: { select: { projectName: true, projectNumber: true, startDate: true, targetEndDate: true, status: true, deletedAt: true } } } },
    },
  });
  if (!e) notFound();
  const [options, hr] = await Promise.all([getEmployeeOptions(), getHrSettings()]);
  const today = getJakartaToday();
  const wage = canSeeWage(session?.role);
  const num = (v: unknown) => (!wage || v === null || v === undefined ? null : Number(v));
  const data = {
    // NIK/NPWP/rekening tidak pernah dikirim utuh ke halaman (lihat lib/privacy.ts)
    form: { ...toFormValue(e), nik: "", npwp: "", bankAccount: "" },
    privateMask: maskPrivate(e, session?.role),
    canReveal: canSeePrivate(session?.role),
    canSeeWage: wage,
    departmentName: e.department?.name ?? null,
    projectName: e.project?.projectName ?? null,
    warnDays: hr.warnDays,
    contracts: e.contracts.map((c) => ({
      id: c.id,
      contractType: c.contractType as "AWAL" | "PERPANJANGAN" | "AMANDEMEN",
      parentId: c.parentId,
      amendmentNo: c.amendmentNo,
      contractNumber: c.contractNumber,
      issueDate: iso(c.issueDate)!,
      startDate: iso(c.startDate)!,
      endDate: iso(c.endDate)!,
      projectId: c.projectId,
      projectName: c.project?.projectName ?? null,
      position: c.position,
      basicWage: num(c.basicWage),
      attendanceAllowance: num(c.attendanceAllowance),
      absenceDeduction: num(c.absenceDeduction),
      otherAllowances: wage && c.otherAllowances ? (JSON.parse(c.otherAllowances) as { name: string; amount: number }[]) : [],
      notes: c.notes,
      fileUrl: c.fileUrl,
      driveFileId: c.driveFileId,
      fileMimeType: c.fileMimeType,
    })),
    terminations: e.terminations.map((t) => ({ id: t.id, type: t.type, submittedDate: iso(t.submittedDate)!, effectiveDate: iso(t.effectiveDate)!, reason: t.reason, letterComplete: t.letterComplete, status: t.status, fileUrl: t.fileUrl, driveFileId: t.driveFileId, fileMimeType: t.fileMimeType })),
    coachings: e.coachings.map((c) => ({ id: c.id, year: c.year, quarter: c.quarter, date: iso(c.coachingDate)!, coach: c.coach, topic: c.topic })),
    mcus: e.mcus.map((m) => ({ id: m.id, year: m.year, date: iso(m.mcuDate), packageName: m.packageName, result: m.result })),
    compensations: e.compensations.map((k) => ({ contractId: k.contractId, rounded: num(k.rounded), status: k.status, bastNumber: k.bastNumber })),
    assessments: e.assessments.map((a) => ({ id: a.id, assessmentDate: iso(a.assessmentDate)!, expiryDate: iso(a.expiryDate)!, result: a.result, institution: a.institution, fileUrl: a.fileUrl })),
    certifications: e.certifications.map((c) => ({ id: c.id, name: c.certificationName, category: c.category.name, number: c.certificationNumber, expiryDate: iso(c.expiryDate), isLifetime: c.isLifetime, passStatus: c.passStatus, renewalStatus: c.renewalStatus })),
    assignments: e.assignments
      .filter((a) => !a.project.deletedAt)
      .map((a) => {
        const end = a.endDate ?? a.project.targetEndDate;
        return { projectId: a.projectId, projectName: a.project.projectName, projectNumber: a.project.projectNumber, role: a.role, start: iso(a.startDate ?? a.project.startDate), end: iso(end), ongoing: a.project.status === "ONGOING" && end >= today };
      })
      .sort((a, b) => Number(b.ongoing) - Number(a.ongoing) || String(b.end).localeCompare(String(a.end))),
  };
  return (
    <>
      <Navbar title="Detail Pegawai" subtitle={e.name} adminName={session?.name || "Admin"} role={session?.role || "ADMIN"} />
      <PageBody>
        <EmployeeDetail data={data} options={options} canManage={can(session?.role, "personnel")} />
      </PageBody>
    </>
  );
}
