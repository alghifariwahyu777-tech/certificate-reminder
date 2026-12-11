"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarRange, ChevronDown, FileSpreadsheet, Receipt, Wallet } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ExcelImportDialog } from "@/components/ui/ExcelImportDialog";
import { CostImportDialog } from "@/components/project/monitoring/CostImportDialog";

type Kind = "cost" | "terms" | "activities";

/**
 * Satu tombol "Impor Excel" untuk banyak project sekaligus (dicocokkan dengan nomor project):
 * biaya dan RAB, termin dan invoice, serta kegiatan Gantt.
 */
export function ProjectImportButtons({ cost, terms, activities }: { cost: boolean; terms: boolean; activities: boolean }) {
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState<Kind | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  const items = [
    cost && { k: "cost" as const, icon: Wallet, title: "Biaya dan RAB", desc: "Realisasi biaya per project dari Excel" },
    terms && { k: "terms" as const, icon: Receipt, title: "Termin dan invoice", desc: "Rencana tagih, invoice, dan pembayaran" },
    activities && { k: "activities" as const, icon: CalendarRange, title: "Kegiatan (Gantt)", desc: "Jadwal kegiatan dan realisasinya" },
  ].filter(Boolean) as { k: Kind; icon: typeof Wallet; title: string; desc: string }[];
  if (!items.length) return null;

  return (
    <div className="relative" ref={ref}>
      <Button variant="outline" className="w-full" onClick={() => setMenu((v) => !v)} aria-haspopup="menu" aria-expanded={menu}>
        <FileSpreadsheet className="h-4 w-4" />
        Impor Excel
        <ChevronDown className="h-4 w-4" />
      </Button>
      {menu && (
        <div role="menu" className="absolute right-0 z-30 mt-1.5 w-72 overflow-hidden rounded-lg border border-line bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
          {items.map((it) => (
            <button
              key={it.k}
              role="menuitem"
              type="button"
              onClick={() => {
                setMenu(false);
                setOpen(it.k);
              }}
              className="flex w-full items-start gap-3 px-3.5 py-2.5 text-left hover:bg-slate-50 focus:bg-slate-50 focus:outline-none dark:hover:bg-slate-800 dark:focus:bg-slate-800"
            >
              <it.icon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>
                <span className="block text-[13.5px] font-semibold text-ink dark:text-slate-100">{it.title}</span>
                <span className="block text-[12px] text-slate-500">{it.desc}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {cost && <CostImportDialog openExternal={open === "cost"} onCloseExternal={() => setOpen(null)} />}
      {open === "terms" && (
        <ExcelImportDialog
          title="Impor termin dan invoice dari Excel"
          intro="Satu baris untuk satu termin, dicocokkan dengan Nomor Project. Status dibaca dari tanggal: ada Tanggal Bayar berarti dibayar, ada Tanggal Invoice berarti ditagih. Termin dengan nama sama di project yang sama diperbarui."
          endpoint="/api/projects/import/terms"
          templateHref="/api/projects/import/terms/template"
          noun="termin"
          onClose={() => setOpen(null)}
        />
      )}
      {open === "activities" && (
        <ExcelImportDialog
          title="Impor kegiatan Gantt dari Excel"
          intro="Satu baris untuk satu kegiatan, dicocokkan dengan Nomor Project. Rencana Selesai wajib; Realisasi (%) opsional dan langsung menggerakkan Gantt dan Kurva S. Project sederhana tidak memakai kegiatan."
          endpoint="/api/projects/import/activities"
          templateHref="/api/projects/import/activities/template"
          noun="kegiatan"
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
