"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { Notice } from "@/components/ui/Notice";
import { useToast } from "@/components/ui/Toast";

const ROLE_OPTIONS = [
  { key: "ADMIN", label: "Administrator" },
  { key: "MANAGEMENT", label: "Manajemen" },
  { key: "PM", label: "Project Manager" },
  { key: "QHSE", label: "QHSE" },
  { key: "HC", label: "Human Capital" },
  { key: "FINANCE", label: "Keuangan" },
];

export type AiSettingsInitial = {
  enabled: boolean;
  roles: string[];
  dailyLimit: number;
  docRead: boolean;
  summary: boolean;
  chat: boolean;
  keyConfigured: boolean;
  provider: "anthropic" | "gemini" | "demo" | "none";
  model: string;
  usage30: { total: number; failed: number; users: number };
};

/** Asisten AI: opsional, mati secara bawaan, dengan batasan untuk menjaga data perusahaan. */
export function AiSettingsForm({ initial, canManage }: { initial: AiSettingsInitial; canManage: boolean }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [v, setV] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);

  async function runTest() {
    setTesting(true);
    setTest(null);
    const res = await fetch("/api/settings/ai/test", { method: "POST" });
    const body = await res.json().catch(() => ({ ok: false, message: "Tes gagal dijalankan." }));
    setTesting(false);
    setTest({ ok: !!body.ok, message: body.message || (res.ok ? "" : "Tes gagal dijalankan.") });
  }

  async function save(next = v) {
    setSaving(true);
    setError(null);
    const res = await fetch("/api/settings/ai", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
    const body = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return setError(body.message || "Gagal menyimpan.");
    setV(next);
    showToast(next.enabled ? "Pengaturan Asisten AI disimpan." : "Asisten AI dinonaktifkan.");
    router.refresh();
  }

  const toggleRole = (r: string) => setV((s) => ({ ...s, roles: s.roles.includes(r) ? s.roles.filter((x) => x !== r) : [...s.roles, r] }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Asisten AI (opsional)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Membantu membaca kontrak untuk mengisi form project, membuat ringkasan project, dan menjawab pertanyaan tentang data SIMPRO. Saat ini{" "}
          <strong>{v.enabled ? "aktif" : "tidak aktif"}</strong>.
        </p>

        {v.provider === "none" && (
          <Notice tone="warning">
            Penyedia AI belum dipasang di server. Isi variabel di Vercel (Settings, Environment Variables) lalu deploy ulang: <code>AI_PROVIDER=demo</code> untuk mode uji
            gratis tanpa AI, <code>GEMINI_API_KEY</code> untuk Google Gemini, atau <code>ANTHROPIC_API_KEY</code> untuk Claude.
          </Notice>
        )}
        {v.provider === "demo" && (
          <Notice tone="info">
            <strong>Mode uji tanpa AI.</strong> Gratis dan tidak ada data yang keluar dari server. Tombol dan menu Asisten AI dapat dicoba, tetapi jawabannya disusun dengan
            aturan sederhana, bukan AI sungguhan.
          </Notice>
        )}
        {v.provider === "gemini" && (
          <Notice tone="danger">
            <strong>Google Gemini.</strong> Pada tingkat gratis, Google dapat memakai isi permintaan untuk mengembangkan produknya. Pakai hanya untuk uji coba dengan data
            contoh, jangan dengan data asli perusahaan. Untuk penggunaan nyata, aktifkan penagihan di Google atau gunakan Claude.
          </Notice>
        )}

        <div className="rounded-lg border border-line bg-slate-50 p-4 text-[13px] text-slate-600 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300">
          <p className="mb-2 font-semibold text-ink dark:text-slate-100">Risiko dan batasan yang diterapkan</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Data dikirim ke layanan AI pihak luar</strong> (kecuali mode uji) untuk diproses. Sebelum dipakai dengan data asli, pastikan disetujui TI dan keamanan
              informasi perusahaan.
            </li>
            <li>
              <strong>Hanya membaca.</strong> AI tidak dapat mengubah, menghapus, atau mengirim data. Isian dari kontrak tetap diperiksa dan disimpan oleh pengguna.
            </li>
            <li>
              <strong>Mengikuti hak akses.</strong> AI hanya melihat data cabang dan peran pengguna yang bertanya.
            </li>
            <li>
              <strong>Data sensitif tidak dikirim.</strong> Gaji, kompensasi, NPWP, NIK, rekening, telepon, dan email tidak disediakan untuk AI, dan disamarkan otomatis dari
              teks kontrak dan pertanyaan.
            </li>
            <li>
              <strong>Dokumen tidak disimpan.</strong> Kontrak hanya dibaca teksnya (PDF maks. 10 MB, 40 halaman), lalu dibuang. Riwayat tanya-jawab tidak disimpan di server.
            </li>
            <li>
              <strong>Tercatat.</strong> Setiap pemakaian masuk Log Audit (tanpa isi pertanyaan), dan ada batas permintaan per pengguna per hari.
            </li>
            <li>
              <strong>AI bisa keliru.</strong> Jawaban dan ringkasan adalah bantuan, bukan dasar keputusan. Angka resmi tetap yang tampil di halaman SIMPRO.
            </li>
          </ul>
        </div>

        <div>
          <Label>Peran yang boleh memakai</Label>
          <div className="mt-1 flex flex-wrap gap-2">
            {ROLE_OPTIONS.map((r) => (
              <label key={r.key} className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm dark:border-slate-700">
                <input type="checkbox" disabled={!canManage} checked={v.roles.includes(r.key)} onChange={() => toggleRole(r.key)} className="h-4 w-4 rounded border-slate-300 text-accent" />
                {r.label}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">Viewer tidak pernah diberi akses.</p>
        </div>

        <div>
          <Label>Fitur</Label>
          <div className="mt-1 space-y-1.5">
            {(
              [
                ["docRead", "Baca kontrak (PDF) untuk mengisi form project", "Hanya PM dan Administrator."],
                ["summary", "Ringkasan project untuk manajemen", "Tombol di halaman project."],
                ["chat", "Tanya-jawab data (menu Asisten AI)", "Project, tugas, sertifikasi personil, dan kalibrasi alat."],
              ] as const
            ).map(([k, label, hint]) => (
              <label key={k} className="flex cursor-pointer items-start gap-2 text-sm">
                <input type="checkbox" disabled={!canManage} checked={v[k]} onChange={(e) => setV((s) => ({ ...s, [k]: e.target.checked }))} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-accent" />
                <span>
                  {label}
                  <span className="block text-xs text-slate-500">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="max-w-xs">
          <Label htmlFor="ai-limit">Batas permintaan per pengguna per hari</Label>
          <Input id="ai-limit" type="number" min={0} max={1000} disabled={!canManage} value={v.dailyLimit} onChange={(e) => setV((s) => ({ ...s, dailyLimit: Number(e.target.value) }))} />
          <p className="mt-1 text-xs text-slate-500">Isi 0 untuk tanpa batas.</p>
        </div>
        {v.dailyLimit === 0 && (
          <Notice tone="warning">
            Tanpa batas harian, pemakaian hanya dibatasi kuota penyedia AI.{" "}
            {v.provider === "anthropic"
              ? "Pada Claude, biaya ikut naik sesuai pemakaian; pasang batas pengeluaran di Claude Console."
              : v.provider === "gemini"
                ? "Pada Gemini gratis, permintaan akan ditolak sementara bila kuota Google habis."
                : "Mode uji tidak memakai biaya."}
          </Notice>
        )}

        <p className="text-xs text-slate-500">
          Penyedia: {{ anthropic: "Claude (Anthropic)", gemini: "Google Gemini", demo: "Mode uji tanpa AI", none: "belum dipasang" }[v.provider]}, model {v.model}. Pemakaian 30 hari terakhir: {v.usage30.total} permintaan oleh {v.usage30.users} pengguna{v.usage30.failed ? `, ${v.usage30.failed} gagal` : ""}.
        </p>

        {error && <Notice tone="danger">{error}</Notice>}
        {test && <Notice tone={test.ok ? "success" : "danger"}>{test.message}</Notice>}
        {canManage && (
          <div className="flex flex-wrap justify-end gap-2">
            {v.provider !== "none" && (
              <Button variant="ghost" isLoading={testing} onClick={runTest}>
                Tes koneksi
              </Button>
            )}
            {v.enabled && (
              <Button variant="outline" isLoading={saving} onClick={() => save({ ...v, enabled: false })}>
                Nonaktifkan Asisten AI
              </Button>
            )}
            <Button isLoading={saving} onClick={() => save({ ...v, enabled: true })}>
              {v.enabled ? "Simpan pengaturan" : "Aktifkan Asisten AI"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
