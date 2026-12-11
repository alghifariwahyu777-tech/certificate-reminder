"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { Search, X, CornerDownLeft } from "lucide-react";
import { cn } from "@/lib/utils";

type Hit = { group: string; title: string; sub?: string; href: string };

/** Kotak cari di bilah atas. Tekan Ctrl+K (atau /) dari halaman mana pun. */
export function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName) || (e.target as HTMLElement)?.isContentEditable;
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setOpen(true);
      }
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
    else {
      setQ("");
      setHits([]);
    }
  }, [open]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setHits([]);
      return;
    }
    setLoading(true);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : { hits: [] }))
        .then((d) => {
          setHits(d.hits ?? []);
          setActive(0);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  const groups = useMemo(() => {
    const m = new Map<string, { hit: Hit; idx: number }[]>();
    hits.forEach((hit, idx) => m.set(hit.group, [...(m.get(hit.group) ?? []), { hit, idx }]));
    return [...m.entries()];
  }, [hits]);

  function go(h: Hit) {
    setOpen(false);
    router.push(h.href);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 items-center gap-2 rounded-lg border border-line bg-white px-2.5 text-sm text-slate-500 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 md:w-56 md:px-3"
        aria-label="Cari"
        title="Cari project, klien, karyawan, alat (Ctrl+K)"
      >
        <Search className="h-4 w-4" />
        <span className="hidden md:inline">Cari...</span>
        <kbd className="ml-auto hidden rounded border border-line px-1.5 text-[11px] text-slate-400 dark:border-slate-700 md:inline">Ctrl K</kbd>
      </button>

      {open &&
        createPortal(
        <div className="fixed inset-0 z-[60] flex items-start justify-center bg-slate-900/40 px-4 pt-[10vh]" onMouseDown={() => setOpen(false)}>
          <div
            role="dialog"
            aria-label="Pencarian"
            className="w-full max-w-xl overflow-hidden rounded-xl border border-line bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-line px-4 dark:border-slate-700">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                ref={inputRef}
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") (e.preventDefault(), setActive((a) => Math.min(a + 1, hits.length - 1)));
                  if (e.key === "ArrowUp") (e.preventDefault(), setActive((a) => Math.max(a - 1, 0)));
                  if (e.key === "Enter" && hits[active]) go(hits[active]);
                }}
                placeholder="Cari project, klien, karyawan, alat, nomor dokumen, atau menu"
                className="h-12 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-slate-400 dark:text-slate-100"
              />
              <button type="button" onClick={() => setOpen(false)} className="rounded p-1 text-slate-400 hover:text-ink" aria-label="Tutup">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto py-2">
              {q.trim().length < 2 ? (
                <p className="px-4 py-6 text-center text-sm text-slate-500">Ketik minimal 2 huruf. Hasil mengikuti cabang yang sedang Anda lihat.</p>
              ) : loading && hits.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-slate-500">Mencari...</p>
              ) : hits.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-slate-500">Tidak ada yang cocok dengan &ldquo;{q.trim()}&rdquo;.</p>
              ) : (
                groups.map(([group, items]) => (
                  <div key={group} className="pb-1">
                    <p className="px-4 pb-1 pt-2 text-xs font-semibold text-slate-400">{group}</p>
                    {items.map(({ hit, idx }) => (
                      <button
                        key={idx}
                        type="button"
                        onMouseEnter={() => setActive(idx)}
                        onClick={() => go(hit)}
                        className={cn("flex w-full items-center gap-3 px-4 py-2 text-left", idx === active ? "bg-accent/10" : "hover:bg-slate-50 dark:hover:bg-slate-800")}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-ink dark:text-slate-100">{hit.title}</span>
                          {hit.sub && <span className="block truncate text-xs text-slate-500">{hit.sub}</span>}
                        </span>
                        {idx === active && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
                      </button>
                    ))}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>,
          document.body
        )}
    </>
  );
}
