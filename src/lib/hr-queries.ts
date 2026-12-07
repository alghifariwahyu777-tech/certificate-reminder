import { prisma } from "@/lib/prisma";
import { currentPeriod, getHrSettings } from "@/lib/hr";
import { getCompensationCandidates } from "@/lib/compensation";
import { expiryLevel, hasContract, needsAssessment, type ExpiryLevel } from "@/lib/hr-shared";
import type { EmployeeFormValue, Options } from "@/components/hr/EmployeeForm";

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");

export async function getEmployeeOptions(): Promise<Options> {
  const [departments, projects, employees] = await Promise.all([
    prisma.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.project.findMany({ where: { deletedAt: null, status: "ONGOING" }, orderBy: { projectName: "asc" }, select: { id: true, projectName: true, projectNumber: true } }),
    prisma.employee.findMany({ select: { field: true, portfolio: true, workUnit: true, workLocation: true } }),
  ]);
  const uniq = (k: "field" | "portfolio" | "workUnit" | "workLocation") => Array.from(new Set(employees.map((e) => e[k]).filter((v): v is string => !!v))).sort();
  return {
    departments,
    projects: projects.map((p) => ({ id: p.id, name: p.projectName, number: p.projectNumber })),
    suggestions: { field: uniq("field"), portfolio: uniq("portfolio"), workUnit: uniq("workUnit"), workLocation: uniq("workLocation") },
  };
}

export type EmployeeRow = {
  id: string;
  name: string;
  npp: string | null;
  email: string;
  position: string | null;
  department: string | null;
  employeeType: string;
  field: string | null;
  workUnit: string | null;
  projectName: string | null;
  branchName: string | null;
  isActive: boolean;
  certCount: number;
  contract: { id: string; number: string; end: string; level: ExpiryLevel; days: number | null } | null;
  needsContract: boolean;
  assessment: { level: ExpiryLevel; days: number | null } | null; // null = tidak wajib
  pendingTermination: { type: string; date: string } | null;
};

export async function getEmployeeRows(): Promise<EmployeeRow[]> {
  const { warnDays } = await getHrSettings();
  const list = await prisma.employee.findMany({
    orderBy: { name: "asc" },
    include: {
      department: { select: { name: true } },
      project: { select: { projectName: true } },
      branch: { select: { name: true } },
      contracts: { select: { id: true, contractType: true, startDate: true, endDate: true, contractNumber: true } },
      assessments: { orderBy: { expiryDate: "desc" }, take: 1, select: { expiryDate: true } },
      terminations: { where: { status: "DIJADWALKAN" }, select: { type: true, effectiveDate: true } },
      _count: { select: { certifications: { where: { deletedAt: null } } } },
    },
  });
  return list.map((e) => {
    const c = currentPeriod(e.contracts);
    const lv = c ? expiryLevel(c.endDate, warnDays) : null;
    const a = needsAssessment(e.employeeType) ? expiryLevel(e.assessments[0]?.expiryDate ?? null, warnDays) : null;
    return {
      id: e.id,
      name: e.name,
      npp: e.employeeId,
      email: e.email,
      position: e.position,
      department: e.department?.name ?? null,
      employeeType: e.employeeType,
      field: e.field,
      workUnit: e.workUnit,
      projectName: e.project?.projectName ?? null,
      branchName: e.branch?.name ?? null,
      isActive: e.isActive,
      certCount: e._count.certifications,
      contract: c && lv ? { id: c.id, number: c.contractNumber, end: iso(c.endDate), level: lv.level, days: lv.days } : null,
      needsContract: hasContract(e.employeeType),
      assessment: a,
      pendingTermination: e.terminations[0] ? { type: e.terminations[0].type, date: iso(e.terminations[0].effectiveDate) } : null,
    };
  });
}

export function toFormValue(e: {
  id: string; name: string; employeeId: string | null; position: string | null; departmentId: string | null; email: string; isActive: boolean; employeeType: string;
  nik: string | null; birthPlace: string | null; birthDate: Date | null; gender: string | null; religion: string | null; maritalStatus: string | null; childrenCount: number | null;
  education: string | null; major: string | null; npwp: string | null; phone: string | null; address: string | null; bankName: string | null; bankAccount: string | null;
  jobLevel: string | null; field: string | null; portfolio: string | null; workUnit: string | null; workLocation: string | null; structuralRole: string | null; lsCompany: string | null;
  projectId: string | null; joinDate: Date | null; notes: string | null;
}): EmployeeFormValue {
  const s = (v: string | null) => v ?? "";
  return {
    id: e.id, name: e.name, employeeId: s(e.employeeId), position: s(e.position), departmentId: s(e.departmentId), email: e.email, isActive: e.isActive, employeeType: e.employeeType,
    nik: s(e.nik), birthPlace: s(e.birthPlace), birthDate: iso(e.birthDate), gender: s(e.gender), religion: s(e.religion), maritalStatus: s(e.maritalStatus),
    childrenCount: e.childrenCount === null ? "" : String(e.childrenCount), education: s(e.education), major: s(e.major), npwp: s(e.npwp), phone: s(e.phone), address: s(e.address),
    bankName: s(e.bankName), bankAccount: s(e.bankAccount), jobLevel: s(e.jobLevel), field: s(e.field), portfolio: s(e.portfolio), workUnit: s(e.workUnit), workLocation: s(e.workLocation),
    structuralRole: s(e.structuralRole), lsCompany: s(e.lsCompany), projectId: s(e.projectId), joinDate: iso(e.joinDate), notes: s(e.notes),
  };
}

/** withWages=false (peran tanpa akses upah): data kompensasi tidak diambil sama sekali. */
export async function getContractBoard(withWages = true) {
  const { warnDays, branchCode, recipients } = await getHrSettings();
  const [candidates, comps, rows, terminations, logs] = await Promise.all([
    withWages ? getCompensationCandidates() : Promise.resolve([] as Awaited<ReturnType<typeof getCompensationCandidates>>),
    !withWages ? Promise.resolve([]) : prisma.employeeCompensation.findMany({ orderBy: { createdAt: "desc" }, take: 200, include: { employee: { select: { id: true, name: true } }, contract: { select: { contractNumber: true } } } }),
    getEmployeeRows(),
    prisma.employeeTermination.findMany({ orderBy: { effectiveDate: "desc" }, take: 200, include: { employee: { select: { id: true, name: true, employeeType: true } } } }),
    prisma.hrReminderLog.findMany({ orderBy: { sentAt: "desc" }, take: 100 }),
  ]);
  return {
    warnDays,
    branchCode,
    recipients,
    rows: rows.filter((r) => r.needsContract || r.contract),
    terminations: terminations.map((t) => ({ id: t.id, employeeId: t.employee.id, name: t.employee.name, employeeType: t.employee.employeeType, type: t.type, effectiveDate: iso(t.effectiveDate), status: t.status, letterComplete: t.letterComplete, reason: t.reason })),
    candidates,
    compensations: comps.map((k) => ({ id: k.id, employeeId: k.employee.id, name: k.employee.name, contractNumber: k.contract.contractNumber, endWorkDate: iso(k.endWorkDate), reason: k.reason, months: k.serviceMonths, days: k.serviceDays, wage: Number(k.wage), rounded: Number(k.rounded), bastNumber: k.bastNumber, bastDate: iso(k.bastDate), status: k.status, paidDate: iso(k.paidDate), fileUrl: k.fileUrl })),
    logs: logs.map((l) => ({ id: l.id, kind: l.kind, level: l.level, subject: l.subject, recipient: l.recipient, status: l.status, error: l.error, sentAt: l.sentAt.toISOString() })),
  };
}
