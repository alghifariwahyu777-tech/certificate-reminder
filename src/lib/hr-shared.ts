/**
 * Shared (client + server) rules for the HR data: employee types, contract
 * types and the contract/assessment status. Logic follows HC Hub Kendari,
 * generalised for every branch (no branch-specific names in code).
 */

// sumber: HC Hub, Kode.gs JENIS_PEGAWAI
export const EMPLOYEE_TYPES = ["PT", "PTT Reguler", "PTT Proyek", "LS"] as const;
export type EmployeeType = (typeof EMPLOYEE_TYPES)[number];

export const EMPLOYEE_TYPE_LABEL: Record<EmployeeType, string> = {
  PT: "Pegawai Tetap (PT)",
  "PTT Reguler": "PTT Reguler",
  "PTT Proyek": "PTT Proyek",
  LS: "Labour Supply (LS)",
};

/** Kontrak PKWT dan kompensasi hanya untuk PTT (sumber: HC Hub, Modul.gs kumpulkanPengingat_). */
export function hasContract(type: string | null | undefined): boolean {
  return type === "PTT Reguler" || type === "PTT Proyek";
}
/** Asesmen psikologi wajib bagi PTT Reguler (sumber: HC Hub, Modul.gs). */
export function needsAssessment(type: string | null | undefined): boolean {
  return type === "PTT Reguler";
}
/** PTT Proyek dan LS ditempatkan di satu project. */
export function hasHomeProject(type: string | null | undefined): boolean {
  return type === "PTT Proyek" || type === "LS";
}

export const CONTRACT_TYPES = ["AWAL", "PERPANJANGAN", "AMANDEMEN"] as const;
export type ContractType = (typeof CONTRACT_TYPES)[number];
export const CONTRACT_TYPE_LABEL: Record<ContractType, string> = {
  AWAL: "Kontrak awal",
  PERPANJANGAN: "Perpanjangan",
  AMANDEMEN: "Amandemen",
};

export const TERMINATION_TYPES = ["Resign", "PHK", "Pensiun", "Meninggal Dunia", "Kontrak Selesai", "Lainnya"] as const;
export const GENDERS = ["Laki-laki", "Perempuan"] as const;
export const RELIGIONS = ["Islam", "Kristen Protestan", "Katolik", "Hindu", "Buddha", "Khonghucu"] as const;
export const EDUCATIONS = ["SD", "SMP", "SMA/SMK", "D1", "D2", "D3", "D4", "S1", "S2", "S3"] as const;
export const MARITAL = ["Belum Kawin", "Kawin", "Cerai Hidup", "Cerai Mati"] as const;
export const STRUCTURAL_ROLES = ["Kabid", "KaUP", "Risk Officer"] as const;

/** Masa berlaku asesmen psikologi (sumber: HC Hub, MASA_BERLAKU_ASESMEN_TAHUN). */
export const ASSESSMENT_VALID_YEARS = 2;

export type ExpiryLevel = "Aktif" | "H-60" | "H-30" | "Expired" | "Belum Ada";

const DAY = 86_400_000;
const WIB = 7 * 3_600_000;
function wibDay(d: Date) {
  const s = new Date(d.getTime() + WIB);
  return Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
}
export function daysUntil(date: Date | string): number {
  return Math.round((wibDay(new Date(date)) - wibDay(new Date())) / DAY);
}

/**
 * Status masa berlaku kontrak / asesmen (sumber: HC Hub, Kode.gs statusKadaluarsa_):
 * Expired (< 0), H-30 (≤ 30 hari), H-60 (≤ ambang, bawaan 60), selebihnya Aktif.
 */
export function expiryLevel(date: Date | string | null | undefined, warnDays = 60): { level: ExpiryLevel; days: number | null } {
  if (!date) return { level: "Belum Ada", days: null };
  const days = daysUntil(date);
  if (days < 0) return { level: "Expired", days };
  if (days <= 30) return { level: "H-30", days };
  if (days <= warnDays) return { level: "H-60", days };
  return { level: "Aktif", days };
}

export const LEVEL_TONE: Record<ExpiryLevel, "good" | "warn" | "bad" | "muted"> = {
  Aktif: "good",
  "H-60": "warn",
  "H-30": "warn",
  Expired: "bad",
  "Belum Ada": "muted",
};

/** Label tampilan tingkat masa berlaku (nilai "Expired" tetap dipakai di data dan log). */
export const LEVEL_LABEL: Record<ExpiryLevel, string> = { Aktif: "Aktif", "H-60": "H-60", "H-30": "H-30", Expired: "Berakhir", "Belum Ada": "Belum ada" };

export function levelText(level: ExpiryLevel, days: number | null): string {
  if (level === "Belum Ada") return "Belum ada";
  if (days === null) return LEVEL_LABEL[level];
  if (days < 0) return `Berakhir ${-days} hari lalu`;
  if (days === 0) return "Berakhir hari ini";
  return `${days} hari lagi`;
}

/** NIK ditampilkan tersamar di tengah (sumber: HC Hub, Kode.gs maskTengah_). */
export function maskMiddle(value: string | null | undefined, front = 4, back = 4): string {
  const s = String(value || "");
  if (!s) return "";
  if (s.length <= front + back) return "•".repeat(s.length);
  return s.slice(0, front) + "•".repeat(s.length - front - back) + s.slice(-back);
}

/** Usia dalam tahun penuh. */
export function ageOf(birth: Date | string | null | undefined): number | null {
  if (!birth) return null;
  const b = new Date(birth);
  const n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a;
}

/** Masa kerja "x tahun y bulan" (sumber: HC Hub, Kode.gs masaKerja_). */
export function serviceLength(start: Date | string | null | undefined, end?: Date | string | null): string {
  if (!start) return "-";
  const a = new Date(start);
  const b = end ? new Date(end) : new Date();
  if (b < a) return "0 bulan";
  let y = b.getFullYear() - a.getFullYear();
  let m = b.getMonth() - a.getMonth();
  if (b.getDate() < a.getDate()) m--;
  if (m < 0) {
    y--;
    m += 12;
  }
  return [y ? `${y} tahun` : "", `${m} bulan`].filter(Boolean).join(" ");
}

export const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/** Nomor kontrak: 0001/<kode cabang>-<bulan romawi>/HC/<tahun> (sumber: HC Hub, PKWT.gs formatNomorKontrak_). */
export function formatContractNumber(seq: number, branchCode: string, issueDate: Date): string {
  const d = new Date(issueDate.getTime() + WIB);
  return `${String(seq).padStart(4, "0")}/${branchCode || "CAB"}-${ROMAN[d.getUTCMonth()]}/HC/${d.getUTCFullYear()}`;
}
export function parseContractSeq(no: string, year: number): number | null {
  const m = /^(\d{1,6})\/[^/]+\/HC\/(\d{4})$/.exec(no.trim());
  return m && Number(m[2]) === year ? Number(m[1]) : null;
}

// --- Kompensasi akhir kontrak PTT (sumber: HC Hub, Kompensasi.gs hitungKompensasi_) ---
export const COMP_REASONS = ["KONTRAK SELESAI", "RESIGN", "PHK", "MENINGGAL"] as const;
/** Jenis pemutusan → alasan berhenti (sumber: HC Hub, alasanDariPemutusan_). */
export function reasonFromTermination(type: string | null | undefined): (typeof COMP_REASONS)[number] {
  if (!type || type === "Kontrak Selesai") return "KONTRAK SELESAI";
  return type === "Resign" ? "RESIGN" : type === "Meninggal Dunia" ? "MENINGGAL" : "PHK";
}
/** Hari per bulan sebagai pembagi sisa hari. Februari DIKUNCI 29 hari, sesuai Excel pusat — bukan kalender sebenarnya. */
const COMP_MONTH_DAYS: Record<number, number> = { 1: 31, 2: 29, 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31 };
export const COMP_STATUS_LABEL: Record<string, string> = { BAST_DIBUAT: "BAST dibuat", BAST_TTD: "BAST ditandatangani", DIBAYAR: "Sudah dibayar" };

/**
 * Rumus Excel pusat: I = H+1; M = DATEDIF(G,I,"m"); N = DATEDIF(G,I,"md"); O = M/12×L; P = N/hari(MONTH(H))×L/12;
 * Q = O+P; R = ROUNDUP(Q,-2). G = mulai kontrak, H = akhir kerja, L = upah.
 */
export function computeCompensation(startIso: string, endWorkIso: string, wage: number) {
  const day = (iso: string) => iso.split("-").map(Number);
  const addDay = (iso: string) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startIso) || !/^\d{4}-\d{2}-\d{2}$/.test(endWorkIso)) throw new Error("Tanggal mulai kontrak dan tanggal akhir kerja wajib diisi.");
  if (!(wage > 0)) throw new Error("Upah harus lebih dari 0.");
  const calcDate = addDay(endWorkIso);
  if (calcDate <= startIso) throw new Error("Tanggal akhir kerja tidak boleh sebelum tanggal mulai kontrak.");
  const g = day(startIso);
  const i = day(calcDate);
  let months = (i[0] - g[0]) * 12 + (i[1] - g[1]);
  if (i[2] < g[2]) months--;
  // tanggal batas = mulai + bulan penuh (tanggal dipotong ke akhir bulan bila perlu)
  const by = g[0] + Math.floor((g[1] - 1 + months) / 12);
  const bm = (((g[1] - 1 + months) % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(by, bm + 1, 0)).getUTCDate();
  const boundary = Date.UTC(by, bm, Math.min(g[2], lastDay));
  const days = Math.round((Date.UTC(i[0], i[1] - 1, i[2]) - boundary) / 86_400_000);
  const endMonth = day(endWorkIso)[1];
  const wageMonths = (months / 12) * wage;
  const wageDays = (days / COMP_MONTH_DAYS[endMonth]) * (wage / 12);
  const total = wageMonths + wageDays;
  const rounded = Math.ceil(Math.round(total * 1e6) / 1e6 / 100) * 100;
  // kompensasi proporsional hanya bila masa kerja lebih dari satu bulan (sumber: lebihDariSatuBulan_)
  const eligible = months > 1 || (months === 1 && days > 0);
  return { calcDate, months, days, wageMonths: Math.round(wageMonths * 100) / 100, wageDays: Math.round(wageDays * 100) / 100, total: Math.round(total * 100) / 100, rounded, eligible };
}

/**
 * Coaching triwulan hanya wajib bagi pegawai yang sudah bergabung paling lambat awal bulan terakhir
 * triwulan itu; pegawai yang baru masuk di bulan terakhir mulai wajib triwulan berikutnya.
 * Tanpa tanggal masuk dianggap wajib. (sumber: HC Hub, coaching triwulan; penyesuaian tanggal masuk)
 */
export function coachingCutoff(year: number, quarter: number): Date {
  return new Date(Date.UTC(year, quarter * 3 - 1, 1));
}
export function coachingRequired(joinDate: string | Date | null | undefined, year: number, quarter: number): boolean {
  if (!joinDate) return true;
  const j = typeof joinDate === "string" ? new Date(joinDate) : joinDate;
  return j.getTime() <= coachingCutoff(year, quarter).getTime();
}
