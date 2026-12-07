"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Save } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Label, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

/** Penerima email cabang, diatur sendiri oleh Admin cabang. */
export function MyBranchSettings({ branchName, canManage, initial }: { branchName: string; canManage: boolean; initial: { hrReminderRecipients: string; weeklyReportRecipients: string } }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/branches/mine", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) });
    setBusy(false);
    const b = await res.json().catch(() => ({}));
    if (!res.ok) return setError(b.message || "Gagal menyimpan.");
    showToast("Penerima email cabang disimpan.");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-accent" />
          Penerima email {branchName}
        </CardTitle>
        <p className="mt-1 text-xs text-slate-500">Pisahkan dengan koma atau baris baru. Tembusan ke atasan diatur di Pengaturan, Atasan.</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label htmlFor="my-hr">Pengingat kontrak dan asesmen pegawai</Label>
          <Textarea id="my-hr" rows={2} disabled={!canManage} value={v.hrReminderRecipients} onChange={(e) => setV({ ...v, hrReminderRecipients: e.target.value })} placeholder="Kosongkan untuk mengirim ke semua pengguna Human Capital cabang ini" />
        </div>
        <div>
          <Label htmlFor="my-wr">Laporan mingguan cabang</Label>
          <Textarea id="my-wr" rows={2} disabled={!canManage} value={v.weeklyReportRecipients} onChange={(e) => setV({ ...v, weeklyReportRecipients: e.target.value })} placeholder="Kosongkan bila cabang tidak perlu laporan mingguan sendiri" />
        </div>
        {error && <p className="text-sm text-signal-expired">{error}</p>}
        {canManage && (
          <div className="flex justify-end">
            <Button isLoading={busy} onClick={save}>
              <Save className="h-4 w-4" />
              Simpan
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
