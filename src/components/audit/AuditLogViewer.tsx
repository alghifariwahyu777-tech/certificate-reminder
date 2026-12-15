"use client";

import { useCallback, useEffect, useState } from "react";
import { prettyRoleCodes } from "@/lib/permissions";
import {
  Eye,
  Download,
  ChevronLeft,
  ChevronRight,
  LogIn,
  LogOut,
  Plus,
  Pencil,
  Trash2,
  Upload,
  RefreshCw,
  Send,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { Input, Select } from "@/components/ui/Input";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { SkeletonListItems } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { SearchPopoverButton } from "@/components/ui/SearchPopoverButton";
import { filterGroupClass } from "@/components/ui/Toolbar";

type AuditLogItem = {
  id: string;
  userName: string;
  action: string;
  entityType: string;
  entityId: string | null;
  description: string;
  createdAt: string;
};

const ACTION_ICONS: Record<string, typeof LogIn> = {
  LOGIN: LogIn,
  LOGOUT: LogOut,
  CREATE: Plus,
  UPDATE: Pencil,
  DELETE: Trash2,
  RESTORE: RotateCcw,
  PERMANENT_DELETE: XCircle,
  UPLOAD: Upload,
  RENEW: RefreshCw,
  SEND_REMINDER: Send,
  VIEW_PRIVATE: Eye,
  EXPORT: Download,
};

const ACTION_COLORS: Record<string, string> = {
  LOGIN: "text-signal-active bg-signal-activeBg border-signal-activeBorder",
  LOGOUT: "text-slate-500 bg-slate-100 border-slate-200",
  CREATE: "text-signal-active bg-signal-activeBg border-signal-activeBorder",
  UPDATE: "text-accent bg-accent/5 border-accent/20",
  DELETE: "text-signal-expired bg-signal-expiredBg border-signal-expiredBorder",
  RESTORE: "text-signal-active bg-signal-activeBg border-signal-activeBorder",
  PERMANENT_DELETE: "text-signal-expired bg-signal-expiredBg border-signal-expiredBorder",
  UPLOAD: "text-accent bg-accent/5 border-accent/20",
  RENEW: "text-signal-soon bg-signal-soonBg border-signal-soonBorder",
  SEND_REMINDER: "text-ink bg-ink/5 border-ink/10",
  VIEW_PRIVATE: "text-signal-soon bg-signal-soonBg border-signal-soonBorder",
  EXPORT: "text-accent bg-accent/5 border-accent/20",
};

// Keep in sync with AuditEntityType / AuditAction in src/lib/audit.ts.
const ENTITY_TYPES = [
  "Certificate",
  "Category",
  "Department",
  "Client",
  "User",
  "Renewal",
  "Auth",
  "Reminder",
  "Service",
  "Application",
  "Employee",
  "PersonnelCertification",
  "Project",
  "ProjectAddendum",
  "ProjectMonitoring",
  "Equipment",
  "Supervisor",
  "Branch",
  "Settings",
  "FileTemplate",
  "AI",
];

const ENTITY_LABEL: Record<string, string> = {
  Certificate: "Sertifikat klien",
  Category: "Kategori",
  Department: "Divisi",
  Client: "Klien",
  User: "Pengguna",
  Renewal: "Perpanjangan sertifikat",
  Auth: "Masuk dan keluar",
  Reminder: "Reminder",
  Service: "Layanan",
  Application: "Permohonan",
  Employee: "Pegawai",
  PersonnelCertification: "Sertifikasi personil",
  Project: "Project",
  ProjectAddendum: "Addendum project",
  ProjectMonitoring: "Monitoring project",
  Equipment: "Alat",
  Supervisor: "Atasan",
  Branch: "Cabang",
  Settings: "Pengaturan",
  FileTemplate: "Template berkas",
  AI: "Asisten AI",
};

const ACTION_LABEL: Record<string, string> = {
  LOGIN: "Masuk",
  LOGOUT: "Keluar",
  CREATE: "Menambah",
  UPDATE: "Mengubah",
  DELETE: "Menghapus",
  RESTORE: "Memulihkan",
  PERMANENT_DELETE: "Menghapus permanen",
  UPLOAD: "Mengunggah",
  RENEW: "Memperpanjang",
  SEND_REMINDER: "Mengirim reminder",
  VIEW_PRIVATE: "Membuka data pribadi",
  EXPORT: "Mengekspor",
  AI_USE: "Memakai Asisten AI",
};
const ACTIONS = [
  "LOGIN",
  "LOGOUT",
  "CREATE",
  "UPDATE",
  "DELETE",
  "RESTORE",
  "PERMANENT_DELETE",
  "UPLOAD",
  "RENEW",
  "SEND_REMINDER",
  "VIEW_PRIVATE",
  "EXPORT",
  "AI_USE",
];

export function AuditLogViewer() {
  const { showToast } = useToast();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [page, setPage] = useState(1);

  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [pagination, setPagination] = useState<{ page: number; totalPages: number; total: number } | null>(
    null
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, action, entityType]);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({
      search: debouncedSearch,
      action,
      entityType,
      page: String(page),
      pageSize: "20",
    });
    try {
      const res = await fetch(`/api/audit-log?${params.toString()}`);
      const data = await res.json();
      setLogs(data.logs || []);
      setPagination(data.pagination || null);
    } catch {
      showToast("Gagal memuat audit log.", "error");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, action, entityType, page]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  return (
    <div className="space-y-4">
      <div className={filterGroupClass}>
        <div>
          <SearchPopoverButton
            value={search}
            onChange={setSearch}
            label="Cari aktivitas"
            placeholder="Nama pengguna atau deskripsi..."
          />
        </div>
        <Select value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">Semua aksi</option>
          {ACTIONS.map((a) => (
            <option key={a} value={a}>
              {ACTION_LABEL[a] ?? a}
            </option>
          ))}
        </Select>
        <Select value={entityType} onChange={(e) => setEntityType(e.target.value)}>
          <option value="">Semua jenis data</option>
          {ENTITY_TYPES.map((e) => (
            <option key={e} value={e}>
              {ENTITY_LABEL[e] ?? e}
            </option>
          ))}
        </Select>
      </div>

      <Card>
        {loading ? (
          <SkeletonListItems items={8} />
        ) : logs.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">Tidak ada aktivitas yang cocok.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.map((log) => {
              const Icon = ACTION_ICONS[log.action] || Pencil;
              return (
                <div key={log.id} className="flex items-start gap-3 px-5 py-3.5">
                  <div
                    className={`h-8 w-8 rounded flex items-center justify-center border shrink-0 ${
                      ACTION_COLORS[log.action] || "text-slate-500 bg-slate-100 border-slate-200"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink">{prettyRoleCodes(log.description)}</p>
                    <p className="text-xs text-slate-400 mt-0.5 font-mono">
                      {log.userName}, {ENTITY_LABEL[log.entityType] ?? log.entityType},{" "}
                      {new Date(log.createdAt).toLocaleString("id-ID", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {pagination && pagination.total > 0 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-sm text-slate-500">
            <span>{pagination.total} aktivitas tercatat</span>
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" disabled={pagination.page <= 1} onClick={() => setPage((p) => p - 1)}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-xs font-mono px-2">
                {pagination.page} / {pagination.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
