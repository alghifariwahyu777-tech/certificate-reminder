"use client";

import { useState } from "react";
import Link from "next/link";
import { IconBox } from "@/components/ui/IconBox";
import { ENTITY_ICON } from "@/lib/entity-icons";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Pencil, Trash2, Building2, Mail, Phone, MapPin, User, KeyRound, FileSpreadsheet } from "lucide-react";
import { ExcelImportDialog } from "@/components/ui/ExcelImportDialog";
import { Card } from "@/components/ui/Card";
import { Input, Label, Textarea } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { clientSchema, type ClientInput } from "@/lib/validations";
import { ClientPortalUsersModal } from "@/components/client/ClientPortalUsersModal";
import { Notice } from "@/components/ui/Notice";

type ClientItem = {
  id: string;
  name: string;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  certificateCount: number;
  /** cabang pemilik data klien */
  branchName: string;
  projectCount: number;
  ongoingCount: number;
  totalValue: number;
  since: number | null;
  lastProject: string | null;
  /** tagihan yang sudah diinvoice tetapi belum dibayar */
  receivable?: number;
};

const rupiahShort = (v: number) =>
  v >= 1e9 ? `Rp ${(v / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 2 })} M` : v >= 1e6 ? `Rp ${(v / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 0 })} jt` : `Rp ${v.toLocaleString("id-ID")}`;

type Filter = "SEMUA" | "BERJALAN" | "SELESAI";

export function ClientManager({
  initialClients,
  canManage = true,
  showPortal = false,
}: {
  initialClients: ClientItem[];
  canManage?: boolean;
  /** tombol akun portal klien, hanya bila fitur layanan klien aktif */
  showPortal?: boolean;
}) {
  const { showToast } = useToast();
  const [clients, setClients] = useState(initialClients);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("SEMUA");
  const [branch, setBranch] = useState("");
  // pengguna pusat yang melihat semua cabang dapat menyaring per cabang
  const branchNames = [...new Set(clients.map((c) => c.branchName))].sort();
  const q = query.trim().toLowerCase();
  const base = clients.filter((c) => (!branch || c.branchName === branch) && (!q || [c.name, c.contactPerson, c.address].some((v) => v?.toLowerCase().includes(q))));
  const isOngoing = (c: ClientItem) => c.ongoingCount > 0;
  const isPast = (c: ClientItem) => c.projectCount > 0 && c.ongoingCount === 0;
  const shown = base.filter((c) => (filter === "BERJALAN" ? isOngoing(c) : filter === "SELESAI" ? isPast(c) : true));
  // jumlah di setiap tombol mengikuti cabang dan pencarian yang sedang dipilih
  const counts = { SEMUA: base.length, BERJALAN: base.filter(isOngoing).length, SELESAI: base.filter(isPast).length };

  const [formOpen, setFormOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [editTarget, setEditTarget] = useState<ClientItem | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ClientItem | null>(null);
  const [portalUsersTarget, setPortalUsersTarget] = useState<ClientItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ClientInput>({ resolver: zodResolver(clientSchema) });

  function openAdd() {
    setEditTarget(null);
    setServerError(null);
    reset({ name: "", contactPerson: "", email: "", phone: "", address: "" });
    setFormOpen(true);
  }

  function openEdit(client: ClientItem) {
    setEditTarget(client);
    setServerError(null);
    reset({
      name: client.name,
      contactPerson: client.contactPerson || "",
      email: client.email || "",
      phone: client.phone || "",
      address: client.address || "",
    });
    setFormOpen(true);
  }

  async function onSubmit(data: ClientInput) {
    setServerError(null);
    const isEdit = !!editTarget;
    const res = await fetch(isEdit ? `/api/clients/${editTarget!.id}` : "/api/clients", {
      method: isEdit ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const body = await res.json();
    if (!res.ok) {
      setServerError(body.message || "Gagal menyimpan klien.");
      return;
    }

    if (isEdit) {
      setClients((prev) =>
        prev
          .map((c) => (c.id === editTarget!.id ? { ...c, ...body.client } : c))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      showToast("Data klien berhasil diperbarui.");
    } else {
      setClients((prev) =>
        [...prev, { ...body.client, certificateCount: 0, branchName: new Set(prev.map((c) => c.branchName)).size > 1 ? "Pusat" : prev[0]?.branchName ?? "Pusat", projectCount: 0, ongoingCount: 0, totalValue: 0, since: null, lastProject: null }].sort((a, b) => a.name.localeCompare(b.name))
      );
      showToast("Klien berhasil ditambahkan.");
    }
    setFormOpen(false);
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      const res = await fetch(`/api/clients/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setDeleteError(body.message || "Gagal menghapus klien.");
        return;
      }
      setClients((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      showToast("Klien berhasil dihapus.");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(["SEMUA", "BERJALAN", "SELESAI"] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${filter === f ? "border-brand-blue bg-brand-blue text-white" : "border-line bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"}`}
            >
              {f === "SEMUA" ? "Semua klien" : f === "BERJALAN" ? "Ada project berjalan" : "Pernah menjadi klien"} ({counts[f]})
            </button>
          ))}
          {branchNames.length > 1 && (
            <select
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              aria-label="Saring per cabang"
              className="h-9 rounded-lg border border-line bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="">Semua cabang</option>
              {branchNames.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          )}
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama klien atau kota"
            aria-label="Cari klien"
            className="h-9 w-56 rounded-lg border border-line bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        {canManage && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setImporting(true)}>
              <FileSpreadsheet className="h-4 w-4" />
              Impor Excel
            </Button>
            <Button onClick={openAdd}>
              <Plus className="h-4 w-4" />
              Tambah klien
            </Button>
          </div>
        )}
        {importing && (
          <ExcelImportDialog
            title="Impor daftar klien dari Excel"
            intro="Satu baris untuk satu klien. Klien yang namanya sudah terdaftar di cabang ini diperbarui, dan sel kosong tidak menghapus data lama. Klien baru masuk ke cabang yang sedang aktif."
            endpoint="/api/clients/import"
            templateHref="/api/clients/import/template"
            noun="klien"
            onClose={() => setImporting(false)}
          />
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {shown.length === 0 && (
          <Card className="sm:col-span-2">
            <p className="px-5 py-10 text-center text-sm text-slate-500">{clients.length ? "Tidak ada klien yang cocok dengan pencarian." : "Belum ada klien terdaftar."}</p>
          </Card>
        )}
        {shown.map((client) => (
          <Card key={client.id} className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <IconBox icon={ENTITY_ICON.client} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink truncate">{client.name}</p>
                  {branchNames.length > 1 && <p className="text-[11px] font-semibold text-brand-blue dark:text-sky-300">{client.branchName}</p>}
                  <p className="text-xs text-slate-500 mt-0.5">
                    {client.projectCount
                      ? `Klien sejak ${client.since}, ${client.projectCount} project${client.ongoingCount ? ` (${client.ongoingCount} berjalan)` : ""}`
                      : "Belum ada project tercatat"}
                    {showPortal && client.certificateCount ? `, ${client.certificateCount} sertifikat` : ""}
                  </p>
                </div>
              </div>
              {canManage && (
                <div className="flex items-center gap-1 shrink-0">
                  {showPortal && <button
                    onClick={() => setPortalUsersTarget(client)}
                    className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-accent"
                    aria-label="Kelola akun portal"
                    title="Akun portal"
                  >
                    <KeyRound className="h-4 w-4" />
                  </button>}
                  <button
                    onClick={() => openEdit(client)}
                    className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-accent"
                    aria-label="Ubah klien"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => {
                      setDeleteTarget(client);
                      setDeleteError(null);
                    }}
                    className="p-1.5 rounded hover:bg-signal-expiredBg text-slate-500 hover:text-signal-expired"
                    aria-label="Hapus klien"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            {client.projectCount > 0 && (
              <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                <p>
                  Total nilai kontrak <strong className="text-ink dark:text-slate-100">{rupiahShort(client.totalValue)}</strong>
                </p>
                {!!client.receivable && client.receivable > 0 && (
                  <p className="mt-0.5">
                    Tagihan belum dibayar <strong className="text-signal-soon">{rupiahShort(client.receivable)}</strong>
                  </p>
                )}
                {client.lastProject && <p className="mt-0.5 truncate" title={client.lastProject}>Terakhir: {client.lastProject}</p>}
                <Link href={`/projects?client=${client.id}`} className="mt-1 inline-block font-semibold text-accent hover:underline">
                  Lihat project klien ini
                </Link>
              </div>
            )}

            {(client.contactPerson || client.email || client.phone || client.address) && (
              <div className="mt-4 pt-4 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                {client.contactPerson && (
                  <p className="flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5 text-slate-400" /> {client.contactPerson}
                  </p>
                )}
                {client.email && (
                  <p className="flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-slate-400" /> {client.email}
                  </p>
                )}
                {client.phone && (
                  <p className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-slate-400" /> {client.phone}
                  </p>
                )}
                {client.address && (
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" /> {client.address}
                  </p>
                )}
              </div>
            )}
          </Card>
        ))}
      </div>

      <Modal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        title={editTarget ? "Ubah klien" : "Tambah klien"}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="client-name">Nama perusahaan</Label>
            <Input id="client-name" error={errors.name?.message} {...register("name")} />
          </div>
          <div>
            <Label htmlFor="client-contact">Narahubung</Label>
            <Input id="client-contact" error={errors.contactPerson?.message} {...register("contactPerson")} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="client-email">Email</Label>
              <Input id="client-email" type="email" error={errors.email?.message} {...register("email")} />
            </div>
            <div>
              <Label htmlFor="client-phone">Telepon</Label>
              <Input id="client-phone" error={errors.phone?.message} {...register("phone")} />
            </div>
          </div>
          <div>
            <Label htmlFor="client-address">Alamat</Label>
            <Textarea id="client-address" rows={2} error={errors.address?.message} {...register("address")} />
          </div>

          {serverError && (
            <Notice tone="danger">
              {serverError}
            </Notice>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" isLoading={isSubmitting}>
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Hapus klien">
        <p className="text-sm text-slate-600">
          Apakah Anda yakin ingin menghapus klien <strong className="text-ink">{deleteTarget?.name}</strong>?
        </p>
        {deleteError && (
          <Notice tone="danger" className="mt-3">
            {deleteError}
          </Notice>
        )}
        <div className="flex justify-end gap-2 mt-5">
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            Batal
          </Button>
          <Button variant="danger" isLoading={deleting} onClick={handleDelete}>
            Hapus
          </Button>
        </div>
      </Modal>

      {portalUsersTarget && (
        <ClientPortalUsersModal
          clientId={portalUsersTarget.id}
          clientName={portalUsersTarget.name}
          isOpen={!!portalUsersTarget}
          onClose={() => setPortalUsersTarget(null)}
        />
      )}
    </div>
  );
}
