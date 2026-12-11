"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Eye, Pencil, Trash2, X, ArrowUpDown } from "lucide-react";
import { SearchPopoverButton } from "@/components/ui/SearchPopoverButton";
import { filterGroupClass, toolbarActionsClass, toolbarClass } from "@/components/ui/Toolbar";
import { Input, Select } from "@/components/ui/Input";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/utils";
import { getDaysRemaining } from "@/lib/status";
import { HEALTH_BADGE_CLASS, HEALTH_LABEL, formatPercent, type ProjectHealth } from "@/lib/project-monitoring-shared";
import { ProgressBar } from "@/components/project/monitoring/shared";

type ProjectItem = {
  id: string;
  projectNumber: string;
  projectName: string;
  categoryName: string;
  clientName: string;
  clientId?: string | null;
  pic: string;
  /** project ini dipegang pengguna yang sedang masuk */
  mine?: boolean;
  targetEndDate: string;
  status: "ONGOING" | "COMPLETED" | "CANCELLED";
  contractValue: string | null;
  actualPercent: number;
  plannedPercent: number;
  health: ProjectHealth;
};

const STATUS_LABEL: Record<string, string> = { ONGOING: "Berjalan", COMPLETED: "Selesai", CANCELLED: "Dibatalkan" };
const STATUS_CLASS: Record<string, string> = {
  ONGOING: "bg-blue-50 text-blue-700 border-blue-200",
  COMPLETED: "bg-signal-activeBg text-signal-active border-signal-activeBorder",
  CANCELLED: "bg-slate-100 text-slate-500 border-slate-200",
};

function formatRupiah(value: string | null) {
  if (!value) return "-";
  const num = Number(value);
  if (isNaN(num)) return "-";
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(num);
}

export function ProjectListClient({
  initialProjects,
  categories,
  canManage = true,
  canDelete = canManage,
  extraActions,
  initialSearch = "",
  initialClientId = "",
  initialMine = false,
}: {
  initialProjects: ProjectItem[];
  categories: { id: string; name: string }[];
  canManage?: boolean;
  /** Deleting projects is reserved to Administrators. */
  canDelete?: boolean;
  extraActions?: React.ReactNode;
  /** kata pencarian awal, mis. nama klien dari halaman Daftar Klien */
  initialSearch?: string;
  /** saring ke satu klien (dari halaman Daftar Klien) */
  initialClientId?: string;
  /** tampilkan hanya project yang dipegang pengguna ini */
  initialMine?: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [search, setSearch] = useState(initialSearch);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [clientFilter, setClientFilter] = useState(initialClientId);
  const [mineOnly, setMineOnly] = useState(initialMine);
  const hasMine = initialProjects.some((p) => p.mine);
  const clientFilterName = clientFilter ? initialProjects.find((p) => p.clientId === clientFilter)?.clientName ?? "klien terpilih" : "";
  const [sortBy, setSortBy] = useState("targetEndDate");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [items, setItems] = useState(initialProjects);
  const [deleteTarget, setDeleteTarget] = useState<ProjectItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result = items.filter((p) => {
      const matchesSearch =
        !q ||
        p.projectName.toLowerCase().includes(q) ||
        p.projectNumber.toLowerCase().includes(q) ||
        p.clientName.toLowerCase().includes(q) ||
        p.pic.toLowerCase().includes(q);
      const matchesCategory = !categoryFilter || p.categoryName === categoryFilter;
      const matchesStatus = !statusFilter || p.status === statusFilter;
      const matchesYear = !yearFilter || new Date(p.targetEndDate).getFullYear().toString() === yearFilter;
      const matchesClient = !clientFilter || p.clientId === clientFilter;
      const matchesMine = !mineOnly || p.mine;
      return matchesSearch && matchesCategory && matchesStatus && matchesYear && matchesClient && matchesMine;
    });

    const dir = sortDir === "asc" ? 1 : -1;
    result.sort((a, b) => {
      switch (sortBy) {
        case "projectNumber":
          return a.projectNumber.localeCompare(b.projectNumber) * dir;
        case "projectName":
          return a.projectName.localeCompare(b.projectName) * dir;
        case "clientName":
          return a.clientName.localeCompare(b.clientName) * dir;
        case "contractValue":
          return ((Number(a.contractValue) || 0) - (Number(b.contractValue) || 0)) * dir;
        case "targetEndDate":
        default:
          return (new Date(a.targetEndDate).getTime() - new Date(b.targetEndDate).getTime()) * dir;
      }
    });
    return result;
  }, [items, search, categoryFilter, statusFilter, yearFilter, clientFilter, mineOnly, sortBy, sortDir]);

  function toggleSort(field: string) {
    if (sortBy === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(field);
      setSortDir("asc");
    }
  }

  const years = useMemo(() => {
    const current = new Date().getFullYear();
    return Array.from({ length: 7 }, (_, i) => current - 2 + i);
  }, []);

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds((prev) => (prev.size === filtered.length ? new Set() : new Set(filtered.map((p) => p.id))));
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/projects/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        showToast(body.message || "Gagal menghapus project.", "error");
        return;
      }
      setItems((prev) => prev.filter((i) => i.id !== deleteTarget.id));
      showToast("Project dipindahkan ke Sampah.");
      setDeleteTarget(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  async function confirmBulkDelete() {
    setBulkDeleting(true);
    try {
      const res = await fetch("/api/projects/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: Array.from(selectedIds) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(body.message || "Gagal menghapus project terpilih.", "error");
        return;
      }
      setItems((prev) => prev.filter((i) => !selectedIds.has(i.id)));
      showToast(`${body.deletedCount} project berhasil dihapus.`);
      setBulkDeleteOpen(false);
      setSelectedIds(new Set());
      router.refresh();
    } finally {
      setBulkDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className={toolbarClass}>
        <div className={filterGroupClass}>
          <div>
            <SearchPopoverButton
              value={search}
              onChange={setSearch}
              label="Cari project"
              placeholder="Nama, nomor, klien, atau PIC..."
            />
          </div>
          {hasMine && (
            <Select value={mineOnly ? "mine" : ""} onChange={(e) => setMineOnly(e.target.value === "mine")} aria-label="Pemilik project">
              <option value="">Semua project</option>
              <option value="mine">Project saya</option>
            </Select>
          )}
          {clientFilter && (
            <button
              type="button"
              onClick={() => setClientFilter("")}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-accent/30 bg-accent/5 px-3 text-sm text-accent hover:bg-accent/10"
              title="Hapus saringan klien"
            >
              Klien: <span className="max-w-[180px] truncate font-semibold">{clientFilterName}</span> ×
            </button>
          )}
          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="">Semua kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Semua status</option>
            <option value="ONGOING">Berjalan</option>
            <option value="COMPLETED">Selesai</option>
            <option value="CANCELLED">Dibatalkan</option>
          </Select>
          <Select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)}>
            <option value="">Semua tahun</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
        </div>
        <div className={toolbarActionsClass}>
          {extraActions}
          {canManage && (
            <Link href="/projects/new">
              <Button className="w-full">
                <Plus className="h-4 w-4" />
                Tambah project
              </Button>
            </Link>
          )}
        </div>
      </div>

      {canDelete && selectedIds.size > 0 && (
        <div className="flex items-center justify-between rounded-md border border-accent/30 bg-accent/5 px-4 py-2.5">
          <span className="text-sm text-ink">
            <strong>{selectedIds.size}</strong> project dipilih
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setSelectedIds(new Set())}>
              <X className="h-3.5 w-3.5" />
              Batal
            </Button>
            <Button variant="danger" size="sm" onClick={() => setBulkDeleteOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" />
              Hapus terpilih
            </Button>
          </div>
        </div>
      )}

      <Card>
        <div className="overflow-x-auto">
          <table className="m-cards w-full text-sm">
            <thead>
              <tr className="th-row">
                {canDelete && (
                  <th className="px-4 py-3 font-medium w-10">
                    <input
                      type="checkbox"
                      checked={filtered.length > 0 && selectedIds.size === filtered.length}
                      onChange={toggleSelectAll}
                      className="rounded border-slate-300"
                    />
                  </th>
                )}
                <th className="px-4 py-3 font-medium">
                  <SortHeader label="Project" field="projectName" current={sortBy} dir={sortDir} onToggle={toggleSort} />
                </th>
                <th className="px-4 py-3 font-medium">
                  <SortHeader label="Klien" field="clientName" current={sortBy} dir={sortDir} onToggle={toggleSort} />
                </th>
                <th className="px-4 py-3 font-medium">
                  <SortHeader label="Target selesai" field="targetEndDate" current={sortBy} dir={sortDir} onToggle={toggleSort} />
                </th>
                <th className="px-4 py-3 font-medium">
                  <SortHeader label="Nilai kontrak" field="contractValue" current={sortBy} dir={sortDir} onToggle={toggleSort} />
                </th>
                <th className="px-4 py-3 font-medium">Progres</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={canDelete ? 8 : 7} className="px-4 py-10 text-center text-slate-500">
                    Belum ada project yang cocok.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const days = getDaysRemaining(p.targetEndDate);
                  return (
                    <tr key={p.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                      {canDelete && (
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(p.id)}
                            onChange={() => toggleSelect(p.id)}
                            className="rounded border-slate-300"
                          />
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <Link href={`/projects/${p.id}`} className="font-semibold text-ink hover:text-accent dark:text-slate-100">
                          {p.projectName}
                        </Link>
                        <p className="text-xs text-slate-500">
                          {p.projectNumber}, {p.categoryName}, PIC {p.pic}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{p.clientName}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {formatDate(p.targetEndDate)}
                        {p.status === "ONGOING" && (
                          <p className="text-xs text-slate-400">
                            {days >= 0 ? `${days} hari lagi` : `${Math.abs(days)} hari lalu`}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">{formatRupiah(p.contractValue)}</td>
                      <td className="px-4 py-3 min-w-[9rem]">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="tabular-nums text-ink font-medium">{formatPercent(p.actualPercent)}</span>
                          {p.status === "ONGOING" && (
                            <span className="text-slate-400 tabular-nums">rencana {formatPercent(p.plannedPercent, 0)}</span>
                          )}
                        </div>
                        <ProgressBar value={p.actualPercent} marker={p.status === "ONGOING" ? p.plannedPercent : undefined} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          {p.status === "ONGOING" ? (
                            <span className={`stamp-badge ${HEALTH_BADGE_CLASS[p.health]}`}>{HEALTH_LABEL[p.health]}</span>
                          ) : (
                            <span className={`stamp-badge ${STATUS_CLASS[p.status]}`}>{STATUS_LABEL[p.status]}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            href={`/projects/${p.id}`}
                            className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-accent"
                            aria-label="Lihat detail"
                          >
                            <Eye className="h-4 w-4" />
                          </Link>
                          {canManage && (
                            <>
                              <Link
                                href={`/projects/${p.id}/edit`}
                                className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-accent"
                                aria-label="Ubah"
                              >
                                <Pencil className="h-4 w-4" />
                              </Link>
                              {canDelete && (
                                <button
                                  onClick={() => setDeleteTarget(p)}
                                  className="p-1.5 rounded hover:bg-signal-expiredBg text-slate-500 hover:text-signal-expired"
                                  aria-label="Hapus"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Hapus project">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Apakah Anda yakin ingin menghapus project{" "}
          <strong className="text-ink dark:text-slate-100">{deleteTarget?.projectName}</strong>? Data akan
          dipindahkan ke Sampah dan bisa dipulihkan.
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

      <Modal isOpen={bulkDeleteOpen} onClose={() => setBulkDeleteOpen(false)} title="Hapus project terpilih">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Akan memindahkan <strong>{selectedIds.size}</strong> project ke Sampah. Data bisa dipulihkan
          nanti dari halaman Sampah. Lanjutkan?
        </p>
        <div className="flex justify-end gap-2 mt-5">
          <Button variant="outline" onClick={() => setBulkDeleteOpen(false)}>
            Batal
          </Button>
          <Button variant="danger" isLoading={bulkDeleting} onClick={confirmBulkDelete}>
            Hapus {selectedIds.size} Project
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function SortHeader({
  label,
  field,
  current,
  dir,
  onToggle,
}: {
  label: string;
  field: string;
  current: string;
  dir: "asc" | "desc";
  onToggle: (field: string) => void;
}) {
  const active = current === field;
  return (
    <button
      onClick={() => onToggle(field)}
      className={`flex items-center gap-1 hover:text-ink ${active ? "text-ink" : ""}`}
    >
      {label}
      <ArrowUpDown className={`h-3 w-3 ${active ? "text-accent" : "text-slate-300"} ${active && dir === "desc" ? "rotate-180" : ""}`} />
    </button>
  );
}
