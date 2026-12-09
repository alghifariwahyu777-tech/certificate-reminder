"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input, Label } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { SAMPLE_CONFIRM_PHRASE } from "@/lib/sample-data-shared";

type Account = { name: string; email: string; role: string; branch: string };

const ROLE: Record<string, string> = { ADMIN: "Administrator", MANAGEMENT: "Manajemen", PM: "Project Manager", QHSE: "QHSE", HC: "Human Capital", FINANCE: "Keuangan", VIEWER: "Viewer" };

/**
 * Mengganti seluruh data operasional dengan data contoh realistis, untuk uji
 * coba dan presentasi. Berjalan bertahap supaya tidak melewati batas waktu server.
 */
type Counts = { branches: number; users: number; employees: number; certs: number; equipment: number; clients: number; projects: number };

/** Kata sandi awal akun contoh; boleh diganti sebelum memuat. */
const DEFAULT_PASSWORD = "Simpro#2026";

export function SampleDataPanel({ loadedAt, accounts, counts }: { loadedAt: string | null; accounts: Account[]; counts: Counts }) {
  const router = useRouter();
  const [password, setPassword] = useState(DEFAULT_PASSWORD);
  const [confirm, setConfirm] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  const ready = password.length >= 8 && confirm.trim().toUpperCase() === SAMPLE_CONFIRM_PHRASE;

  async function run() {
    setRunning(true);
    setError(null);
    setFinished(false);
    let step: number | null = 0;
    try {
      while (step !== null) {
        const res: Response = await fetch("/api/settings/sample-data", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(step === 0 ? { step, password, confirm } : { step }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(body.message || "Data contoh gagal dimuat. Coba lagi.");
          return;
        }
        setProgress({ done: body.step + 1, total: body.total, label: body.label });
        step = body.next;
      }
      setFinished(true);
      setConfirm("");
      router.refresh();
    } catch {
      setError("Koneksi terputus. Muat ulang halaman lalu coba lagi.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Data contoh untuk uji coba</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Mengisi sistem dengan data yang menyerupai kondisi nyata: Cabang Kendari dan Cabang Makassar, {counts.users} akun (semua peran di setiap cabang), {counts.employees} pegawai,{" "}
          {counts.certs} brevet, {counts.equipment} alat, {counts.clients} klien, dan {counts.projects} project lengkap dengan RAB sesuai Master Akun, jadwal, progres, termin, biaya,
          kendala, dan laporan HSE. Setiap cabang juga mendapat kontrak PTT, pelatihan, anggaran, dokumen biaya, dan pengajuan kalibrasi sendiri.
        </p>
        <Notice tone="warning" title="Semua data yang ada sekarang akan dihapus">
          Project, pegawai, alat, klien, dokumen biaya, notifikasi, dan log diganti. Akun Anda, pengaturan, Master Akun, dan template email tetap. Semua email contoh memakai
          domain .test, jadi tidak ada email yang terkirim ke orang sungguhan.
        </Notice>
        {loadedAt && !finished && <p className="text-xs text-slate-500">Data contoh terakhir dimuat {new Date(loadedAt).toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta" })}.</p>}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="sample-pass">Kata sandi untuk semua akun contoh</Label>
            <Input id="sample-pass" name="sample-data-password" type="text" autoComplete="off" data-lpignore="true" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimal 8 karakter" disabled={running} />
          </div>
          <div>
            <Label htmlFor="sample-confirm">Ketik: {SAMPLE_CONFIRM_PHRASE}</Label>
            <Input id="sample-confirm" name="sample-data-confirm-phrase" data-lpignore="true" spellCheck={false} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" disabled={running} />
          </div>
        </div>

        {progress && (
          <div className="rounded-lg border border-line bg-slate-50 px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-800/60">
            <div className="flex items-center gap-2 font-medium text-ink dark:text-slate-100">
              {running ? <Loader2 className="h-4 w-4 animate-spin text-accent" /> : <CheckCircle2 className="h-4 w-4 text-signal-active" />}
              {running ? `Langkah ${progress.done} dari ${progress.total}` : "Data contoh selesai dimuat"}
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div className="h-full bg-accent transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
            </div>
            {running && <p className="mt-1.5 truncate text-xs text-slate-500">Selesai: {progress.label}</p>}
          </div>
        )}
        {error && <Notice tone="danger">{error}</Notice>}

        <div className="flex justify-end">
          <Button variant="danger" onClick={run} isLoading={running} disabled={!ready || running}>
            Ganti dengan data contoh
          </Button>
        </div>

        {finished && (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink dark:text-slate-100">Akun contoh (kata sandi: {password})</p>
            <div className="overflow-x-auto rounded-lg border border-line dark:border-slate-700">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Nama</th>
                    <th className="px-3 py-2 font-semibold">Email login</th>
                    <th className="px-3 py-2 font-semibold">Peran</th>
                    <th className="px-3 py-2 font-semibold">Cabang</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((a) => (
                    <tr key={a.email} className="border-t border-line dark:border-slate-700">
                      <td className="px-3 py-1.5">{a.name}</td>
                      <td className="px-3 py-1.5 font-mono">{a.email}</td>
                      <td className="px-3 py-1.5">{ROLE[a.role] ?? a.role}</td>
                      <td className="px-3 py-1.5">{a.branch}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
