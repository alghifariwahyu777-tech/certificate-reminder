"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileSpreadsheet } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { useToast } from "@/components/ui/Toast";
import { Pill } from "@/components/hr/ui";
import type { EmployeeImportSummary } from "@/lib/employee-excel";

/** Impor pegawai dan kontrak terakhir dari Excel: periksa dulu, lalu simpan. */
export function EmployeeImport({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<EmployeeImportSummary | null>(null);

  async function run(save: boolean) {
    if (!file) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("save", save ? "1" : "0");
    const res = await fetch("/api/employees/import", { method: "POST", body: fd });
    setBusy(false);
    const b = await res.json().catch(() => ({}));
    if (!res.ok) return setError(b.message || "Gagal membaca file.");
    setSummary(b.summary);
    if (save) {
      showToast(`${b.summary.created} pegawai baru, ${b.summary.updated} diperbarui.`);
      router.refresh();
      onClose();
    }
  }

  const ok = summary ? summary.created + summary.updated : 0;

  return (
    <Modal isOpen onClose={onClose} title="Impor pegawai dari Excel" maxWidth="max-w-2xl">
      <div className="space-y-4">
        <p className="text-[13px] text-slate-600 dark:text-slate-300">
          Satu baris untuk satu pegawai, beserta kontrak terakhirnya bila PTT. Pegawai yang sudah ada dicocokkan dengan NPP, NIK, lalu email, dan sel kosong tidak menghapus data lama.
        </p>
        <a href="/api/employees/import/template" className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-accent hover:underline">
          <Download className="h-4 w-4" />
          Unduh template Excel
        </a>
        <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-line px-4 py-3 hover:border-accent dark:border-slate-700">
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
              {summary.totalRows} baris dibaca: {summary.created} pegawai baru, {summary.updated} diperbarui, {summary.contracts} kontrak akan dicatat
              {summary.errors ? `, ${summary.errors} baris galat dan akan dilewati` : ""}.
            </Notice>
            <div className="max-h-72 overflow-y-auto rounded-lg border border-line dark:border-slate-800">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-white dark:bg-slate-900">
                  <tr className="th-row">
                    <th className="px-3 py-2 font-semibold">Baris</th>
                    <th className="px-3 py-2 font-semibold">Pegawai</th>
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
                          <span className="flex flex-wrap gap-1">
                            <Pill tone={r.action === "BARU" ? "good" : "accent"}>{r.action === "BARU" ? "Pegawai baru" : "Diperbarui"}</Pill>
                            {r.contract && r.contract !== "SAMA" && <Pill tone="accent">{r.contract === "BARU" ? "Kontrak baru" : "Kontrak diperbarui"}</Pill>}
                            {r.contract === "SAMA" && <Pill tone="muted">Kontrak sudah ada</Pill>}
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
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          {!summary ? (
            <Button disabled={!file} isLoading={busy} onClick={() => run(false)}>
              Periksa file
            </Button>
          ) : (
            <Button disabled={!ok} isLoading={busy} onClick={() => run(true)}>
              Simpan {ok} pegawai
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
