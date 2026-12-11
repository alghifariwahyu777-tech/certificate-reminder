"use client";

import { useState } from "react";
import { CheckCircle2, Gauge } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { Notice } from "@/components/ui/Notice";
import { formatPercent } from "@/lib/project-monitoring-shared";
import { fmtDate, useMonitoringApi } from "./shared";
import type { ProjectMonitoringDTO } from "./types";

const STEPS = [0, 25, 50, 75, 100];

/**
 * Project sederhana (jasa singkat/ritel): tanpa Gantt dan Kurva S.
 * PIC cukup mengisi persen progres, atau langsung menandai selesai.
 */
export function SimpleProgressCard({ data }: { data: ProjectMonitoringDTO }) {
  const { send, busy } = useMonitoringApi();
  const s = data.summary;
  const [pct, setPct] = useState<number>(Math.round(s.actualPercent));
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const canEdit = data.rights.project && data.status === "ONGOING";
  const last = data.reports.find((r) => r.source !== "ACTIVITY");

  async function save(value: number) {
    setError(null);
    const msg = await send("POST", `/api/projects/${data.projectId}/quick-progress`, { actualPercent: value, summary: note || undefined }, value >= 100 ? "Project ditandai selesai." : `Progres disimpan: ${value}%.`);
    if (msg) setError(msg);
    else setNote("");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Gauge className="h-4 w-4 text-accent" />
          Progres project
        </CardTitle>
        <p className="mt-0.5 text-[12.5px] text-slate-500">Project sederhana: tanpa jadwal kegiatan dan Kurva S. Isi persen pekerjaan yang sudah selesai, atau tandai selesai bila pekerjaan sudah beres.</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="mb-1.5 flex items-baseline justify-between">
            <span className="font-display text-3xl font-semibold text-ink dark:text-slate-100">{formatPercent(data.status === "COMPLETED" ? 100 : s.actualPercent, 0)}</span>
            <span className="text-[12.5px] text-slate-500">{last ? `Diperbarui ${fmtDate(last.reportDate)}${last.createdBy ? ` oleh ${last.createdBy}` : ""}` : "Belum ada pembaruan progres"}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${data.status === "COMPLETED" ? 100 : s.actualPercent}%` }} />
          </div>
        </div>

        {data.status === "COMPLETED" && <Notice tone="success">Project sudah selesai.</Notice>}

        {canEdit && (
          <div className="space-y-3 border-t border-line pt-4 dark:border-slate-800">
            <div>
              <Label htmlFor="simple-pct">Progres sekarang</Label>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                {STEPS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setPct(v)}
                    className={`rounded-full border px-3 py-1 text-[13px] font-medium transition ${pct === v ? "border-accent bg-accent/10 text-accent" : "border-line text-slate-600 hover:border-accent dark:border-slate-700 dark:text-slate-300"}`}
                  >
                    {v}%
                  </button>
                ))}
                <div className="flex items-center gap-1">
                  <Input id="simple-pct" type="number" min={0} max={100} value={pct} onChange={(e) => setPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} className="w-20" />
                  <span className="text-[13px] text-slate-500">%</span>
                </div>
              </div>
            </div>
            <div>
              <Label htmlFor="simple-note">Catatan (opsional)</Label>
              <Input id="simple-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: sampling selesai, menunggu hasil lab" maxLength={1000} />
            </div>
            {error && <Notice tone="danger">{error}</Notice>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" isLoading={busy} onClick={() => save(pct)} disabled={pct >= 100}>
                Simpan progres
              </Button>
              <Button isLoading={busy} onClick={() => save(100)}>
                <CheckCircle2 className="h-4 w-4" />
                Tandai selesai
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
