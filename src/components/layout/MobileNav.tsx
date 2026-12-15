"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { type Role } from "@/lib/permissions";
import { NAV_GROUPS, isNavActive, visibleGroups } from "@/lib/nav";
import { SucofindoMark } from "@/components/brand/SucofindoLogo";
import { BranchSwitcher } from "@/components/branch/BranchSwitcher";
import { ThemeToggle } from "@/components/ThemeToggle";

type BranchProp = { isCentral: boolean; activeId: string | null; branches: { id: string; code: string; name: string }[] } | null;

export function MobileNav({ role, isBranchUser = false, clientFeatures = false, aiChat = false, branch = null }: { role: Role; isBranchUser?: boolean; clientFeatures?: boolean; aiChat?: boolean; branch?: BranchProp }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const groups = visibleGroups(NAV_GROUPS, { role, isBranchUser, clientFeatures, aiChat });

  // tutup saat pindah halaman; kunci gulir halaman di belakang dan tutup dengan Esc
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        onClick={() => setOpen(true)}
        aria-label="Buka menu"
        className="p-2 rounded hover:bg-slate-100 text-ink"
      >
        <Menu className="h-5 w-5" />
      </button>

      {open && typeof document !== "undefined" && createPortal(
        // dirender di body: header memakai backdrop-blur sehingga elemen fixed di dalamnya terpotong setinggi header
        <div className="fixed inset-0 z-[70] flex md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="flex h-full w-72 max-w-[85vw] flex-col bg-gradient-to-b from-[#1A5A8E] via-[#123F6B] to-[#0A2440] text-slate-300 flex flex-col">
            <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white shrink-0 p-1">
                  <SucofindoMark size={20} />
                </div>
                <div>
                  <p className="font-display font-semibold text-white text-sm leading-tight">SIMPRO</p>
                  <p className="text-[11px] text-sky-200/80 leading-snug mt-0.5">
                    Sistem Monitoring
                    <br />
                    Project Terintegrasi
                  </p>
                </div>
              </div>
              <button onClick={() => setOpen(false)} aria-label="Tutup menu" className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            {branch && (
              // di ponsel pemilih cabang tidak muat di header, jadi ditaruh di menu
              <div className="border-b border-white/10 px-4 py-3">
                <BranchSwitcher variant="drawer" isCentral={branch.isCentral} activeId={branch.activeId} branches={branch.branches} />
              </div>
            )}
            <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
              {groups.map((group, groupIndex) => (
                <div key={group.label || `group-${groupIndex}`} className={groupIndex > 0 ? "pt-3 mt-3 border-t border-white/10" : ""}>
                  {group.label && (
                    <p className="px-3 pb-1.5 text-xs font-medium text-sky-200/60">
                      {group.label}
                    </p>
                  )}
                  {group.items.map((item) => {
                    const active = isNavActive(pathname, item.href);
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        prefetch={false} // halaman dimuat saat diklik, tidak semuanya sekaligus di setiap halaman
                        onClick={() => setOpen(false)}
                        className={cn(
                          "flex items-center gap-3 rounded px-3 py-2.5 text-sm",
                          active ? "bg-white/[0.13] text-white font-semibold" : "text-sky-100/75"
                        )}
                      >
                        <Icon className="h-4 w-4" />
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
            {/* tombol mode gelap di luar form Keluar, supaya tidak ikut mengirim form */}
            <div className="flex items-center justify-between gap-2 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-white/10">
              <form action="/api/auth/logout" method="POST" className="flex-1">
                <button
                  type="submit"
                  className="flex w-full items-center gap-3 rounded px-3 py-2.5 text-sm text-slate-300"
                >
                  <LogOut className="h-4 w-4" />
                  Keluar
                </button>
              </form>
              <ThemeToggle className="text-sky-100 hover:bg-white/10 dark:text-sky-100 dark:hover:bg-white/10" />
            </div>
          </div>
          <div className="flex-1 bg-ink/40" onClick={() => setOpen(false)} />
        </div>,
        document.body
      )}
    </div>
  );
}
