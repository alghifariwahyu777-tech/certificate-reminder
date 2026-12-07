/**
 * Status sertifikasi personil (brevet). Sumber alur: SIMOB Kendari, Kode.gs hitungStatusBrevet.
 * Urutan penentuan, berhenti pada yang pertama cocok:
 * Diperpanjang → Tidak perlu diperpanjang → Menunggu perpanjangan → Tidak lulus → Berlaku selamanya
 * → Tanggal tidak ada → dari sisa hari: Expired (< 0), H-30 (≤ 30), H-60 (≤ 60), Aktif.
 */
import { daysUntil } from "@/lib/hr-shared";

export type BrevetStatus = "DIPERPANJANG" | "TIDAK_PERLU" | "MENUNGGU" | "TIDAK_LULUS" | "SELAMANYA" | "TIDAK_DIKETAHUI" | "EXPIRED" | "H30" | "H60" | "AKTIF";

export const BREVET_LABEL: Record<BrevetStatus, string> = {
  DIPERPANJANG: "Diperpanjang",
  TIDAK_PERLU: "Tidak diperpanjang",
  MENUNGGU: "Menunggu perpanjangan",
  TIDAK_LULUS: "Tidak lulus",
  SELAMANYA: "Berlaku selamanya",
  TIDAK_DIKETAHUI: "Tanggal belum diisi",
  EXPIRED: "Berakhir",
  H30: "H-30",
  H60: "H-60",
  AKTIF: "Aktif",
};

export const BREVET_TONE: Record<BrevetStatus, "good" | "warn" | "bad" | "muted" | "accent"> = {
  DIPERPANJANG: "muted",
  TIDAK_PERLU: "muted",
  MENUNGGU: "accent",
  TIDAK_LULUS: "bad",
  SELAMANYA: "good",
  TIDAK_DIKETAHUI: "muted",
  EXPIRED: "bad",
  H30: "warn",
  H60: "warn",
  AKTIF: "good",
};

export type BrevetLike = {
  expiryDate: Date | string | null;
  isLifetime?: boolean | null;
  passStatus?: string | null;
  renewalStatus?: string | null;
};

export function brevetStatus(c: BrevetLike): { status: BrevetStatus; days: number | null } {
  if (c.renewalStatus === "DIPERPANJANG") return { status: "DIPERPANJANG", days: null };
  if (c.renewalStatus === "TIDAK_PERLU") return { status: "TIDAK_PERLU", days: null };
  if (c.renewalStatus === "MENUNGGU") return { status: "MENUNGGU", days: c.expiryDate ? daysUntil(c.expiryDate) : null };
  if (c.passStatus === "TIDAK_LULUS") return { status: "TIDAK_LULUS", days: null };
  if (c.isLifetime) return { status: "SELAMANYA", days: null };
  if (!c.expiryDate) return { status: "TIDAK_DIKETAHUI", days: null };
  const days = daysUntil(c.expiryDate);
  if (days < 0) return { status: "EXPIRED", days };
  if (days <= 30) return { status: "H30", days };
  if (days <= 60) return { status: "H60", days };
  return { status: "AKTIF", days };
}

/** Masih "berjalan" = ikut dihitung di pengingat, peta personil, dan laporan (sumber: SIMOB, kandidat pengingat). */
export function isRunning(c: BrevetLike): boolean {
  const s = brevetStatus(c).status;
  return s === "AKTIF" || s === "H60" || s === "H30" || s === "EXPIRED";
}

/** Perlu keputusan perpanjangan: berjalan, punya tanggal, ≤ 60 hari atau sudah lewat. */
export function needsRenewalDecision(c: BrevetLike): boolean {
  const s = brevetStatus(c).status;
  return s === "H60" || s === "H30" || s === "EXPIRED";
}

/**
 * Dua data dianggap identik bila kombinasi ini sama (sumber: SIMOB, kunciIdentikBrevet_):
 * pegawai, nama pelatihan, tanggal ambil, tanggal berakhir / selamanya, penyelenggara, jenis, portofolio, project, biaya.
 */
export function brevetKey(c: {
  employeeId: string;
  certificationName: string;
  issueDate?: Date | string | null;
  expiryDate?: Date | string | null;
  isLifetime?: boolean | null;
  issuingBody?: string | null;
  trainingType?: string | null;
  portfolio?: string | null;
  projectId?: string | null;
  cost?: number | string | null;
}): string {
  const d = (v: Date | string | null | undefined) => (v ? new Date(v).toISOString().slice(0, 10) : "");
  const n = (v: string | null | undefined) => (v || "").trim().toLowerCase().replace(/\s+/g, " ");
  return [c.employeeId, n(c.certificationName), d(c.issueDate), c.isLifetime ? "SELAMANYA" : d(c.expiryDate), n(c.issuingBody), n(c.trainingType), n(c.portfolio), c.projectId || "", c.cost ? Number(c.cost) : ""].join("|");
}

/**
 * Filter Prisma untuk sertifikasi yang masih "berjalan": punya tanggal berakhir, bukan selamanya,
 * lulus, dan belum diputuskan perpanjangannya. Hanya data ini yang diingatkan dan dihitung
 * (sumber: SIMOB, checkAndSendReminders — kandidat pengingat).
 */
export const RUNNING_CERT_WHERE = {
  deletedAt: null,
  expiryDate: { not: null },
  isLifetime: false,
  passStatus: "LULUS",
  renewalStatus: null,
} as const;
