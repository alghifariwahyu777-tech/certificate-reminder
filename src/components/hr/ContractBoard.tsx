"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, BellRing, CalendarClock, Download, FileSignature, HandCoins, Send, UserMinus } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatCard, StatGrid } from "@/components/ui/Stat";
import { TabNav } from "@/components/ui/TabNav";
import { SearchPopoverButton } from "@/components/ui/SearchPopoverButton";
import { useToast } from "@/components/ui/Toast";
import { fmtDate } from "@/components/project/monitoring/shared";
import { LevelPill, Pill, TYPE_TONE } from "@/components/hr/ui";
import type { EmployeeRow } from "@/lib/hr-queries";
import type { CompCandidate } from "@/lib/compensation";
import { CompensationPanel, type CompRow } from "@/components/hr/CompensationPanel";

type Data = {
  warnDays: number;
  branchCode: string;
  recipients: string;
  rows: EmployeeRow[];
  terminations: { id: string; employeeId: string; name: string; employeeType: string; type: string; effectiveDate: string; status: string; letterComplete: boolean; reason: string | null }[];
  logs: { id: string; kind: string; level: string; subject: string; recipient: string; status: string; error: string | null; sentAt: string }[];
  candidates: CompCandidate[];
  compensations: CompRow[];
};
type Tab = "tindakan" | "semua" | "pemutusan" | "kompensasi" | "riwayat";

/** Pusat kontrak PKWT: siapa yang kontraknya segera berakhir, semua kontrak berjalan, resign / PHK, dan riwayat pengingat. */
export function ContractBoard({ data, canManage, showCompensation = true }: { data: Data; canManage: boolean; showCompensation?: boolean }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [tab, setTab] = useState<Tab>("tindakan");
  const [q, setQ] = useState("");
  const [running, setRunning] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const active = data.rows.filter((r) => r.isActive && r.needsContract);
  const urgent = active.filter((r) => (!r.contract || r.contract.level !== "Aktif" || (r.assessment && r.assessment.level !== "Aktif")));
  const h60 = active.filter((r) => r.contract?.level === "H-60").length;
  const h30 = active.filter((r) => r.contract?.level === "H-30").length;
  const expired = active.filter((r) => r.contract?.level === "Expired").length;
  const scheduled = data.terminations.filter((t) => t.status === "DIJADWALKAN").length;

  const match = (r: { name: string; projectName?: string | null; contract?: { number: string } | null }) => {
    const t = q.trim().toLowerCase();
    return !t || [r.name, r.projectName || "", r.contract?.number || ""].some((v) => v.toLowerCase().includes(t));
  };
  const list = useMemo(() => (tab === "tindakan" ? urgent : data.rows).filter(match).sort((a, b) => (a.contract?.days ?? -9999) - (b.contract?.days ?? -9999)), [tab, urgent, data.rows, q]); // eslint-disable-line react-hooks/exhaustive-deps

  async function runNow() {
    setRunning(true);
    try {
      const r = await fetch("/api/hr/reminders", { method: "POST" });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) return showToast(b.message || "Gagal menjalankan pengingat.", "error");
      showToast(b.sent ? `${b.sent} pengingat baru ${b.status === "SENT" ? "dikirim" : b.status === "SKIPPED" ? "dicatat (email belum dikonfigurasi)" : "gagal dikirim"}.` : "Tidak ada pengingat baru hari ini.");
      router.refresh();
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-5">
      <StatGrid cols={4}>
        <StatCard icon={CalendarClock} label="Berakhir dalam 60 hari" tone={h60 ? "warn" : "good"} value={`${h60} kontrak`} sub="Tahap H-60: siapkan perpanjangan atau penutupan" />
        <StatCard icon={AlertTriangle} label="Berakhir dalam 30 hari" tone={h30 ? "bad" : "good"} value={`${h30} kontrak`} sub="Tahap H-30: segera putuskan" />
        <StatCard icon={FileSignature} label="Sudah berakhir" tone={expired ? "bad" : "good"} value={`${expired} kontrak`} sub="Pegawai masih aktif tanpa kontrak berlaku" />
        <StatCard icon={UserMinus} label="Resign / PHK terjadwal" tone={scheduled ? "warn" : "default"} value={`${scheduled} orang`} sub="Nonaktif otomatis pada tanggal efektif" />
      </StatGrid>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <TabNav
          className="flex-1"
          label="Bagian kontrak pegawai"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "tindakan", label: "Perlu tindakan", badge: urgent.length || undefined, icon: BellRing },
            { key: "semua", label: `Semua kontrak ${data.rows.length}`, icon: FileSignature },
            { key: "pemutusan", label: `Resign / PHK ${data.terminations.length}`, icon: UserMinus },
            ...(showCompensation ? [{ key: "kompensasi" as Tab, label: "Kompensasi", icon: HandCoins, badge: data.candidates.length || undefined }] : []),
            { key: "riwayat", label: "Riwayat pengingat", icon: Send },
          ]}
        />
        {canManage && (
          <Button variant="outline" size="sm" isLoading={running} onClick={runNow} className="shrink-0">
            <Send className="h-4 w-4" />
            Kirim pengingat sekarang
          </Button>
        )}
      </div>

      {(tab === "tindakan" || tab === "semua") && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 dark:border-slate-800">
            <p className="text-[13px] text-slate-500">
              Pengingat dikirim otomatis setiap hari pada H-{data.warnDays}, H-30, dan saat berakhir (sampai 90 hari sesudahnya), satu kali per tahap.{" "}
              Email dikirim per cabang ke penerima yang diisi Admin cabang di Pengaturan, atau ke pengguna Human Capital cabang itu bila kosong. PM project ikut ditembuskan untuk PTT Proyek.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {tab === "semua" && picked.size > 0 && (
                <a href={`/api/employee-contracts/pkwt-form?ids=${[...picked].join(",")}`}>
                  <Button size="sm" variant="outline">
                    <Download className="h-4 w-4" />
                    Formulir Rincian PKWT ({picked.size})
                  </Button>
                </a>
              )}
              <div className="w-full sm:w-60">
                <SearchPopoverButton value={q} onChange={setQ} label="Cari" placeholder="Nama, project, nomor kontrak" />
              </div>
            </div>
          </div>
          {list.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-slate-500">
              {tab === "tindakan" ? "Tidak ada kontrak yang perlu ditindaklanjuti. Semua kontrak PTT masih berlaku lebih dari 60 hari." : "Belum ada pegawai PTT. Tambahkan di menu Karyawan dengan jenis PTT Reguler atau PTT Proyek."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="th-row">
                    {tab === "semua" && (
                      <th className="w-10 py-2.5 pl-5" title="Pilih untuk formulir PKWT">
                        <input type="checkbox" className="rounded border-slate-300" aria-label="Pilih semua" checked={list.length > 0 && list.every((r) => !r.contract || picked.has(r.contract.id))} onChange={(e) => setPicked(e.target.checked ? new Set(list.filter((r) => r.contract).map((r) => r.contract!.id)) : new Set())} />
                      </th>
                    )}
                    <th className="py-2.5 pl-5 pr-3 font-semibold">Pegawai</th>
                    <th className="px-3 py-2.5 font-semibold">Kontrak berjalan</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5 font-semibold">Catatan</th>
                    <th className="py-2.5 pl-3 pr-5" />
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.id} className="border-b border-line/70 align-top last:border-0 dark:border-slate-800/60">
                      {tab === "semua" && (
                        <td className="py-3 pl-5">
                          {r.contract && <input type="checkbox" className="rounded border-slate-300" aria-label={`Pilih ${r.name}`} checked={picked.has(r.contract.id)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(r.contract!.id); else n.delete(r.contract!.id); return n; })} />}
                        </td>
                      )}
                      <td className="min-w-[13rem] py-3 pl-5 pr-3">
                        <Link href={`/employees/${r.id}`} className="font-semibold text-ink hover:text-accent hover:underline dark:text-slate-100">
                          {r.name}
                        </Link>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12.5px] text-slate-500">
                          <Pill tone={TYPE_TONE[r.employeeType] || "muted"}>{r.employeeType}</Pill>
                          {r.projectName || r.workUnit || ""}
                        </p>
                      </td>
                      <td className="min-w-[12rem] px-3 py-3 text-[13px]">
                        {r.contract ? (
                          <>
                            <p className="font-medium text-ink dark:text-slate-100">{r.contract.number}</p>
                            <p className="text-[12.5px] text-slate-500">berakhir {fmtDate(r.contract.end)}</p>
                          </>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="px-3 py-3">{r.contract ? <LevelPill level={r.contract.level} days={r.contract.days} date={fmtDate(r.contract.end)} /> : <Pill tone="warn">Belum ada kontrak</Pill>}</td>
                      <td className="min-w-[10rem] px-3 py-3 text-[12.5px]">
                        {!r.isActive && <p className="text-slate-500">Pegawai nonaktif</p>}
                        {r.pendingTermination && <p className="text-signal-soon">{r.pendingTermination.type} efektif {fmtDate(r.pendingTermination.date)}</p>}
                        {r.assessment && r.assessment.level !== "Aktif" && <p className="text-signal-soon">Asesmen psikologi: {r.assessment.level === "Belum Ada" ? "belum ada" : r.assessment.level === "Expired" ? "sudah habis masa berlakunya" : `habis dalam ${r.assessment.level.slice(2)} hari`}</p>}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right">
                        <Link href={`/employees/${r.id}`}>
                          <Button size="sm" variant="outline">
                            {canManage && (!r.contract || r.contract.level !== "Aktif") ? "Perpanjang" : "Lihat"}
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "pemutusan" && (
        <Card>
          {data.terminations.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-slate-500">Belum ada data resign atau PHK. Catat dari halaman Detail Pegawai.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="th-row">
                    <th className="py-2.5 pl-5 pr-3 font-semibold">Pegawai</th>
                    <th className="px-3 py-2.5 font-semibold">Jenis</th>
                    <th className="px-3 py-2.5 font-semibold">Tanggal efektif</th>
                    <th className="py-2.5 pl-3 pr-5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.terminations.map((t) => (
                    <tr key={t.id} className="border-b border-line/70 last:border-0 dark:border-slate-800/60">
                      <td className="py-3 pl-5 pr-3">
                        <Link href={`/employees/${t.employeeId}`} className="font-semibold text-ink hover:text-accent hover:underline dark:text-slate-100">
                          {t.name}
                        </Link>
                        <p className="text-[12.5px] text-slate-500">{t.employeeType}</p>
                      </td>
                      <td className="px-3 py-3 text-[13px]">
                        {t.type}
                        {t.reason ? <span className="text-slate-500">, {t.reason}</span> : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-[13px]">{fmtDate(t.effectiveDate)}</td>
                      <td className="py-3 pl-3 pr-5">
                        <Pill tone={t.status === "SELESAI" ? "muted" : "warn"}>{t.status === "SELESAI" ? "Diterapkan" : "Dijadwalkan"}</Pill>
                        {!t.letterComplete && <p className="mt-1 text-[12px] text-signal-soon">Surat belum lengkap</p>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "kompensasi" && showCompensation && <CompensationPanel candidates={data.candidates} rows={data.compensations} canManage={canManage} canPay={canManage || showCompensation} />}

      {tab === "riwayat" && (
        <Card>
          {data.logs.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-slate-500">Belum ada pengingat yang dikirim.</p>
          ) : (
            <ul className="divide-y divide-line dark:divide-slate-800">
              {data.logs.map((l) => (
                <li key={l.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3 text-[13px]">
                  <div className="min-w-0">
                    <p className="text-ink dark:text-slate-100">
                      <b>{l.level === "Expired" ? "Berakhir" : l.level}</b> {l.subject}
                    </p>
                    <p className="text-[12px] text-slate-500">
                      {new Date(l.sentAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" })}, ke {l.recipient}
                      {l.error ? `, ${l.error}` : ""}
                    </p>
                  </div>
                  <Pill tone={l.status === "SENT" ? "good" : l.status === "FAILED" ? "bad" : "muted"}>{l.status === "SENT" ? "Terkirim" : l.status === "FAILED" ? "Gagal" : "Dilewati"}</Pill>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
