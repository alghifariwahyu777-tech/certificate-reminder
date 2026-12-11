"use client";

import { cn } from "@/lib/utils";
import { LEVEL_TONE, levelText, type ExpiryLevel, LEVEL_LABEL } from "@/lib/hr-shared";

const TONE_CLASS = {
  good: "text-signal-active bg-signal-activeBg border-signal-activeBorder dark:bg-signal-active/10 dark:border-signal-active/30",
  warn: "text-signal-soon bg-signal-soonBg border-signal-soonBorder dark:bg-signal-soon/10 dark:border-signal-soon/30",
  bad: "text-signal-expired bg-signal-expiredBg border-signal-expiredBorder dark:bg-signal-expired/10 dark:border-signal-expired/30",
  muted: "text-slate-500 bg-slate-100 border-slate-200 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400",
  accent: "text-accent bg-[#EEF5FB] border-[#C9DDF0] dark:bg-accent/10 dark:border-accent/30",
} as const;
export type BadgeTone = keyof typeof TONE_CLASS;

/** The one status pill: same colours for every module (kontrak, asesmen, brevet, kalibrasi). */
export function Pill({ tone, children, title, className }: { tone: BadgeTone; children: React.ReactNode; title?: string; className?: string }) {
  return (
    <span title={title} className={cn("stamp-badge whitespace-nowrap", TONE_CLASS[tone], className)}>
      {children}
    </span>
  );
}

/** Masa berlaku: label + "23 hari lagi", tanggal di tooltip. */
export function LevelPill({ level, days, date }: { level: ExpiryLevel; days: number | null; date?: string | null }) {
  const label = LEVEL_LABEL[level];
  return (
    <Pill tone={LEVEL_TONE[level]} title={date ? `Berakhir ${date}` : undefined}>
      {/* sudah berakhir: cukup "Berakhir 12 hari lalu"; H-30/H-60: "H-30, 10 hari lagi" */}
      {days !== null && level === "Expired" ? levelText(level, days) : days !== null && level !== "Aktif" && level !== "Belum Ada" ? `${label}, ${levelText(level, days)}` : label}
    </Pill>
  );
}

export const TYPE_TONE: Record<string, BadgeTone> = { PT: "accent", "PTT Reguler": "good", "PTT Proyek": "warn", LS: "muted" };

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-slate-500">{label}</dt>
      <dd className="mt-0.5 break-words text-[13.5px] text-ink dark:text-slate-100">{children || <span className="text-slate-400">-</span>}</dd>
    </div>
  );
}

export function idr(v: number | string | null | undefined): string {
  if (v === null || v === undefined || v === "") return "-";
  return `Rp ${Number(v).toLocaleString("id-ID")}`;
}
