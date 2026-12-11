"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, FileSignature, FileSpreadsheet, Plus, UserCheck, UserX } from "lucide-react";
import { EmployeeImport } from "@/components/hr/EmployeeImport";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { StatCard, StatGrid } from "@/components/ui/Stat";
import { SearchPopoverButton } from "@/components/ui/SearchPopoverButton";
import { useToast } from "@/components/ui/Toast";
import { ENTITY_ICON } from "@/lib/entity-icons";
import { SubTabs, fmtDate } from "@/components/project/monitoring/shared";
import { EmployeeForm, EMPTY_EMPLOYEE, type Options } from "@/components/hr/EmployeeForm";
import { LevelPill, Pill, TYPE_TONE } from "@/components/hr/ui";
import { EMPLOYEE_TYPES } from "@/lib/hr-shared";
import type { EmployeeRow } from "@/lib/hr-queries";

type TypeFilter = "" | (typeof EMPLOYEE_TYPES)[number];

/** Database pegawai: satu daftar untuk semua jenis pegawai, klik baris untuk Detail Pegawai. */
export function EmployeeManager({ rows, options, canManage = true }: { rows: EmployeeRow[]; options: Options; canManage?: boolean }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [q, setQ] = useState("");
  const [type, setType] = useState<TypeFilter>("");
  const [status, setStatus] = useState<"aktif" | "nonaktif" | "semua">("aktif");
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);

  const active = rows.filter((r) => r.isActive);
  const ptt = active.filter((r) => r.needsContract);
  const soon = ptt.filter((r) => r.contract && (r.contract.level === "H-60" || r.contract.level === "H-30")).length;
  const ended = ptt.filter((r) => r.contract?.level === "Expired").length;
  const noContract = ptt.filter((r) => !r.contract).length;

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (status === "semua" || (status === "aktif" ? r.isActive : !r.isActive)) &&
        (!type || r.employeeType === type) &&
        (!t || [r.name, r.npp || "", r.email, r.position || "", r.department || "", r.field || "", r.workUnit || "", r.projectName || ""].some((v) => v.toLowerCase().includes(t)))
    );
  }, [rows, q, type, status]);

  // tampilkan cabang bila daftar berisi lebih dari satu cabang (pengguna pusat, semua cabang)
  const showBranch = new Set(rows.map((r) => r.branchName)).size > 1;
  const count = (k: TypeFilter) => rows.filter((r) => (status === "semua" || (status === "aktif" ? r.isActive : !r.isActive)) && (!k || r.employeeType === k)).length;

  return (
    <div className="space-y-5">
      <StatGrid cols={4}>
        <StatCard icon={UserCheck} label="Pegawai aktif" value={`${active.length} orang`} sub={EMPLOYEE_TYPES.map((t) => `${active.filter((r) => r.employeeType === t).length} ${t}`).join(", ")} />
        <StatCard icon={FileSignature} label="Kontrak segera berakhir" tone={soon ? "warn" : "good"} value={`${soon} orang`} sub="PTT dengan kontrak berakhir dalam 60 hari" href="/employees/contracts" />
        <StatCard icon={AlertTriangle} label="Kontrak sudah berakhir" tone={ended ? "bad" : "good"} value={`${ended} orang`} sub="Masih aktif, perlu perpanjangan atau pemutusan" href="/employees/contracts" />
        <StatCard icon={UserX} label="PTT tanpa kontrak" tone={noContract ? "warn" : "good"} value={`${noContract} orang`} sub="Belum ada kontrak tercatat, tidak bisa diingatkan" href="/employees/contracts" />
      </StatGrid>

      <Card>
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 lg:flex-row lg:items-center dark:border-slate-800">
          <SubTabs<TypeFilter>
            items={[{ key: "", label: `Semua ${count("")}` }, ...EMPLOYEE_TYPES.map((t) => ({ key: t as TypeFilter, label: `${t} ${count(t)}` }))]}
            value={type}
            onChange={setType}
          />
          <div className="flex flex-1 flex-wrap items-center gap-3 lg:justify-end">
            <div className="w-40">
              <Select aria-label="Status pegawai" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                <option value="aktif">Aktif</option>
                <option value="nonaktif">Nonaktif</option>
                <option value="semua">Semua status</option>
              </Select>
            </div>
            <div className="w-full sm:w-60">
              <SearchPopoverButton value={q} onChange={setQ} label="Cari pegawai" placeholder="Nama, NPP, jabatan, bidang, project" />
            </div>
            {canManage && (
              <Button variant="outline" onClick={() => setImporting(true)}>
                <FileSpreadsheet className="h-4 w-4" />
                Impor Excel
              </Button>
            )}
            {canManage && (
              <Button onClick={() => setAdding(true)}>
                <Plus className="h-4 w-4" />
                Tambah pegawai
              </Button>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-slate-500">
            {rows.length === 0 ? "Belum ada pegawai. Tambahkan pegawai pertama, atau impor sekaligus lewat Impor Excel." : "Tidak ada pegawai yang cocok dengan filter."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="m-cards w-full text-sm">
              <thead>
                <tr className="th-row">
                  <th className="py-2.5 pl-5 pr-3 font-semibold">Pegawai</th>
                  <th className="px-3 py-2.5 font-semibold">Jenis</th>
                  <th className="px-3 py-2.5 font-semibold">Penempatan</th>
                  <th className="px-3 py-2.5 font-semibold">Kontrak</th>
                  <th className="py-2.5 pl-3 pr-5 text-right font-semibold">Sertifikasi</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => router.push(`/employees/${r.id}`)}
                    className="cursor-pointer border-b border-line/70 align-top last:border-0 hover:bg-slate-50 dark:border-slate-800/60 dark:hover:bg-slate-800/40"
                  >
                    <td className="min-w-[13rem] py-3 pl-5 pr-3">
                      <Link href={`/employees/${r.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold text-ink hover:text-accent hover:underline dark:text-slate-100">
                        {r.name}
                      </Link>
                      <p className="text-[12.5px] text-slate-500">{[r.npp, r.position].filter(Boolean).join(", ") || r.email}</p>
                      {!r.isActive && <Pill tone="muted" className="mt-1">Nonaktif</Pill>}
                      {r.pendingTermination && (
                        <Pill tone="warn" className="mt-1">
                          {r.pendingTermination.type} {fmtDate(r.pendingTermination.date)}
                        </Pill>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <Pill tone={TYPE_TONE[r.employeeType] || "muted"}>{r.employeeType}</Pill>
                    </td>
                    <td className="min-w-[12rem] px-3 py-3 text-[13px] text-slate-600 dark:text-slate-300">
                      {r.projectName ? <p className="font-medium text-ink dark:text-slate-100">{r.projectName}</p> : null}
                      <p className="text-[12.5px] text-slate-500">{[r.field, r.workUnit, r.department].filter(Boolean).join(", ") || "-"}</p>
                      {showBranch && <p className="text-[12px] text-slate-400">{r.branchName || "Tanpa cabang"}</p>}
                    </td>
                    <td className="min-w-[11rem] px-3 py-3">
                      {!r.needsContract ? (
                        <span className="text-[12.5px] text-slate-400">Tidak memakai PKWT</span>
                      ) : r.contract ? (
                        <div className="space-y-1">
                          <LevelPill level={r.contract.level} days={r.contract.days} date={fmtDate(r.contract.end)} />
                          <p className="text-[12px] text-slate-500">s.d. {fmtDate(r.contract.end)}</p>
                        </div>
                      ) : (
                        <Pill tone="warn">Belum ada kontrak</Pill>
                      )}
                      {r.assessment && r.assessment.level !== "Aktif" && (
                        <p className="mt-1 text-[12px] text-signal-soon">Asesmen: {r.assessment.level === "Belum Ada" ? "belum ada" : r.assessment.level}</p>
                      )}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right font-mono text-[12.5px] text-slate-500">{r.certCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {importing && <EmployeeImport onClose={() => setImporting(false)} />}
      {adding && (
        <EmployeeForm
          initial={EMPTY_EMPLOYEE}
          options={options}
          onClose={() => setAdding(false)}
          onSaved={(e) => {
            setAdding(false);
            showToast("Pegawai berhasil ditambahkan.");
            router.push(`/employees/${e.id}`);
          }}
        />
      )}
    </div>
  );
}

export const EMPLOYEE_ICON = ENTITY_ICON.employee;
