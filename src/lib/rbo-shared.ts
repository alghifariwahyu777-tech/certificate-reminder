/**
 * Aturan RBO yang dipakai di server dan di layar (tanpa akses basis data).
 * Sumber: KOMPAS 07_rbo.js (bidang) dan 19_pengadaan.js (alur PR > RAB > PO > BPG).
 */

/** Bidang pengelola dokumen dan project. Kacab hanya untuk UMK dan tagihan vendor. */
export const DIVISIONS = [
  { code: "BIP", label: "BIP" },
  { code: "KACAB", label: "Kacab" },
  { code: "BITU", label: "BITU" },
  { code: "MRW", label: "UP Morowali" },
] as const;
export type DivisionCode = (typeof DIVISIONS)[number]["code"];
export const divisionLabel = (c: string | null | undefined) => DIVISIONS.find((d) => d.code === c)?.label ?? "";
export const divisionsFor = (type: string) => DIVISIONS.filter((d) => d.code !== "KACAB" || type === "UMK" || type === "VENDOR");

/** Payroll PTT proyek: segmen 5 yang boleh dipakai. */
export const PTT_ACCOUNTS = ["4151", "4152", "4153"] as const;

/** Item pengadaan (satu baris PR). Angka dalam rupiah. */
export type ProcItem = {
  prAmount: number; // 0 untuk pembelian TANPA PR
  poNumber: string | null;
  poAmount: number;
  bpgNumber: string | null;
  projectId: string | null;
  accountCode: string | null;
};

export const isFinal = (p: ProcItem) => !!p.bpgNumber && p.poAmount > 0;
export const isLinked = (p: ProcItem) => !!p.projectId && !!p.accountCode;

/**
 * Nilai yang diakui sebagai biaya per item:
 * - sebelum BPG: PR Amount (TANPA PR: PO Amount bila sudah ada);
 * - setelah BPG: PO Amount; bila total PO item ber-BPG satu PR melebihi total PR-nya, ditahan di PR Amount per item.
 */
export function recognizedAmounts(items: ProcItem[]): number[] {
  const fin = items.filter((p) => isFinal(p) && p.prAmount > 0);
  const over = fin.reduce((s, p) => s + p.poAmount, 0) > fin.reduce((s, p) => s + p.prAmount, 0);
  return items.map((p) => {
    if (isFinal(p)) return p.prAmount > 0 && over ? Math.min(p.poAmount, p.prAmount) : p.poAmount;
    return p.prAmount > 0 ? p.prAmount : p.poAmount || 0;
  });
}

export type ProcSummary = {
  items: number;
  linked: number;
  withPo: number;
  final: number;
  prTotal: number;
  poTotal: number;
  recognized: number;
  /** PO di atas PR pada item ber-BPG (ditandai) */
  over: number;
  /** PO di bawah PR pada item ber-BPG (kembali menjadi saldo anggaran) */
  back: number;
};

export function procSummary(items: ProcItem[]): ProcSummary {
  const rec = recognizedAmounts(items);
  const fin = items.filter((p) => isFinal(p) && p.prAmount > 0);
  const fa = fin.reduce((s, p) => s + p.prAmount, 0);
  const fp = fin.reduce((s, p) => s + p.poAmount, 0);
  return {
    items: items.length,
    linked: items.filter(isLinked).length,
    withPo: items.filter((p) => !!p.poNumber).length,
    final: items.filter(isFinal).length,
    prTotal: items.reduce((s, p) => s + p.prAmount, 0),
    poTotal: items.reduce((s, p) => s + (p.poAmount || 0), 0),
    recognized: rec.reduce((s, n) => s + n, 0),
    over: Math.max(0, fp - fa),
    back: Math.max(0, fa - fp),
  };
}

export type StepState = "done" | "part" | "todo";
/** Empat tahap: PR dibuat, ditautkan ke RAB, PO terbit, BPG diterima. */
export function procSteps(s: ProcSummary, prDate: string | null): { key: string; label: string; state: StepState; note: string }[] {
  const st = (c: number): StepState => (s.items > 0 && c >= s.items ? "done" : c > 0 ? "part" : "todo");
  const note = (c: number) => (c >= s.items ? "" : c > 0 ? `${c}/${s.items}` : "");
  return [
    { key: "PR", label: "PR", state: "done", note: prDate ?? "" },
    { key: "RAB", label: "RAB", state: st(s.linked), note: note(s.linked) },
    { key: "PO", label: "PO", state: st(s.withPo), note: note(s.withPo) },
    { key: "BPG", label: "BPG", state: st(s.final), note: note(s.final) },
  ];
}

export type NextStep = { label: string; tone: "warn" | "info" | "good" | "muted"; key: "LINK" | "PO" | "BPG" | "DONE" | "BATAL" };
export function procNext(s: ProcSummary, cancelled: boolean): NextStep {
  if (cancelled) return { label: "Dibatalkan", tone: "muted", key: "BATAL" };
  if (s.linked < s.items) return { label: "Tautkan ke RAB", tone: "warn", key: "LINK" };
  if (s.withPo < s.items) return { label: "Menunggu PO", tone: "info", key: "PO" };
  if (s.final < s.items) return { label: "Menunggu BPG", tone: "warn", key: "BPG" };
  return { label: "Selesai", tone: "good", key: "DONE" };
}

/** Nomor dokumen pembelian tanpa PR (PO langsung). */
export const noPrNumber = (po: string) => `TANPA PR ${po.trim()}`;
export const isNoPr = (n: string | null | undefined) => !!n && n.toUpperCase().startsWith("TANPA PR");
