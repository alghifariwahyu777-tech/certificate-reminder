import type { Role } from "@/lib/permissions";
import { maskMiddle } from "@/lib/hr-shared";

/**
 * Data pribadi pegawai (sumber: prompt integrasi, butir keamanan data).
 * - NIK, NPWP, nomor rekening: hanya Human Capital dan Admin, tidak pernah dikirim utuh ke halaman;
 *   nilai utuh hanya lewat /api/employees/[id]/private dan setiap pembukaan dicatat di Log Audit.
 * - Upah dan kompensasi: Human Capital, Admin, dan Keuangan.
 */
export const PRIVATE_FIELDS = ["nik", "npwp", "bankAccount"] as const;

export function canSeePrivate(role?: Role | string | null) {
  return role === "ADMIN" || role === "HC";
}

export function canSeeWage(role?: Role | string | null) {
  return role === "ADMIN" || role === "HC" || role === "FINANCE";
}

export type PrivateMask = { nik: string | null; npwp: string | null; bankAccount: string | null };

/** Versi tersamar untuk HC/Admin; peran lain hanya tahu apakah datanya ada. */
export function maskPrivate(e: { nik: string | null; npwp: string | null; bankAccount: string | null }, role?: Role | string | null): PrivateMask {
  if (!canSeePrivate(role)) return { nik: e.nik ? "terbatas" : null, npwp: e.npwp ? "terbatas" : null, bankAccount: e.bankAccount ? "terbatas" : null };
  return { nik: e.nik ? maskMiddle(e.nik) : null, npwp: e.npwp ? maskMiddle(e.npwp, 2, 3) : null, bankAccount: e.bankAccount ? maskMiddle(e.bankAccount, 2, 3) : null };
}

/** Buang kolom pribadi dari objek pegawai sebelum dikirim sebagai JSON. */
export function withoutPrivate<T extends Record<string, unknown>>(e: T): Omit<T, (typeof PRIVATE_FIELDS)[number]> {
  const out = { ...e } as Record<string, unknown>;
  for (const k of PRIVATE_FIELDS) delete out[k];
  return out as Omit<T, (typeof PRIVATE_FIELDS)[number]>;
}
