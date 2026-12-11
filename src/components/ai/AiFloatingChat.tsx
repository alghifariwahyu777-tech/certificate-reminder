"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sparkles, X, Maximize2, MessageCircleQuestion } from "lucide-react";
import { FaqList } from "@/components/help/FaqList";
import { AiChat } from "@/components/ai/AiChat";
import { cn } from "@/lib/utils";

/**
 * Tombol bulat Bantuan di pojok kanan bawah setiap halaman: tab FAQ (selalu ada) dan
 * tab Tanya AI (bila Asisten AI aktif untuk peran ini). Tidak perlu berpindah halaman;
 * riwayat chat sama dengan halaman Asisten AI.
 */
export function AiFloatingChat({ userId, dailyLimit, aiEnabled }: { userId: string; dailyLimit: number; aiEnabled: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"ai" | "faq">(aiEnabled ? "ai" : "faq");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // tutup panel saat berpindah halaman lewat menu
  useEffect(() => setOpen(false), [pathname]);

  if (pathname === "/ai" && aiEnabled) return null;

  return (
    <>
      {open && (
        <div
          role="dialog"
          aria-label="Bantuan"
          className={cn(
            "fixed z-50 flex flex-col overflow-hidden border border-line bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900",
            // ponsel: hampir layar penuh; layar besar: panel di kanan bawah
            "inset-x-2 bottom-2 top-16 rounded-2xl sm:inset-x-auto sm:bottom-24 sm:right-6 sm:top-auto sm:h-[min(600px,calc(100vh-8rem))] sm:w-[400px]"
          )}
        >
          <div className="flex items-center justify-between gap-2 bg-brand-blueDark px-4 py-3 text-white">
            <div className="flex items-center gap-1 rounded-lg bg-white/10 p-0.5 text-[13px]" role="tablist">
              {aiEnabled && (
                <button type="button" role="tab" aria-selected={tab === "ai"} onClick={() => setTab("ai")} className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1", tab === "ai" ? "bg-white text-brand-blueDark" : "text-white/85 hover:text-white")}>
                  <Sparkles className="h-3.5 w-3.5" />
                  Tanya AI
                </button>
              )}
              <button type="button" role="tab" aria-selected={tab === "faq"} onClick={() => setTab("faq")} className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1", tab === "faq" ? "bg-white text-brand-blueDark" : "text-white/85 hover:text-white")}>
                <MessageCircleQuestion className="h-3.5 w-3.5" />
                FAQ
              </button>
            </div>
            <div className="flex items-center gap-1">
              <Link
                href={tab === "ai" ? "/ai" : "/guide#faq"}
                className="rounded p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
                title="Buka di halaman penuh"
                aria-label="Buka di halaman penuh"
              >
                <Maximize2 className="h-4 w-4" />
              </Link>
              <button type="button" onClick={() => setOpen(false)} className="rounded p-1.5 text-white/80 hover:bg-white/10 hover:text-white" aria-label="Tutup Asisten AI">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === "ai" && aiEnabled ? (
              <AiChat userId={userId} dailyLimit={dailyLimit} compact />
            ) : (
              <>
                <FaqList compact />
                {aiEnabled && (
                  <p className="px-4 pb-4 text-center text-xs text-slate-500">
                    Tidak menemukan jawabannya?{" "}
                    <button type="button" onClick={() => setTab("ai")} className="font-semibold text-accent hover:underline">
                      Tanya AI
                    </button>
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "fixed bottom-5 right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-brand-blueDark text-white shadow-lg transition hover:scale-105 hover:bg-[#0E3357] focus:outline-none focus-visible:ring-4 focus-visible:ring-accent/40 sm:bottom-6 sm:right-6",
          open && "max-sm:hidden"
        )}
        aria-label={open ? "Tutup bantuan" : "Buka bantuan"}
        title={aiEnabled ? "Bantuan dan Asisten AI" : "Bantuan (FAQ)"}
      >
        {open ? <X className="h-6 w-6" /> : aiEnabled ? <Sparkles className="h-6 w-6" /> : <MessageCircleQuestion className="h-6 w-6" />}
      </button>
    </>
  );
}
