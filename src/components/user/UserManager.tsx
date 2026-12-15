"use client";

import { ALL_AREAS, AREA_LABEL, ASSIGNABLE_ROLES, ROLE_DUTY, ROLE_LABEL, rolesFor, type Role } from "@/lib/permissions";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Pencil, Trash2, ShieldCheck, Eye, UserCircle2 } from "lucide-react";
import { Card, CardHead } from "@/components/ui/Card";
import { Input, Label, Select } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { createUserSchema, updateUserSchema, type CreateUserInput, type UpdateUserInput } from "@/lib/validations";
import { formatDate } from "@/lib/utils";
import { Notice } from "@/components/ui/Notice";

const ROLE_OPTIONS: Role[] = [...ASSIGNABLE_ROLES];

type UserItem = {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: string;
  branchId?: string | null;
};

type BranchOpt = { id: string; code: string; name: string };

export function UserManager({
  currentUserId,
  initialUsers,
  branches = [],
  isCentral = true,
}: {
  currentUserId: string;
  initialUsers: UserItem[];
  branches?: BranchOpt[];
  isCentral?: boolean;
}) {
  const branchName = (id?: string | null) => {
    const b = branches.find((x) => x.id === id);
    return b ? `${b.code}, ${b.name}` : "Pusat";
  };
  const showBranch = isCentral && branches.length > 0;
  const { showToast } = useToast();
  const [users, setUsers] = useState(initialUsers);

  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<UserItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const addForm = useForm<CreateUserInput>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { role: "VIEWER" },
  });

  const editForm = useForm<UpdateUserInput>({ resolver: zodResolver(updateUserSchema) });
  const addRole = addForm.watch("role");
  const editRole = editForm.watch("role");

  function openAdd() {
    setServerError(null);
    addForm.reset({ name: "", email: "", password: "", role: "VIEWER", branchId: "" });
    setAddOpen(true);
  }

  async function onAdd(data: CreateUserInput) {
    setServerError(null);
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const body = await res.json();
    if (!res.ok) {
      setServerError(body.message || "Gagal menambahkan pengguna.");
      return;
    }
    setUsers((prev) => [...prev, body.user]);
    showToast("Pengguna berhasil ditambahkan.");
    setAddOpen(false);
  }

  function openEdit(user: UserItem) {
    setServerError(null);
    editForm.reset({ name: user.name, role: user.role as Role, isActive: user.isActive, password: "", branchId: user.branchId || "" });
    setEditTarget(user);
  }

  async function onEdit(data: UpdateUserInput) {
    if (!editTarget) return;
    setServerError(null);
    const payload = { ...data, password: data.password || undefined, branchId: data.branchId || null };
    const res = await fetch(`/api/users/${editTarget.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    if (!res.ok) {
      setServerError(body.message || "Gagal memperbarui pengguna.");
      return;
    }
    setUsers((prev) => prev.map((u) => (u.id === editTarget.id ? body.user : u)));
    showToast("Pengguna berhasil diperbarui.");
    setEditTarget(null);
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      const res = await fetch(`/api/users/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setDeleteError(body.message || "Gagal menghapus pengguna.");
        return;
      }
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      showToast("Pengguna berhasil dihapus.");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500">{users.length} pengguna terdaftar</p>
        <Button onClick={openAdd}>
          <Plus className="h-4 w-4" />
          Tambah pengguna
        </Button>
      </div>

      <Card>
        <div className="divide-y divide-slate-100">
          {users.map((user) => (
            <div key={user.id} className="flex items-center justify-between px-4 py-3.5 gap-2 sm:px-5 sm:gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="h-9 w-9 rounded-full bg-brand-blueDark text-white flex items-center justify-center text-xs font-semibold font-mono shrink-0">
                  {user.name
                    .split(" ")
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-ink truncate">{user.name}</p>
                    {user.id === currentUserId && (
                      <span className="text-[10px] text-slate-400 font-mono">(Anda)</span>
                    )}
                    {!user.isActive && (
                      <span className="stamp-badge text-signal-expired bg-signal-expiredBg border-signal-expiredBorder">
                        Nonaktif
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 truncate">
                    {user.email}
                    {showBranch && <span className="block truncate text-slate-500 sm:inline"><span className="hidden sm:inline">, </span>{branchName(user.branchId)}</span>}
                  </p>
                  <span className="mt-1 inline-flex sm:hidden"><span className="stamp-badge border-[#C9DDF0] bg-[#EEF5FB] text-brand-blueDark dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" title={ROLE_DUTY[user.role as Role]}>
                      {ROLE_LABEL[user.role as Role] ?? user.role}
                    </span></span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0 sm:gap-3">
                <span className="hidden sm:inline-flex"><span className="stamp-badge border-[#C9DDF0] bg-[#EEF5FB] text-brand-blueDark dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" title={ROLE_DUTY[user.role as Role]}>
                  {ROLE_LABEL[user.role as Role] ?? user.role}
                </span></span>
                <button
                  onClick={() => openEdit(user)}
                  className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-accent"
                  aria-label="Ubah pengguna"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  onClick={() => {
                    setDeleteTarget(user);
                    setDeleteError(null);
                  }}
                  disabled={user.id === currentUserId}
                  className="p-1.5 rounded hover:bg-signal-expiredBg text-slate-500 hover:text-signal-expired disabled:opacity-30 disabled:hover:bg-transparent"
                  aria-label="Hapus pengguna"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardHead title="Hak akses per peran" description="Semua peran dapat melihat data cabangnya. Data pribadi pegawai (NIK, rekening, upah, kompensasi) hanya terbuka untuk Human Capital dan Admin, upah juga untuk Keuangan." />
        <div className="mt-2 overflow-x-auto">
          <table className="m-cards w-full min-w-[640px] text-sm">
            <thead>
              <tr className="th-row">
                <th className="w-44 px-5 py-2.5">Peran</th>
                <th className="px-3 py-2.5">Tugas</th>
                <th className="px-5 py-2.5">Boleh mengubah</th>
              </tr>
            </thead>
            <tbody>
              {ROLE_OPTIONS.map((r) => {
                const areas = ALL_AREAS.filter((a) => rolesFor(a).includes(r));
                return (
                  <tr key={r} className="border-t border-line/70 align-top dark:border-slate-800">
                    <td className="px-5 py-3 font-semibold text-ink dark:text-slate-100">{ROLE_LABEL[r]}</td>
                    <td className="px-3 py-3 text-slate-600 dark:text-slate-300">{ROLE_DUTY[r]}</td>
                    <td className="px-5 py-3">
                      {areas.length === 0 ? (
                        <span className="text-slate-400">Hanya melihat</span>
                      ) : r === "ADMIN" ? (
                        <span className="rounded bg-[#EAF5EE] px-1.5 py-0.5 text-[11.5px] font-semibold text-signal-active">Semua data</span>
                      ) : (
                        <span className="flex flex-wrap gap-1">
                          {areas.map((a) => (
                            <span key={a} className="rounded bg-[#EEF5FB] px-1.5 py-0.5 text-[11.5px] font-semibold text-brand-blueDark dark:bg-slate-800 dark:text-slate-200">
                              {AREA_LABEL[a]}
                            </span>
                          ))}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Add User Modal */}
      <Modal isOpen={addOpen} onClose={() => setAddOpen(false)} title="Tambah pengguna">
        <form onSubmit={addForm.handleSubmit(onAdd)} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="add-name">Nama</Label>
            <Input id="add-name" error={addForm.formState.errors.name?.message} {...addForm.register("name")} />
          </div>
          <div>
            <Label htmlFor="add-email">Email</Label>
            <Input
              id="add-email"
              type="email"
              error={addForm.formState.errors.email?.message}
              {...addForm.register("email")}
            />
          </div>
          <div>
            <Label htmlFor="add-password">Kata sandi</Label>
            <Input
              id="add-password"
              type="password"
              error={addForm.formState.errors.password?.message}
              {...addForm.register("password")}
            />
          </div>
          <div>
            <Label htmlFor="add-role">Peran</Label>
            <Select id="add-role" error={addForm.formState.errors.role?.message} {...addForm.register("role")}>
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </Select>
            <p className="mt-1 text-xs text-slate-500">{ROLE_DUTY[addRole as Role] ?? ""}</p>
          </div>
          {showBranch && (
            <div>
              <Label htmlFor="add-branch">Cabang</Label>
              <Select id="add-branch" disabled={false} {...addForm.register("branchId")}>
                <option value="">Pusat (melihat semua cabang)</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code}, {b.name}
                  </option>
                ))}
              </Select>
              <p className="mt-1 text-xs text-slate-500">Pengguna cabang hanya melihat dan mengubah data cabangnya.</p>
            </div>
          )}
          {serverError && (
            <Notice tone="danger">
              {serverError}
            </Notice>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Batal
            </Button>
            <Button type="submit" isLoading={addForm.formState.isSubmitting}>
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal isOpen={!!editTarget} onClose={() => setEditTarget(null)} title="Ubah pengguna">
        <form onSubmit={editForm.handleSubmit(onEdit)} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="edit-name">Nama</Label>
            <Input id="edit-name" error={editForm.formState.errors.name?.message} {...editForm.register("name")} />
          </div>
          <div>
            <Label>Email</Label>
            <Input value={editTarget?.email || ""} disabled className="bg-slate-50 text-slate-400" />
          </div>
          <div>
            <Label htmlFor="edit-password">Kata sandi baru (opsional)</Label>
            <Input
              id="edit-password"
              type="password"
              placeholder="Kosongkan jika tidak ingin mengubah"
              error={editForm.formState.errors.password?.message}
              {...editForm.register("password")}
            />
          </div>
          <div>
            <Label htmlFor="edit-role">Peran</Label>
            <Select
              id="edit-role"
              disabled={editTarget?.id === currentUserId}
              error={editForm.formState.errors.role?.message}
              {...editForm.register("role")}
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </Select>
            <p className="mt-1 text-xs text-slate-500">{ROLE_DUTY[editRole as Role] ?? ""}</p>
          </div>
          {showBranch && (
            <div>
              <Label htmlFor="edit-branch">Cabang</Label>
              <Select id="edit-branch" disabled={editTarget?.id === currentUserId} {...editForm.register("branchId")}>
                <option value="">Pusat (melihat semua cabang)</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code}, {b.name}
                  </option>
                ))}
              </Select>
              <p className="mt-1 text-xs text-slate-500">Pengguna cabang hanya melihat dan mengubah data cabangnya.</p>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              disabled={editTarget?.id === currentUserId}
              {...editForm.register("isActive")}
              className="rounded border-slate-300"
            />
            Akun aktif
          </label>
          {editTarget && (
            <p className="text-xs text-slate-400">Bergabung sejak {formatDate(editTarget.createdAt)}</p>
          )}
          {serverError && (
            <Notice tone="danger">
              {serverError}
            </Notice>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
              Batal
            </Button>
            <Button type="submit" isLoading={editForm.formState.isSubmitting}>
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Hapus pengguna">
        <p className="text-sm text-slate-600">
          Apakah Anda yakin ingin menghapus pengguna <strong className="text-ink">{deleteTarget?.name}</strong>?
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
    </div>
  );
}
