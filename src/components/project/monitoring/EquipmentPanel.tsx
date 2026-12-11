"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Trash2, Wrench } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

type Item = {
  id: string;
  equipmentId: string;
  name: string;
  code: string;
  pic: string;
  condition: string | null;
  nextCalibrationDate: string;
  startDate: string | null;
  endDate: string | null;
  notes: string | null;
  warning: { tone: "bad" | "warn"; text: string } | null;
};

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" }) : "-");

/** Alat yang dipakai di project, dengan peringatan bila kalibrasi habis selama masa pakai. */
export function EquipmentPanel({ projectId }: { projectId: string }) {
  const { showToast } = useToast();
  const [items, setItems] = useState<Item[] | null>(null);
  const [available, setAvailable] = useState<{ id: string; label: string; expired: boolean }[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ equipmentId: "", startDate: "", endDate: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/projects/${projectId}/equipment`);
    if (!r.ok) return setItems([]);
    const d = await r.json();
    setItems(d.items);
    setAvailable(d.available);
    setCanManage(d.canManage);
  }, [projectId]);
  useEffect(() => {
    load();
  }, [load]);

  async function add() {
    setError(null);
    if (!form.equipmentId) return setError("Pilih alat terlebih dahulu.");
    setBusy(true);
    const r = await fetch(`/api/projects/${projectId}/equipment`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    setBusy(false);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setError(d.message || "Gagal menambahkan alat.");
    showToast("Alat ditambahkan ke project.", "success");
    setForm({ equipmentId: "", startDate: "", endDate: "", notes: "" });
    setAdding(false);
    load();
  }

  async function remove(it: Item) {
    const r = await fetch(`/api/projects/${projectId}/equipment?use=${it.id}`, { method: "DELETE" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return showToast(d.message || "Gagal melepas alat.", "error");
    showToast(`${it.name} dilepas dari project.`, "success");
    load();
  }

  const problems = (items ?? []).filter((i) => i.warning).length;

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
        <div>
          <h3 className="text-[15px] font-semibold text-ink dark:text-slate-100">Alat yang dipakai</h3>
          <p className="text-[12.5px] text-slate-500">
            Alat dari menu Kalibrasi Alat. Sistem memberi peringatan bila kalibrasinya habis sebelum masa pakai di project selesai.
            {problems > 0 && <span className="font-semibold text-signal-expired"> {problems} alat perlu perhatian.</span>}
          </p>
        </div>
        {canManage && !adding && (
          <Button variant="outline" onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" />
            Tambah alat
          </Button>
        )}
      </div>

      {adding && (
        <div className="mx-5 mt-3 grid gap-3 rounded-lg border border-line bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="eq-pick">Alat</Label>
            <Select id="eq-pick" value={form.equipmentId} onChange={(e) => setForm({ ...form, equipmentId: e.target.value })}>
              <option value="">Pilih alat</option>
              {available.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                  {a.expired ? " — kalibrasi habis" : ""}
                </option>
              ))}
            </Select>
            {available.length === 0 && <p className="mt-1 text-xs text-slate-500">Belum ada alat lain di cabang ini. Tambahkan di menu Kalibrasi Alat.</p>}
          </div>
          <div>
            <Label htmlFor="eq-start">Mulai dipakai (opsional)</Label>
            <Input id="eq-start" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="eq-end">Selesai dipakai (opsional)</Label>
            <Input id="eq-end" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            <p className="mt-1 text-xs text-slate-400">Kosong berarti sampai target selesai project.</p>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="eq-notes">Catatan (opsional)</Label>
            <Input id="eq-notes" value={form.notes} maxLength={300} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Mis. dipakai di lokasi tambang blok B" />
          </div>
          {error && <p className="text-sm text-signal-expired sm:col-span-2">{error}</p>}
          <div className="flex gap-2 sm:col-span-2">
            <Button onClick={add} disabled={busy}>
              {busy ? "Menyimpan..." : "Simpan"}
            </Button>
            <Button variant="outline" onClick={() => (setAdding(false), setError(null))}>
              Batal
            </Button>
          </div>
        </div>
      )}

      {items === null ? (
        <p className="px-5 py-6 text-sm text-slate-500">Memuat...</p>
      ) : items.length === 0 ? (
        <EmptyState className="py-8">
          <Wrench className="mx-auto mb-2 h-6 w-6 text-slate-300" />
          Belum ada alat yang dicatat untuk project ini.
        </EmptyState>
      ) : (
        <ul className="mt-3 divide-y divide-line dark:divide-slate-800">
          {items.map((it) => (
            <li key={it.id} className="flex flex-wrap items-start gap-3 px-5 py-3">
              <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", it.warning ? (it.warning.tone === "bad" ? "bg-signal-expiredBar" : "bg-signal-soonBar") : "bg-signal-activeBar")} />
              <div className="min-w-0 flex-1">
                <Link href={`/equipment/${it.equipmentId}`} className="text-[13.5px] font-medium text-ink hover:text-accent dark:text-slate-100">
                  {it.name}
                </Link>
                {it.code && <span className="ml-1.5 text-xs text-slate-400">{it.code}</span>}
                <p className="text-[12.5px] text-slate-500">
                  Kalibrasi berlaku sampai {fmt(it.nextCalibrationDate)}
                  {it.pic && `, PIC alat ${it.pic}`}
                  {(it.startDate || it.endDate) && `, dipakai ${fmt(it.startDate)} s.d. ${fmt(it.endDate)}`}
                </p>
                {it.warning && <p className={cn("mt-0.5 text-[12.5px] font-medium", it.warning.tone === "bad" ? "text-signal-expired" : "text-signal-soon")}>{it.warning.text}</p>}
                {it.notes && <p className="mt-0.5 text-[12.5px] text-slate-500">{it.notes}</p>}
              </div>
              {canManage && (
                <button type="button" onClick={() => remove(it)} className="rounded p-1.5 text-slate-400 hover:bg-signal-expiredBg hover:text-signal-expired" aria-label={`Lepas ${it.name} dari project`} title="Lepas dari project">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="h-2" />
    </Card>
  );
}
