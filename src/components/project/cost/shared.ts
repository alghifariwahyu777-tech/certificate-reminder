import type { CostDoc, CostLine, DocType } from "@/components/project/CostDocuments";
import type { ProcItem } from "@/lib/rbo-shared";

export const TYPE_LABEL: Record<DocType, string> = { UMK: "UMK", PR: "PR", VENDOR: "Vendor", PTT: "Payroll PTT", SPPD: "SPPD" };

/** Realisasi dokumen: baris biaya (segmen 4 bukan 00); PR memakai nilai yang diakui (PR, lalu PO setelah BPG). */
export const docTotal = (d: CostDoc) => (d.status === "TERBUKA" || d.status === "BATAL" ? 0 : d.lines.filter((l) => l.costCenter !== "00").reduce((s, l) => s + l.amount, 0));

export const procItem = (l: CostLine): ProcItem => ({
  prAmount: l.prAmount ?? 0,
  poNumber: l.poNumber ?? null,
  poAmount: l.poAmount ?? 0,
  bpgNumber: l.bpgNumber ?? null,
  projectId: l.projectId,
  accountCode: l.accountCode || null,
});
export const procItems = (d: CostDoc) => d.lines.map(procItem);

/** "1.250.000" atau "1250000" → 1250000 */
export const parseRp = (s: string) => Number(String(s).replace(/[^\d-]/g, "")) || 0;
export const fmtNum = (n: number | null | undefined) => (n ? Math.round(n).toLocaleString("id-ID") : "");
