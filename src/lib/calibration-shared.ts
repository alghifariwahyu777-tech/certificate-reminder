/**
 * Pengajuan kalibrasi alat. Sumber alur: Inventra PUMA BDL (pumaCalibrationRequestCreate/Update, pumaCalibrationBoardData).
 * Tahap harus diikuti berurutan; setiap perpindahan wajib bercatatan.
 */
export const CAL_STATUS = ["DIAJUKAN", "DITINJAU", "DIJADWALKAN", "DIPROSES", "DIPROSES_VENDOR", "DITERIMA", "SELESAI", "DITOLAK"] as const;
export type CalStatus = (typeof CAL_STATUS)[number];

export const CAL_LABEL: Record<CalStatus, string> = {
  DIAJUKAN: "Diajukan",
  DITINJAU: "Ditinjau",
  DIJADWALKAN: "Dijadwalkan",
  DIPROSES: "Diproses",
  DIPROSES_VENDOR: "Di vendor kalibrasi",
  DITERIMA: "Alat diterima kembali",
  SELESAI: "Selesai",
  DITOLAK: "Ditolak",
};

/** Perpindahan yang diizinkan (sumber: Inventra 01-pengajuan-kalibrasi.gs, objek next). */
export const CAL_NEXT: Record<CalStatus, CalStatus[]> = {
  DIAJUKAN: ["DITINJAU", "DIJADWALKAN", "DIPROSES", "DITOLAK"],
  DITINJAU: ["DIJADWALKAN", "DIPROSES", "DITOLAK"],
  DIJADWALKAN: ["DIPROSES", "DITOLAK"],
  DIPROSES: ["DIPROSES_VENDOR", "DITERIMA"], // kalibrasi internal boleh langsung diterima
  DIPROSES_VENDOR: ["DITERIMA"],
  DITERIMA: ["SELESAI"],
  SELESAI: [],
  DITOLAK: [],
};

export const CAL_OPEN: CalStatus[] = ["DIAJUKAN", "DITINJAU", "DIJADWALKAN", "DIPROSES", "DIPROSES_VENDOR", "DITERIMA"];

export const CAL_TONE: Record<CalStatus, "good" | "warn" | "bad" | "muted" | "accent"> = {
  DIAJUKAN: "warn",
  DITINJAU: "accent",
  DIJADWALKAN: "accent",
  DIPROSES: "accent",
  DIPROSES_VENDOR: "accent",
  DITERIMA: "accent",
  SELESAI: "good",
  DITOLAK: "muted",
};

/** Kolom papan kalibrasi (sumber: Inventra PUMA_BOARD_COLUMNS.calibration). */
export const BOARD_COLUMNS = [
  { key: "SEGERA", label: "Segera habis", hint: "≤ 90 hari, belum diajukan" },
  { key: "PENGAJUAN", label: "Diajukan", hint: "Menunggu ditinjau" },
  { key: "PROSES", label: "Diproses", hint: "Ditinjau, dijadwalkan, atau dikerjakan" },
  { key: "VENDOR", label: "Di vendor", hint: "Sedang dikalibrasi pihak luar" },
  { key: "DITERIMA", label: "Diterima", hint: "Menunggu sertifikat dicatat" },
] as const;
export type BoardKey = (typeof BOARD_COLUMNS)[number]["key"];

export function boardColumn(status: CalStatus | null): BoardKey | null {
  if (!status) return "SEGERA";
  if (status === "DIAJUKAN") return "PENGAJUAN";
  if (status === "DITINJAU" || status === "DIJADWALKAN" || status === "DIPROSES") return "PROSES";
  if (status === "DIPROSES_VENDOR") return "VENDOR";
  if (status === "DITERIMA") return "DITERIMA";
  return null;
}

export type CalLogEntry = { at: string; status: CalStatus; note: string; by: string };
