"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { Notice } from "@/components/ui/Notice";
import type { TemplateMeta } from "@/lib/file-templates";

const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB` : `${Math.round(n / 1024)} KB`);
const fmtDate = (s: string) => new Date(s).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

/** Template RAB Sucofindo yang dapat diunduh semua pengguna saat membuat atau merevisi RAB project. */
export function RabTemplateForm({ initial, canManage }: { initial: TemplateMeta; canManage: boolean }) {
  const { showToast } = useToast();
  const [meta, setMeta] = useState<TemplateMeta>(initial);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload() {
    if (!file) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/templates/rab", { method: "PUT", body: fd });
    const b = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(b.message || "Gagal mengunggah template.");
    setMeta(b.template);
    setFile(null);
    showToast("Template RAB tersimpan. Semua pengguna sekarang dapat mengunduhnya.");
  }

  async function remove() {
    if (!window.confirm("Hapus template RAB? Pengguna tidak dapat mengunduhnya lagi sampai template baru diunggah.")) return;
    setBusy(true);
    const res = await fetch("/api/templates/rab", { method: "DELETE" });
    setBusy(false);
    if (!res.ok) return setError("Gagal menghapus template.");
    setMeta(null);
    showToast("Template RAB dihapus.");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Template RAB</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Berkas RAB resmi Sucofindo (.xlsm atau .xlsx) yang diunduh pengguna lewat tombol <strong>Unduh template RAB</strong> saat membuat project atau mengunggah RAB. Berkas disimpan di database, tidak di kode aplikasi, dan hanya dapat diunduh pengguna yang sudah masuk.
        </p>
        {meta ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line px-4 py-3 dark:border-slate-700">
            <FileSpreadsheet className="h-5 w-5 text-brand-blue" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-medium text-ink dark:text-slate-100">{meta.fileName}</p>
              <p className="text-xs text-slate-500">
                {fmtSize(meta.size)} · diunggah {fmtDate(meta.uploadedAt)}
                {meta.uploadedBy ? ` oleh ${meta.uploadedBy}` : ""}
              </p>
            </div>
            <a href="/api/templates/rab" className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent hover:underline">
              <Download className="h-4 w-4" />
              Unduh
            </a>
          </div>
        ) : (
          <Notice tone="warning">Template RAB belum diunggah. Pengguna belum dapat mengunduh template saat membuat project.</Notice>
        )}
        {canManage && (
          <div className="space-y-2">
            <label className="relative flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-line px-4 py-3 hover:border-accent dark:border-slate-700">
              <FileSpreadsheet className="h-5 w-5 text-accent" />
              <span className="flex-1 truncate text-[13px] text-ink dark:text-slate-100">{file ? file.name : meta ? "Pilih berkas pengganti (.xlsm / .xlsx)" : "Pilih berkas template RAB (.xlsm / .xlsx)"}</span>
              <input
                type="file"
                accept=".xlsx,.xlsm"
                className="sr-only"
                onChange={(e) => {
                  setFile(e.target.files?.[0] || null);
                  setError(null);
                }}
              />
            </label>
            {error && <Notice tone="danger">{error}</Notice>}
            <div className="flex justify-end gap-2">
              {meta && (
                <Button variant="outline" onClick={remove} disabled={busy}>
                  <Trash2 className="h-4 w-4" />
                  Hapus
                </Button>
              )}
              <Button disabled={!file} isLoading={busy} onClick={upload}>
                {meta ? "Ganti template" : "Unggah template"}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
