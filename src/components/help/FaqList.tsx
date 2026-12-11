"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { FAQ, FAQ_GROUPS, searchFaq } from "@/lib/faq";
import { cn } from "@/lib/utils";

/** Daftar FAQ dengan kotak cari. Dipakai di panel Bantuan dan halaman Panduan. */
export function FaqList({ compact = false }: { compact?: boolean }) {
  const [q, setQ] = useState("");
  const searching = q.trim().length > 1;
  const list = useMemo(() => (searching ? searchFaq(q, 12) : FAQ), [q, searching]);
  const groups: (string | null)[] = searching ? [null] : FAQ_GROUPS;

  return (
    <div className={cn("space-y-3", compact && "p-4")}>
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari pertanyaan, mis. termin, RAB, kata sandi"
          aria-label="Cari pertanyaan"
          className="h-10 w-full rounded-lg border border-line bg-white pl-9 pr-3 text-sm text-ink outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
      </label>
      {list.length === 0 && <p className="py-6 text-center text-sm text-slate-500">Belum ada jawaban untuk itu. Coba kata lain atau buka Panduan.</p>}
      {groups.map((g) => {
        const items = g ? list.filter((f) => f.group === g) : list;
        if (!items.length) return null;
        return (
          <div key={g ?? "hasil"}>
            {g && <p className="mb-1 mt-2 text-xs font-semibold text-slate-500">{g}</p>}
            <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900">
              {items.map((f) => (
                <details key={f.id} className="group">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-3 px-3.5 py-2.5 text-sm font-medium text-ink hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800 [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span className="mt-0.5 shrink-0 text-base leading-none text-slate-400 transition group-open:rotate-45">+</span>
                  </summary>
                  <p className="px-3.5 pb-3 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
