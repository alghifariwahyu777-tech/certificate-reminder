/**
 * Asisten AI (opsional). Mati secara bawaan; dinyalakan Administrator pusat di
 * Pengaturan, dan hanya bekerja bila kunci API diisi di server (ANTHROPIC_API_KEY).
 *
 * Batasan yang dipegang di sini:
 * - hanya peran yang dipilih Administrator;
 * - batas permintaan per pengguna per hari;
 * - setiap fitur dapat dimatikan sendiri-sendiri.
 */
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/auth";

export type AiFeature = "DOC_READ" | "SUMMARY" | "CHAT";

export const AI_FEATURE_LABEL: Record<AiFeature, string> = {
  DOC_READ: "Membaca kontrak untuk mengisi form project",
  SUMMARY: "Ringkasan project",
  CHAT: "Tanya-jawab data",
};

/**
 * Penyedia AI, dipilih lewat variabel lingkungan AI_PROVIDER:
 * - "demo": mode uji tanpa AI. Gratis, tidak ada data yang keluar dari server; jawaban disusun dengan aturan sederhana.
 * - "gemini": Google Gemini API (GEMINI_API_KEY). Tingkat gratis Google memakai data untuk mengembangkan produknya.
 * - "anthropic": Claude API (ANTHROPIC_API_KEY). Berbayar per pemakaian.
 * Bila AI_PROVIDER kosong: anthropic bila ANTHROPIC_API_KEY ada, lalu gemini bila GEMINI_API_KEY ada.
 */
export type AiProvider = "anthropic" | "gemini" | "demo" | "none";

export const AI_PROVIDER_LABEL: Record<AiProvider, string> = {
  anthropic: "Claude (Anthropic)",
  gemini: "Google Gemini",
  demo: "Mode uji tanpa AI",
  none: "Belum dipasang",
};

export function aiProvider(): AiProvider {
  const p = (process.env.AI_PROVIDER || "").trim().toLowerCase();
  if (p === "demo") return "demo";
  if (p === "gemini") return process.env.GEMINI_API_KEY ? "gemini" : "none";
  if (p === "anthropic" || p === "claude") return process.env.ANTHROPIC_API_KEY ? "anthropic" : "none";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.GEMINI_API_KEY) return "gemini";
  return "none";
}

/** Model Gemini bawaan (tingkat gratis). Model 2.5 hanya untuk akun lama, jadi dipakai seri 3.x. */
export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
/** Dicoba berurutan bila model bawaan ditolak (mis. sudah dipensiunkan Google). */
export const GEMINI_FALLBACK_MODELS = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-flash-latest"];

export type AiSettings = {
  enabled: boolean;
  roles: string[];
  /** batas permintaan per pengguna per hari; 0 = tanpa batas */
  dailyLimit: number;
  docRead: boolean;
  summary: boolean;
  chat: boolean;
  keyConfigured: boolean;
  provider: AiProvider;
  model: string;
};

export const DEFAULT_AI_MODEL = "claude-sonnet-5-5";

/** Dibaca sekali per permintaan halaman (sidebar dan bilah atas memakai hasil yang sama). */
const readSettingsRow = cache(() =>
  prisma.appSettings.findUnique({
    where: { id: "default" },
    select: { aiEnabled: true, aiRoles: true, aiDailyLimit: true, aiDocReadEnabled: true, aiSummaryEnabled: true, aiChatEnabled: true },
  })
);

export async function getAiSettings(): Promise<AiSettings> {
  const s = await readSettingsRow();
  return {
    enabled: s?.aiEnabled ?? false,
    roles: (s?.aiRoles ?? "ADMIN,MANAGEMENT,PM").split(",").map((r) => r.trim()).filter(Boolean),
    dailyLimit: s?.aiDailyLimit ?? 20,
    docRead: s?.aiDocReadEnabled ?? true,
    summary: s?.aiSummaryEnabled ?? true,
    chat: s?.aiChatEnabled ?? true,
    keyConfigured: aiProvider() !== "none",
    provider: aiProvider(),
    model:
      aiProvider() === "demo"
        ? "tanpa model"
        : aiProvider() === "gemini"
          ? process.env.AI_MODEL || process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL
          : process.env.AI_MODEL || process.env.ANTHROPIC_MODEL || DEFAULT_AI_MODEL,
  };
}

/** Tanggal hari ini (WIB) dalam UTC, untuk menghitung batas harian. */
function startOfTodayWib(): Date {
  const now = Date.now() + 7 * 3600_000;
  const d = new Date(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 7 * 3600_000);
}

export type AiAccess = { ok: true; settings: AiSettings; usedToday: number } | { ok: false; status: number; message: string };

/** Fitur AI apa saja yang dapat dipakai pengguna ini (untuk menampilkan tombol). */
export async function aiAvailability(session: SessionPayload | null): Promise<Record<AiFeature, boolean>> {
  const none = { DOC_READ: false, SUMMARY: false, CHAT: false };
  if (!session) return none;
  const s = await getAiSettings();
  if (!s.enabled || !s.keyConfigured || !s.roles.includes(session.role)) return none;
  return { DOC_READ: s.docRead, SUMMARY: s.summary, CHAT: s.chat };
}

export async function checkAiAccess(session: SessionPayload | null, feature: AiFeature): Promise<AiAccess> {
  if (!session) return { ok: false, status: 401, message: "Unauthorized" };
  const settings = await getAiSettings();
  if (!settings.enabled) return { ok: false, status: 403, message: "Asisten AI belum diaktifkan oleh Administrator." };
  if (!settings.keyConfigured) return { ok: false, status: 503, message: "Asisten AI belum dapat dipakai: penyedia AI belum dipasang di server." };
  if (!settings.roles.includes(session.role)) return { ok: false, status: 403, message: "Peran Anda tidak diberi akses Asisten AI." };
  const featureOn = feature === "DOC_READ" ? settings.docRead : feature === "SUMMARY" ? settings.summary : settings.chat;
  if (!featureOn) return { ok: false, status: 403, message: `Fitur "${AI_FEATURE_LABEL[feature]}" dimatikan oleh Administrator.` };
  const usedToday = await prisma.aiUsageLog.count({ where: { userId: session.userId, createdAt: { gte: startOfTodayWib() } } });
  // 0 = tanpa batas harian
  if (settings.dailyLimit > 0 && usedToday >= settings.dailyLimit)
    return { ok: false, status: 429, message: `Batas ${settings.dailyLimit} permintaan AI per hari sudah tercapai. Coba lagi besok.` };
  return { ok: true, settings, usedToday };
}

/** Catat pemakaian: hanya metadata (fitur, ukuran, berhasil/gagal), tanpa isi pertanyaan atau dokumen. */
export async function logAiUsage(userId: string, feature: AiFeature, info: { ok: boolean; inputChars?: number; outputChars?: number; note?: string }) {
  await prisma.aiUsageLog
    .create({ data: { userId, feature, ok: info.ok, inputChars: info.inputChars ?? 0, outputChars: info.outputChars ?? 0, note: info.note?.slice(0, 200) } })
    .catch(() => {});
}
