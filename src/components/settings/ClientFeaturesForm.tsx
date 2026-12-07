"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { Notice } from "@/components/ui/Notice";

/** Saklar fitur layanan klien: sertifikat klien, permohonan, layanan, dan portal klien. */
export function ClientFeaturesForm({ initial, canManage }: { initial: boolean; canManage: boolean }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [enabled, setEnabled] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(next: boolean) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/settings/client-features", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: next }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.message || "Gagal menyimpan.");
        return;
      }
      setEnabled(next);
      showToast(next ? "Fitur layanan klien diaktifkan." : "Fitur layanan klien disembunyikan.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Fitur layanan klien</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Sertifikat klien, permohonan sertifikasi, katalog layanan, dan portal klien. Saat ini sistem difokuskan untuk penggunaan internal, jadi fitur ini{" "}
          <strong>{enabled ? "sedang aktif" : "sedang disembunyikan"}</strong>. Daftar Klien tetap tampil. Data yang sudah ada tidak dihapus.
        </p>
        {error && <Notice tone="danger">{error}</Notice>}
        {canManage && (
          <div className="flex justify-end">
            <Button variant={enabled ? "outline" : "primary"} isLoading={saving} onClick={() => save(!enabled)}>
              {enabled ? "Sembunyikan fitur layanan klien" : "Aktifkan fitur layanan klien"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
