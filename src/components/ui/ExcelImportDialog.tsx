"use client";

import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { useToast } from "@/components/ui/Toast";
import type { SimpleImportSummary } from "@/lib/excel-import-shared";

/** Dialog impor Excel bersama: unduh template, periksa file, lalu simpan. */
export function ExcelImportDialog({ title, intro, endpoint, templateHref, noun, onClose }: { title: string; intro: string; endpoint: string; templateHref: string; noun: string; onClose: () => void }) {
  const { showToast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<SimpleImportSummary | null>(null);
  const [branch, setBranch] = useState<string | null>(null);
  const [savedWithErrors, setSavedWithErrors] = useState(false);

  async function run(save: boolean) {
    if (!file) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("save", save ? "1" : "0");
    const res = await fetch(endpoint, { method: "POST", body: fd });
    setBusy(false);
    const b = await res.json().catch(() => ({}));
    if (!res.ok) return setError(b.message || "Gagal membaca file.");
    setSummary(b.summary);
    setBranch(b.branch ?? null);
    if (save) {
      showToast(`${b.summary.created} ${noun} baru, ${b.summary.updated} diperbarui.`);
      // sebagian baris gagal: tampilkan dulu alasannya; muat ulang saat pengguna menekan Selesai
      if (b.summary.errors) return setSavedWithErrors(true);
      // daftar di halaman memegang data awal di state, jadi muat ulang penuh agar hasil impor tampil
      window.location.reload();
    }
  }

  const ok = summary ? summary.created + summary.updated : 0;

  return (
    <Modal isOpen onClose={onClose} title={title} maxWidth="max-w-2xl">
      <div className="space-y-4">
        <p className="text-[13px] text-slate-600 dark:text-slate-300">{intro}</p>
        <a href={templateHref} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-accent hover:underline">
          <Download className="h-4 w-4" />
          Unduh template Excel
        </a>
        <label className="relative flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-line px-4 py-3 hover:border-accent dark:border-slate-700">
          <FileSpreadsheet className="h-5 w-5 text-accent" />
          <span className="flex-1 truncate text-[13px] text-ink dark:text-slate-100">{file ? file.name : "Pilih file .xlsx"}</span>
          <input
            type="file"
            accept=".xlsx"
            className="sr-only"
            onChange={(e) => {
              setFile(e.target.files?.[0] || null);
              setSummary(null);
              setError(null);
            }}
          />
        </label>
        {error && <Notice tone="danger">{error}</Notice>}

        {summary && (
          <div className="space-y-3">
            <Notice tone={summary.errors ? "warning" : "success"}>
              {savedWithErrors ? "Tersimpan: " : `${summary.totalRows} baris dibaca: `}
              {summary.created} {noun} baru, {summary.updated} diperbarui
              {summary.errors ? (savedWithErrors ? `, ${summary.errors} gagal (lihat alasannya di bawah)` : `, ${summary.errors} galat dan akan dilewati`) : ""}.{branch ? ` Data masuk ke ${branch}.` : ""}
            </Notice>
            <div className="max-h-72 overflow-y-auto rounded-lg border border-line dark:border-slate-800">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-white dark:bg-slate-900">
                  <tr className="th-row">
                    <th className="px-3 py-2 font-semibold">Baris</th>
                    <th className="px-3 py-2 font-semibold">Nama</th>
                    <th className="px-3 py-2 font-semibold">Hasil</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.rows.map((r) => (
                    <tr key={r.row} className="border-t border-line/70 align-top dark:border-slate-800">
                      <td className="px-3 py-2 font-mono text-slate-500">{r.row}</td>
                      <td className="px-3 py-2 text-ink dark:text-slate-100">{r.name}</td>
                      <td className="px-3 py-2">
                        {r.action === "GALAT" ? (
                          <span className="text-signal-expired">{r.message}</span>
                        ) : (
                          <span className={r.action === "BARU" ? "font-medium text-signal-active" : "font-medium text-accent"}>
                            {r.action === "BARU" ? "Baru" : "Diperbarui"}
                            {r.message && <span className="ml-1 font-normal text-slate-500">({r.message})</span>}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2">
          {savedWithErrors ? (
            <Button onClick={() => window.location.reload()}>Selesai</Button>
          ) : (
          <>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          {!summary ? (
            <Button disabled={!file} isLoading={busy} onClick={() => run(false)}>
              Periksa file
            </Button>
          ) : (
            <Button disabled={!ok} isLoading={busy} onClick={() => run(true)}>
              Simpan {ok} {noun}
            </Button>
          )}
          </>
          )}
        </div>
      </div>
    </Modal>
  );
}
