"use client";

import { useState } from "react";
import { Sparkles, FileText } from "lucide-react";
import { Card, CardContent } from "@/components/ui/Card";
import { useAiFeatures } from "@/components/ai/useAiFeatures";

export type ContractFields = {
  projectNumber: string;
  projectName: string;
  clientName: string;
  contractValue: number | null;
  startDate: string;
  targetEndDate: string;
  description: string;
  terms: { name: string; percent: number | null; amount: number | null; condition: string }[];
  note: string;
  redacted: number;
  pages: number;
};

const rp = (n: number) => `Rp ${n.toLocaleString("id-ID")}`;

/** Unggah PDF kontrak, AI mengisi form. Tidak tampil bila fitur tidak aktif. Dokumen tidak disimpan. */
export function AiContractReader({ onFill }: { onFill: (f: ContractFields) => void }) {
  const { DOC_READ } = useAiFeatures();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ContractFields | null>(null);
  if (!DOC_READ) return null;

  async function read(file: File) {
    setError(null);
    setResult(null);
    if (file.type && file.type !== "application/pdf") return setError("Berkas harus PDF.");
    if (file.size > 10 * 1024 * 1024) return setError("Ukuran berkas maksimal 10 MB.");
    setBusy(true);
    const fd = new FormData();
    fd.append("file", file);
    const r = await fetch("/api/ai/read-contract", { method: "POST", body: fd });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(d.message || "Dokumen gagal dibaca.");
    setResult(d);
    onFill(d);
  }

  return (
    <Card className="border-accent/30">
      <CardContent className="space-y-2">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
            <Sparkles className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink dark:text-slate-100">Isi otomatis dari kontrak (AI)</p>
            <p className="text-xs text-slate-500">
              Unggah PDF kontrak, SPK, atau PO. AI mengisi nomor, nama pekerjaan, klien, nilai, dan tanggal. Data pribadi disamarkan sebelum dikirim, dan dokumen tidak disimpan.
              Periksa kembali semua isian sebelum menyimpan.
            </p>
          </div>
        </div>
        <label className="relative flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-600 hover:border-accent hover:text-accent dark:border-slate-600 dark:text-slate-300">
          <FileText className="h-4 w-4" />
          {busy ? "AI sedang membaca dokumen..." : "Pilih PDF kontrak (maks. 10 MB, 40 halaman)"}
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) read(f);
              e.target.value = "";
            }}
          />
        </label>
        {error && <p className="text-xs text-signal-expired">{error}</p>}
        {result && (
          <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
            <p>
              Terbaca dari {result.pages} halaman{result.redacted ? `, ${result.redacted} data pribadi disamarkan` : ""}. Isian di bawah sudah diisi; periksa dan pilih kategori project.
            </p>
            {result.terms.length > 0 && (
              <div className="mt-2">
                <p className="font-semibold">Termin di kontrak (tambahkan di tab Keuangan setelah project disimpan):</p>
                <ul className="mt-1 list-disc pl-5">
                  {result.terms.map((t, i) => (
                    <li key={i}>
                      {t.name || `Termin ${i + 1}`}
                      {t.percent !== null ? `, ${t.percent}%` : ""}
                      {t.amount !== null ? `, ${rp(t.amount)}` : ""}
                      {t.condition ? `: ${t.condition}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {result.note && <p className="mt-2 text-signal-soon">Perlu diperiksa: {result.note}</p>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
