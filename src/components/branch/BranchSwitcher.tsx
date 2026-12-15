"use client";

import { useState } from "react";
import { MapPin } from "lucide-react";
import { useToast } from "@/components/ui/Toast";

type B = { id: string; code: string; name: string };

/**
 * Pemilih cabang di header. Pengguna pusat memilih "Semua cabang" atau satu cabang;
 * pengguna cabang hanya melihat nama cabangnya.
 */
export function BranchSwitcher({ isCentral, activeId, branches, variant = "header" }: { isCentral: boolean; activeId: string | null; branches: B[]; variant?: "header" | "drawer" }) {
  const drawer = variant === "drawer";
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  if (!isCentral) {
    const b = branches[0];
    if (!b) return null;
    if (drawer)
      return (
        <p className="flex items-center gap-2 rounded-md bg-white/10 px-3 py-2 text-[13px] font-medium text-white">
          <MapPin className="h-3.5 w-3.5 text-sky-200" />
          {b.name}
        </p>
      );
    return (
      <span className="hidden md:inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-2.5 py-1.5 text-[12.5px] font-medium text-ink dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200" title="Data yang tampil hanya milik cabang ini">
        <MapPin className="h-3.5 w-3.5 text-accent" />
        {b.name}
      </span>
    );
  }
  if (branches.length < 2 && !activeId) return null;

  async function change(id: string) {
    setBusy(true);
    const res = await fetch("/api/branch-view", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ branchId: id || null }) });
    if (!res.ok) {
      setBusy(false);
      showToast((await res.json().catch(() => ({}))).message || "Gagal mengganti cabang.", "error");
      return;
    }
    // muat ulang penuh: banyak daftar menyimpan datanya sendiri di layar, jadi refresh biasa
    // tidak mengganti isinya dengan data cabang yang baru dipilih
    window.location.reload();
  }

  return (
    <label className={drawer ? "relative flex items-center" : "relative hidden md:flex items-center"} title="Pilih cabang yang ingin dilihat">
      <MapPin className={drawer ? "pointer-events-none absolute left-3 h-3.5 w-3.5 text-sky-200" : "pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-accent"} />
      <span className="sr-only">Cabang</span>
      <select
        value={activeId || ""}
        disabled={busy}
        onChange={(e) => change(e.target.value)}
        className={drawer
          ? "h-10 w-full appearance-none truncate rounded-md border border-white/20 bg-white/10 pl-8 pr-8 text-[13px] font-medium text-white outline-none focus:border-white/50 disabled:opacity-60 [&>option]:text-ink"
          : "h-9 max-w-[13rem] appearance-none truncate rounded-md border border-line bg-white pl-7 pr-7 text-[12.5px] font-medium text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"}
      >
        <option value="">Semua cabang</option>
        {branches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
      <svg className={drawer ? "pointer-events-none absolute right-3 h-3.5 w-3.5 text-sky-200" : "pointer-events-none absolute right-2 h-3.5 w-3.5 text-slate-400"} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 111.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z" clipRule="evenodd" />
      </svg>
    </label>
  );
}
