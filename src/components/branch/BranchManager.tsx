"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Notice } from "@/components/ui/Notice";
import { useToast } from "@/components/ui/Toast";
import { formatContractNumber } from "@/lib/hr-shared";

type Row = {
  id: string;
  code: string;
  name: string;
  address: string;
  hrReminderRecipients: string;
  weeklyReportRecipients: string;
  isActive: boolean;
  users: number;
  employees: number;
  projects: number;
  equipment: number;
};

const EMPTY = { code: "", name: "", address: "", hrReminderRecipients: "", weeklyReportRecipients: "", isActive: true };

/** Daftar cabang: kode cabang dipakai di nomor kontrak dan BAST, penerima email per cabang. */
export function BranchManager({
  initial,
  canManage,
  centralUsers,
  unassigned,
}: {
  initial: Row[];
  canManage: boolean;
  centralUsers: number;
  unassigned: { employees: number; projects: number; equipment: number };
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [edit, setEdit] = useState<(typeof EMPTY & { id?: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<Row | null>(null);
  const [target, setTarget] = useState(initial.find((b) => b.isActive)?.id || "");

  async function assign() {
    if (!target) return;
    setBusy(true);
    const res = await fetch(`/api/branches/${target}/assign-unassigned`, { method: "POST" });
    setBusy(false);
    const b = await res.json().catch(() => ({}));
    if (!res.ok) return showToast(b.message || "Gagal memindahkan data.", "error");
    showToast(`${b.moved} data dimasukkan ke cabang.`);
    router.refresh();
  }

  async function save() {
    if (!edit) return;
    setBusy(true);
    setError(null);
    const res = await fetch(edit.id ? `/api/branches/${edit.id}` : "/api/branches", {
      method: edit.id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(edit),
    });
    setBusy(false);
    const b = await res.json().catch(() => ({}));
    if (!res.ok) return setError(b.message || "Gagal menyimpan cabang.");
    showToast(edit.id ? "Cabang diperbarui." : "Cabang ditambahkan.");
    setEdit(null);
    router.refresh();
  }

  async function remove() {
    if (!del) return;
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/branches/${del.id}`, { method: "DELETE" });
    setBusy(false);
    const b = await res.json().catch(() => ({}));
    if (!res.ok) return setError(b.message || "Gagal menghapus cabang.");
    showToast("Cabang dihapus.");
    setDel(null);
    router.refresh();
  }

  const unassignedTotal = unassigned.employees + unassigned.projects + unassigned.equipment;

  return (
    <div className="space-y-4">
      <Notice tone="info">
        Pengguna yang diberi cabang hanya melihat dan mengubah data cabangnya. Pengguna pusat ({centralUsers} orang) melihat semua cabang dan dapat memilih satu cabang di bagian atas halaman. Atur cabang tiap pengguna di Pengaturan, Pengguna.
      </Notice>
      {unassignedTotal > 0 && (
        <Notice tone="warning">
          <p>
            Ada data tanpa cabang ({unassigned.employees} pegawai, {unassigned.projects} project, {unassigned.equipment} peralatan). Data ini hanya terlihat oleh pengguna pusat. Pilih cabang di bagian atas halaman sebelum menambah data agar langsung masuk ke cabang itu.
          </p>
          {canManage && initial.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span>Masukkan semuanya ke</span>
              <select value={target} onChange={(e) => setTarget(e.target.value)} className="h-8 rounded-md border border-line bg-white px-2 text-[13px] text-ink dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                {initial.filter((b) => b.isActive).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <Button size="sm" variant="outline" isLoading={busy} onClick={assign}>
                Pindahkan
              </Button>
            </div>
          )}
        </Notice>
      )}

      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">{initial.length} cabang terdaftar</p>
        {canManage && (
          <Button onClick={() => (setError(null), setEdit({ ...EMPTY }))}>
            <Plus className="h-4 w-4" />
            Tambah cabang
          </Button>
        )}
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="m-cards w-full text-sm">
            <thead>
              <tr className="th-row">
                <th className="py-2.5 pl-5 pr-3 font-semibold">Cabang</th>
                <th className="px-3 py-2.5 font-semibold">Contoh nomor kontrak</th>
                <th className="px-3 py-2.5 text-right font-semibold">Pengguna</th>
                <th className="px-3 py-2.5 text-right font-semibold">Pegawai aktif</th>
                <th className="px-3 py-2.5 text-right font-semibold">Project</th>
                <th className="px-3 py-2.5 text-right font-semibold">Peralatan</th>
                <th className="py-2.5 pl-3 pr-5" />
              </tr>
            </thead>
            <tbody>
              {initial.map((b) => (
                <tr key={b.id} className="border-b border-line/70 align-top last:border-0 dark:border-slate-800/60">
                  <td className="py-3 pl-5 pr-3">
                    <p className="flex items-center gap-1.5 font-semibold text-ink dark:text-slate-100">
                      <MapPin className="h-3.5 w-3.5 text-accent" />
                      {b.name}
                      {!b.isActive && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800">Nonaktif</span>}
                    </p>
                    <p className="text-[12.5px] text-slate-500">Kode {b.code}{b.address ? `, ${b.address}` : ""}</p>
                  </td>
                  <td className="px-3 py-3 font-mono text-[12.5px] text-slate-600 dark:text-slate-300">{formatContractNumber(1, b.code, new Date())}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{b.users}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{b.employees}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{b.projects}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{b.equipment}</td>
                  <td className="whitespace-nowrap py-3 pl-3 pr-5 text-right">
                    {canManage && (
                      <>
                        <button
                          onClick={() => (setError(null), setEdit({ id: b.id, code: b.code, name: b.name, address: b.address, hrReminderRecipients: b.hrReminderRecipients, weeklyReportRecipients: b.weeklyReportRecipients, isActive: b.isActive }))}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-accent dark:hover:bg-slate-800"
                          aria-label={`Ubah cabang ${b.name}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button onClick={() => (setError(null), setDel(b))} className="rounded p-1.5 text-slate-500 hover:bg-signal-expiredBg hover:text-signal-expired" aria-label={`Hapus cabang ${b.name}`}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal isOpen={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Ubah cabang" : "Tambah cabang"}>
        {edit && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
              <div>
                <Label htmlFor="br-code">Kode</Label>
                <Input id="br-code" value={edit.code} maxLength={10} onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase() })} placeholder="KDI" />
              </div>
              <div>
                <Label htmlFor="br-name">Nama cabang</Label>
                <Input id="br-name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Cabang Kendari" />
              </div>
            </div>
            <p className="-mt-2 text-xs text-slate-500">Kode dipakai di nomor kontrak dan BAST, contoh {formatContractNumber(1, edit.code || "KODE", new Date())}.</p>
            <div>
              <Label htmlFor="br-addr">Alamat (opsional)</Label>
              <Input id="br-addr" value={edit.address} onChange={(e) => setEdit({ ...edit, address: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="br-hr">Penerima pengingat SDM</Label>
              <Textarea id="br-hr" rows={2} value={edit.hrReminderRecipients} onChange={(e) => setEdit({ ...edit, hrReminderRecipients: e.target.value })} placeholder="Kosongkan untuk mengirim ke pengguna Human Capital cabang ini" />
            </div>
            <div>
              <Label htmlFor="br-wr">Penerima laporan mingguan cabang</Label>
              <Textarea id="br-wr" rows={2} value={edit.weeklyReportRecipients} onChange={(e) => setEdit({ ...edit, weeklyReportRecipients: e.target.value })} placeholder="Kosongkan bila cabang tidak perlu laporan sendiri" />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <input type="checkbox" checked={edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} className="rounded border-slate-300" />
              Cabang aktif
            </label>
            {error && <Notice tone="danger">{error}</Notice>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEdit(null)}>
                Batal
              </Button>
              <Button isLoading={busy} onClick={save}>
                Simpan
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={!!del} onClose={() => setDel(null)} title="Hapus cabang">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Hapus cabang <strong className="text-ink dark:text-slate-100">{del?.name}</strong>? Cabang yang sudah punya pengguna atau data tidak dapat dihapus, cukup nonaktifkan.
        </p>
        {error && <Notice tone="danger" className="mt-3">{error}</Notice>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDel(null)}>
            Batal
          </Button>
          <Button variant="danger" isLoading={busy} onClick={remove}>
            Hapus
          </Button>
        </div>
      </Modal>
    </div>
  );
}
