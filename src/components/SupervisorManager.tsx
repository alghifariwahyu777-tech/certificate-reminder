"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Trash2, X, Users2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Input, Label, Select } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";
import { Notice } from "@/components/ui/Notice";

type SupervisorItem = {
  id: string;
  name: string;
  email: string;
  position: string | null;
  isActive: boolean;
  branchId?: string | null;
};

export function SupervisorManager({
  initialSupervisors,
  canManage = true,
  branches = [],
}: {
  initialSupervisors: SupervisorItem[];
  canManage?: boolean;
  /** diisi hanya untuk pengguna pusat; pengguna cabang selalu menambah atasan cabangnya */
  branches?: { id: string; name: string }[];
}) {
  const [branchId, setBranchId] = useState("");
  const branchName = (id?: string | null) => (id ? branches.find((b) => b.id === id)?.name || "Cabang" : "Pusat, semua cabang");
  const router = useRouter();
  const { showToast } = useToast();
  const [items, setItems] = useState(initialSupervisors);

  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<SupervisorItem | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [position, setPosition] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<SupervisorItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  function openAdd() {
    setEditTarget(null);
    setName("");
    setEmail("");
    setPosition("");
    setBranchId("");
    setIsActive(true);
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(item: SupervisorItem) {
    setEditTarget(item);
    setName(item.name);
    setEmail(item.email);
    setPosition(item.position || "");
    setBranchId(item.branchId || "");
    setIsActive(item.isActive);
    setFormError(null);
    setFormOpen(true);
  }

  async function handleSave() {
    setFormError(null);
    if (!name.trim() || !email.trim()) {
      setFormError("Nama dan email wajib diisi.");
      return;
    }
    setSaving(true);
    try {
      const url = editTarget ? `/api/supervisors/${editTarget.id}` : "/api/supervisors";
      const res = await fetch(url, {
        method: editTarget ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, position, isActive, ...(branches.length ? { branchId: branchId || null } : {}) }),
      });
      const body = await res.json();
      if (!res.ok) {
        setFormError(body.message || "Gagal menyimpan data.");
        return;
      }
      if (editTarget) {
        setItems((prev) =>
          prev.map((i) => (i.id === editTarget.id ? { ...i, ...body.supervisor } : i))
        );
        showToast("Data atasan berhasil diperbarui.");
      } else {
        setItems((prev) => [...prev, body.supervisor]);
        showToast("Atasan berhasil ditambahkan.");
      }
      setFormOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/supervisors/${deleteTarget.id}`, { method: "DELETE" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(body.message || "Gagal menghapus atasan.", "error");
        return;
      }
      setItems((prev) => prev.filter((i) => i.id !== deleteTarget.id));
      showToast("Atasan berhasil dihapus.");
      setDeleteTarget(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <Notice tone="info">
        <p>
          Setiap atasan berstatus <strong>Aktif</strong> otomatis menerima salinan (CC) <strong>seluruh</strong> email pengingat:
          sertifikat klien, sertifikasi personil, project, dan kalibrasi alat. Bila terjadi perubahan struktur, cukup nonaktifkan
          atau ganti data di sini. Perubahan berlaku mulai pengiriman berikutnya.
        </p>
      </Notice>

      {canManage && (
        <div className="flex justify-end">
          <Button onClick={openAdd}>
            <Plus className="h-4 w-4" />
            Tambah atasan
          </Button>
        </div>
      )}

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="th-row">
                <th className="px-4 py-3 font-medium">Nama</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Jabatan</th>
                {branches.length > 0 && <th className="px-4 py-3 font-medium">Menerima tembusan</th>}
                <th className="px-4 py-3 font-medium">Status</th>
                {canManage && <th className="px-4 py-3 font-medium text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={(canManage ? 5 : 4) + (branches.length ? 1 : 0)} className="px-4 py-10 text-center text-slate-500">
                    Belum ada atasan yang terdaftar.
                  </td>
                </tr>
              ) : (
                items.map((s) => (
                  <tr key={s.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-medium text-ink">{s.name}</td>
                    <td className="px-4 py-3 text-slate-600 font-mono text-xs">{s.email}</td>
                    <td className="px-4 py-3 text-slate-600">{s.position || "-"}</td>
                    {branches.length > 0 && <td className="px-4 py-3 text-slate-600">{branchName(s.branchId)}</td>}
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "stamp-badge",
                          s.isActive
                            ? "bg-signal-activeBg text-signal-active border-signal-activeBorder"
                            : "bg-slate-100 text-slate-500 border-slate-200"
                        )}
                      >
                        {s.isActive ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openEdit(s)}
                            className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-accent"
                            aria-label="Ubah"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => setDeleteTarget(s)}
                            className="p-1.5 rounded hover:bg-signal-expiredBg text-slate-500 hover:text-signal-expired"
                            aria-label="Hapus"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title={editTarget ? "Ubah atasan" : "Tambah atasan"}>
        <div className="space-y-4">
          <div>
            <Label htmlFor="sup-name">Nama</Label>
            <Input id="sup-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="sup-email">Email</Label>
            <Input id="sup-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="sup-position">Jabatan (opsional)</Label>
            <Input id="sup-position" value={position} onChange={(e) => setPosition(e.target.value)} />
          </div>
          {branches.length > 0 && (
            <div>
              <Label htmlFor="sup-branch">Menerima tembusan dari</Label>
              <Select id="sup-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                <option value="">Semua cabang (atasan pusat)</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} saja
                  </option>
                ))}
              </Select>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="rounded border-slate-300"
            />
            Aktif (muncul sebagai pilihan CC)
          </label>

          {formError && (
            <Notice tone="danger">
              {formError}
            </Notice>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              <X className="h-4 w-4" />
              Batal
            </Button>
            <Button isLoading={saving} onClick={handleSave}>
              Simpan
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Hapus atasan">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Apakah Anda yakin ingin menghapus atasan{" "}
          <strong className="text-ink dark:text-slate-100">{deleteTarget?.name}</strong>? Atasan ini akan
          tidak lagi menerima tembusan pada email pengingat berikutnya.
        </p>
        <div className="flex justify-end gap-2 mt-5">
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            Batal
          </Button>
          <Button variant="danger" isLoading={deleting} onClick={confirmDelete}>
            Hapus
          </Button>
        </div>
      </Modal>
    </div>
  );
}
