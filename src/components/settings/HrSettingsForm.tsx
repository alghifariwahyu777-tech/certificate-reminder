"use client";

import { useState } from "react";
import { Save } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { Notice } from "@/components/ui/Notice";
import { formatContractNumber } from "@/lib/hr-shared";

export function HrSettingsForm({ canManage, initial }: { canManage: boolean; initial: { branchCode: string; hrReminderRecipients: string; contractWarningDays: number; umkMaxAmount: number; umkPerWeek: number } }) {
  const { showToast } = useToast();
  const [v, setV] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/settings/hr", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) return setError(b.message || "Gagal menyimpan.");
      showToast("Pengaturan SDM disimpan.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>SDM dan realisasi biaya</CardTitle>
        <p className="mt-1 text-xs text-slate-500">Berlaku untuk semua cabang. Kode cabang dan penerima email per cabang diatur di Pengaturan, Cabang.</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="hr-code">Kode bawaan</Label>
            <Input id="hr-code" disabled={!canManage} value={v.branchCode} maxLength={10} onChange={(e) => setV({ ...v, branchCode: e.target.value.toUpperCase() })} />
            <p className="mt-1 text-xs text-slate-500">Hanya untuk pegawai yang belum punya cabang, contoh {formatContractNumber(1, v.branchCode, new Date())}.</p>
          </div>
          <div>
            <Label htmlFor="hr-days">Pengingat kontrak mulai (hari sebelum berakhir)</Label>
            <Input id="hr-days" type="number" min={31} max={180} disabled={!canManage} value={v.contractWarningDays} onChange={(e) => setV({ ...v, contractWarningDays: Number(e.target.value) })} />
            <p className="mt-1 text-xs text-slate-500">Tahap kedua selalu H-30, lalu saat kontrak berakhir.</p>
          </div>
        </div>
        <div>
          <Label htmlFor="hr-to">Penerima pengingat SDM pusat</Label>
          <Textarea id="hr-to" rows={2} disabled={!canManage} value={v.hrReminderRecipients} onChange={(e) => setV({ ...v, hrReminderRecipients: e.target.value })} placeholder="Untuk data tanpa cabang, atau cabang yang belum punya penerima dan pengguna Human Capital" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="hr-umk">Batas nilai satu UMK (Rp)</Label>
            <Input id="hr-umk" type="number" min={0} disabled={!canManage} value={v.umkMaxAmount} onChange={(e) => setV({ ...v, umkMaxAmount: Number(e.target.value) })} />
          </div>
          <div>
            <Label htmlFor="hr-umkw">UMK per pemohon per minggu</Label>
            <Input id="hr-umkw" type="number" min={1} max={20} disabled={!canManage} value={v.umkPerWeek} onChange={(e) => setV({ ...v, umkPerWeek: Number(e.target.value) })} />
          </div>
        </div>
        {error && <Notice tone="danger">{error}</Notice>}
        {canManage && (
          <Button size="sm" isLoading={busy} onClick={save}>
            <Save className="h-4 w-4" />
            Simpan
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
