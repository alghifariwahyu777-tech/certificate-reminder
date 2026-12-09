"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";

/** Tautan unduh template RAB Sucofindo; menyesuaikan bila template belum diunggah Admin pusat. */
export function RabTemplateLink({ className = "" }: { className?: string }) {
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  useEffect(() => {
    let alive = true;
    fetch("/api/templates/rab?meta=1")
      .then((r) => (r.ok ? r.json() : { template: null }))
      .then((b) => alive && setState(b.template ? "ready" : "missing"))
      .catch(() => alive && setState("missing"));
    return () => {
      alive = false;
    };
  }, []);
  if (state === "loading") return null;
  if (state === "missing")
    return <p className={`text-xs text-slate-500 ${className}`}>Template RAB belum disediakan. Administrator pusat dapat mengunggahnya di Pengaturan.</p>;
  return (
    <a href="/api/templates/rab" className={`inline-flex items-center gap-1.5 text-[13px] font-semibold text-accent hover:underline ${className}`}>
      <Download className="h-4 w-4" />
      Unduh template RAB Sucofindo
    </a>
  );
}
