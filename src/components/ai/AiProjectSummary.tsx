"use client";

import { useState } from "react";
import { Sparkles, X } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useAiFeatures } from "@/components/ai/useAiFeatures";
import { RichText } from "@/components/ai/RichText";

/** Tombol "Ringkas dengan AI" di Ringkasan project. Tidak tampil bila fitur AI tidak aktif. */
export function AiProjectSummary({ projectId }: { projectId: string }) {
  const { SUMMARY } = useAiFeatures();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!SUMMARY) return null;

  async function run() {
    setBusy(true);
    setError(null);
    const r = await fetch("/api/ai/project-summary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(d.message || "Ringkasan gagal dibuat.");
    setText(d.summary);
  }

  if (!text && !error)
    return (
      <div className="flex justify-end">
        <Button variant="outline" size="sm" isLoading={busy} onClick={run}>
          <Sparkles className="h-4 w-4 text-accent" />
          {busy ? "Membuat ringkasan..." : "Ringkas dengan AI"}
        </Button>
      </div>
    );

  return (
    <Card className="border-accent/30">
      <div className="flex items-start justify-between gap-3 px-5 pt-4">
        <p className="flex items-center gap-2 text-[15px] font-semibold text-ink dark:text-slate-100">
          <Sparkles className="h-4 w-4 text-accent" />
          Ringkasan AI
        </p>
        <button type="button" onClick={() => (setText(null), setError(null))} className="rounded p-1 text-slate-400 hover:text-ink" aria-label="Tutup ringkasan">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="px-5 pb-4 pt-2">
        {error ? (
          <p className="text-sm text-signal-expired">{error}</p>
        ) : (
          <div className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
            <RichText text={text ?? ""} />
          </div>
        )}
        <p className="mt-3 text-xs text-slate-400">Dibuat AI dari data project ini. Bisa keliru; angka resmi tetap yang tampil di halaman ini.</p>
      </div>
    </Card>
  );
}
