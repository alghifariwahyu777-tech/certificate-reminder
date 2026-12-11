"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, ChevronsLeft, ChevronsRight, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { type Role } from "@/lib/permissions";
import { NAV_GROUPS, isNavActive, visibleGroups } from "@/lib/nav";
import { SucofindoMark } from "@/components/brand/SucofindoLogo";

const COLLAPSE_STORAGE_KEY = "sidebar-collapsed";

export function Sidebar({ role, isBranchUser = false, clientFeatures = false, aiChat = false }: { role: Role; isBranchUser?: boolean; clientFeatures?: boolean; aiChat?: boolean }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Read the saved preference after mount only, so server-rendered markup
  // (which has no access to localStorage) matches the client's first
  // render — avoids a hydration mismatch warning.
  useEffect(() => {
    const saved = window.localStorage.getItem(COLLAPSE_STORAGE_KEY);
    if (saved === "1") setCollapsed(true);
    setHydrated(true);
  }, []);

  // Collapsible groups: the group holding the current page is always open; others remember the user's choice.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("sidebar-groups");
      if (saved) setOpenGroups(JSON.parse(saved));
    } catch {
      /* ignore */
    }
  }, []);
  const groupHasActive = (g: { items: { href: string }[] }) => g.items.some((i) => isNavActive(pathname, i.href));
  const isGroupOpen = (g: { label: string | null; items: { href: string }[] }) => groupHasActive(g) || (openGroups[g.label as string] ?? true);
  function toggleGroup(label: string) {
    setOpenGroups((prev) => {
      const g = NAV_GROUPS.find((x) => x.label === label);
      const next = { ...prev, [label]: !(g ? isGroupOpen(g) : false) };
      try {
        window.localStorage.setItem("sidebar-groups", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? "1" : "0");
      return next;
    });
  }

  const groups = visibleGroups(NAV_GROUPS, { role, isBranchUser, clientFeatures, aiChat });

  return (
    <aside
      className={cn(
        "hidden md:flex md:flex-col bg-gradient-to-b from-[#1A5A8E] via-[#123F6B] to-[#0A2440] text-slate-300 h-screen shrink-0 sticky top-0 z-40 transition-[width] duration-150",
        hydrated ? (collapsed ? "md:w-[68px]" : "md:w-60") : "md:w-60"
      )}
    >
      <div className="flex items-center gap-2 pl-4 pr-5 py-4 border-b border-white/10 relative">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white shrink-0 p-1">
          <SucofindoMark size={20} />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="font-display font-semibold text-white text-sm leading-tight">
              SIMPRO
            </p>
            <p className="text-[11px] text-sky-200/80 leading-snug mt-0.5">
              Sistem Monitoring
              <br />
              Project Terintegrasi
            </p>
          </div>
        )}
        <button
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Perluas sidebar" : "Perkecil sidebar"}
          title={collapsed ? "Perluas sidebar" : "Perkecil sidebar"}
          className="absolute -right-3.5 top-1/2 -translate-y-1/2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-brand-blue text-white border-2 border-white hover:bg-[#1A5A8E] hover:text-white shadow-md transition-colors"
        >
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto overflow-x-hidden">
        {groups.map((group, groupIndex) => (
          <div key={group.label || `group-${groupIndex}`} className={groupIndex > 0 ? "pt-2 mt-2 border-t border-white/10" : ""}>
            {group.label && !collapsed && (
              <button
                type="button"
                onClick={() => toggleGroup(group.label as string)}
                aria-expanded={isGroupOpen(group)}
                className="flex w-full items-center justify-between rounded-md px-3 pb-1.5 text-xs font-medium text-sky-200/60 hover:text-sky-100"
              >
                {group.label}
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", !isGroupOpen(group) && "-rotate-90")} />
              </button>
            )}
            {(collapsed || !group.label || isGroupOpen(group)) && group.items.map((item) => {
              const active = isNavActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false} // halaman dimuat saat diklik, tidak semuanya sekaligus di setiap halaman
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-1.5 text-[13.5px] transition-colors",
                    collapsed && "justify-center px-0",
                    active
                      ? "bg-white/[0.13] text-white font-semibold"
                      : "text-sky-100/75 hover:bg-white/[0.07] hover:text-white"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <form action="/api/auth/logout" method="POST" className="px-3 py-3 border-t border-white/10">
        <button
          type="submit"
          title={collapsed ? "Keluar" : undefined}
          className={cn(
            "flex w-full items-center gap-3 rounded px-3 py-2.5 text-sm text-slate-400 hover:bg-white/5 hover:text-slate-200 transition-colors",
            collapsed && "justify-center px-0"
          )}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && "Keluar"}
        </button>
      </form>
    </aside>
  );
}
