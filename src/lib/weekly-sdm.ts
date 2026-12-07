import { prisma } from "@/lib/prisma";
import { collectHrReminders } from "@/lib/hr";
import { CAL_LABEL, CAL_OPEN, type CalStatus } from "@/lib/calibration-shared";
import { getJakartaToday } from "@/lib/status";

const DAY = 86_400_000;

/** Ringkasan SDM, UMK, dan pengajuan kalibrasi untuk laporan mingguan dan dashboard. */
export type WeeklySdm = {
  activeEmployees: number;
  ptt: number;
  contractsSoon: { name: string; detail: string; days: number }[];
  contractsExpired: number;
  pttNoContract: number;
  assessmentIssues: number;
  compensationPending: number;
  openUmk: { number: string; requester: string; amount: number; days: number }[];
  lateUmk: number;
  calRequests: { equipment: string; status: string; days: number }[];
  calStale: number;
};

export async function buildWeeklySdm(): Promise<WeeklySdm> {
  const today = getJakartaToday();
  const t = today.getTime();
  const [items, active, ptt, noContract, compPending, umk, cal] = await Promise.all([
    collectHrReminders(),
    prisma.employee.count({ where: { isActive: true } }),
    prisma.employee.count({ where: { isActive: true, employeeType: { in: ["PTT Reguler", "PTT Proyek"] } } }),
    prisma.employee.count({ where: { isActive: true, employeeType: { in: ["PTT Reguler", "PTT Proyek"] }, contracts: { none: {} } } }),
    prisma.employeeCompensation.count({ where: { status: { not: "DIBAYAR" } } }),
    prisma.costDocument.findMany({ where: { type: "UMK", status: "TERBUKA" }, orderBy: { docDate: "asc" }, select: { number: true, requester: true, amount: true, docDate: true } }),
    prisma.calibrationRequest.findMany({ where: { status: { in: CAL_OPEN }, equipment: { deletedAt: null } }, orderBy: { createdAt: "asc" }, select: { status: true, createdAt: true, updatedAt: true, equipment: { select: { name: true } } } }),
  ]);
  const contracts = items.filter((i) => i.kind === "KONTRAK");
  const openUmk = umk.map((u) => ({ number: u.number || "-", requester: u.requester || "-", amount: Number(u.amount || 0), days: Math.floor((t - u.docDate.getTime()) / DAY) }));
  return {
    activeEmployees: active,
    ptt,
    contractsSoon: contracts.filter((i) => i.days >= 0).sort((a, b) => a.days - b.days).map((i) => ({ name: i.name, detail: i.detail, days: i.days })),
    contractsExpired: contracts.filter((i) => i.days < 0).length,
    pttNoContract: noContract,
    assessmentIssues: items.filter((i) => i.kind !== "KONTRAK").length,
    compensationPending: compPending,
    openUmk,
    // UMK yang belum diperjab lewat 7 hari (sumber: KOMPAS, aturan UMK)
    lateUmk: openUmk.filter((u) => u.days > 7).length,
    calRequests: cal.map((c) => ({ equipment: c.equipment.name, status: CAL_LABEL[c.status as CalStatus] || c.status, days: Math.floor((t - c.createdAt.getTime()) / DAY) })),
    calStale: cal.filter((c) => t - c.updatedAt.getTime() > 7 * DAY).length,
  };
}
