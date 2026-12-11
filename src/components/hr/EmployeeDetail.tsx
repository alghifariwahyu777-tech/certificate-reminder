"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Award, Briefcase, Eye, EyeOff, FileSignature, Pencil, Plus, Trash2, UserMinus, UserRound, Brain } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { TabNav } from "@/components/ui/TabNav";
import { Modal } from "@/components/ui/Modal";
import { Notice } from "@/components/ui/Notice";
import { useToast } from "@/components/ui/Toast";
import { DeleteButton, FileLink, fmtDate } from "@/components/project/monitoring/shared";
import { EmployeeForm, type EmployeeFormValue, type Options } from "@/components/hr/EmployeeForm";
import { AssessmentForm, ContractForm, TerminationForm, type ContractItem, type TerminationItem } from "@/components/hr/ContractForms";
import { Field, LevelPill, Pill, TYPE_TONE, idr } from "@/components/hr/ui";
import { CONTRACT_TYPE_LABEL, ageOf, expiryLevel, hasContract, needsAssessment, serviceLength } from "@/lib/hr-shared";
import { BREVET_LABEL, BREVET_TONE, brevetStatus } from "@/lib/brevet-shared";

type Tab = "profil" | "kontrak" | "sertifikasi" | "penugasan" | "asesmen";

export type EmployeeDetailData = {
  form: EmployeeFormValue;
  departmentName: string | null;
  projectName: string | null;
  contracts: ContractItem[];
  terminations: TerminationItem[];
  assessments: { id: string; assessmentDate: string; expiryDate: string; result: string | null; institution: string | null; fileUrl: string | null }[];
  coachings: { id: string; year: number; quarter: number; date: string; coach: string | null; topic: string | null }[];
  mcus: { id: string; year: number; date: string | null; packageName: string | null; result: string | null }[];
  compensations: { contractId: string; rounded: number | null; status: string; bastNumber: string | null }[];
  certifications: { id: string; name: string; category: string; number: string | null; expiryDate: string | null; isLifetime: boolean; passStatus: string; renewalStatus: string | null }[];
  assignments: { projectId: string; projectName: string; projectNumber: string; role: string; start: string | null; end: string | null; ongoing: boolean }[];
  warnDays: number;
  /** NIK/NPWP/rekening tersamar; nilai utuh dibuka lewat API dan dicatat di Log Audit */
  privateMask: { nik: string | null; npwp: string | null; bankAccount: string | null };
  canReveal: boolean;
  canSeeWage: boolean;
};

const API = (url: string, method: string) => fetch(url, { method }).then(async (r) => (r.ok ? null : ((await r.json().catch(() => ({}))).message as string) || "Gagal."));

export function EmployeeDetail({ data, options, canManage }: { data: EmployeeDetailData; options: Options; canManage: boolean }) {
  const router = useRouter();
  const { showToast } = useToast();
  const f = data.form;
  const [tab, setTab] = useState<Tab>(hasContract(f.employeeType) ? "kontrak" : "profil");
  const [editing, setEditing] = useState(false);
  const [revealed, setRevealed] = useState<{ nik: string | null; npwp: string | null; bankAccount: string | null } | null>(null);
  const [revealing, setRevealing] = useState(false);
  const pm = data.privateMask;
  async function toggleReveal() {
    if (revealed) return setRevealed(null);
    setRevealing(true);
    const r = await fetch(`/api/employees/${f.id}/private`, { cache: "no-store" });
    setRevealing(false);
    const b = await r.json().catch(() => ({}));
    if (!r.ok) return showToast(b.message || "Gagal membuka data pribadi.", "error");
    setRevealed(b);
  }
  const priv = (k: "nik" | "npwp" | "bankAccount") => (revealed ? revealed[k] : pm[k] === "terbatas" ? "Hanya untuk Human Capital" : pm[k]);
  const [contractForm, setContractForm] = useState<{ item: ContractItem | null } | null>(null);
  const [termForm, setTermForm] = useState<{ item: TerminationItem | null } | null>(null);
  const [assessForm, setAssessForm] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [delError, setDelError] = useState<string | null>(null);

  const periods = data.contracts.filter((c) => c.contractType !== "AMANDEMEN").sort((a, b) => b.endDate.localeCompare(a.endDate));
  const current = periods[0] ?? null;
  const lv = current ? expiryLevel(current.endDate, data.warnDays) : null;
  const assessment = data.assessments[0] ?? null;
  const aLv = needsAssessment(f.employeeType) ? expiryLevel(assessment?.expiryDate ?? null, data.warnDays) : null;
  const pending = data.terminations.find((t) => t.status === "DIJADWALKAN");
  const age = ageOf(f.birthDate || null);
  const runningCerts = data.certifications.filter((c) => ["EXPIRED", "H30"].includes(brevetStatus(c).status)).length;

  const tabs = [
    { key: "profil" as const, label: "Profil", icon: UserRound },
    ...(hasContract(f.employeeType) || data.contracts.length ? [{ key: "kontrak" as const, label: "Kontrak", icon: FileSignature, badge: lv && (lv.level === "Expired" || lv.level === "H-30") ? 1 : undefined }] : []),
    { key: "sertifikasi" as const, label: `Sertifikasi ${data.certifications.length}`, icon: Award, badge: runningCerts || undefined },
    { key: "penugasan" as const, label: `Penugasan ${data.assignments.filter((a) => a.ongoing).length}`, icon: Briefcase },
    { key: "asesmen" as const, label: "Pengembangan", icon: Brain, badge: aLv && aLv.level !== "Aktif" ? 1 : undefined },
  ];

  async function deleteEmployee() {
    setDelError(null);
    const err = await API(`/api/employees/${f.id}`, "DELETE");
    if (err) return setDelError(err);
    showToast("Pegawai berhasil dihapus.");
    router.push("/employees");
  }

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold text-ink dark:text-slate-100">{f.name}</h2>
              <Pill tone={TYPE_TONE[f.employeeType] || "muted"}>{f.employeeType}</Pill>
              {!f.isActive && <Pill tone="muted">Nonaktif</Pill>}
              {f.structuralRole && <Pill tone="accent">{f.structuralRole}</Pill>}
            </div>
            <p className="mt-1 text-[13px] text-slate-500">
              {[f.employeeId && `NPP ${f.employeeId}`, f.position && `${f.position}${f.jobLevel ? ` ${f.jobLevel}` : ""}`, data.departmentName, f.email].filter(Boolean).join(", ")}
            </p>
          </div>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              {hasContract(f.employeeType) && f.isActive && (
                <Button size="sm" onClick={() => setContractForm({ item: null })}>
                  <Plus className="h-4 w-4" />
                  {current ? "Perpanjang / amandemen" : "Tambah kontrak"}
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                <Pencil className="h-4 w-4" />
                Ubah data
              </Button>
              {f.isActive && !pending && (
                <Button size="sm" variant="outline" onClick={() => setTermForm({ item: null })}>
                  <UserMinus className="h-4 w-4" />
                  Resign / PHK
                </Button>
              )}
            </div>
          )}
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4 dark:border-slate-800">
          <Field label="Penempatan">{data.projectName || [f.field, f.workUnit].filter(Boolean).join(", ")}</Field>
          <Field label="Masa kerja">{f.joinDate ? `${serviceLength(f.joinDate, f.isActive ? null : undefined)} (sejak ${fmtDate(f.joinDate)})` : null}</Field>
          <Field label="Kontrak berjalan">
            {hasContract(f.employeeType) ? current && lv ? <LevelPill level={lv.level} days={lv.days} date={fmtDate(current.endDate)} /> : <Pill tone="warn">Belum ada kontrak</Pill> : "Tidak memakai PKWT"}
          </Field>
          <Field label={aLv ? "Asesmen psikologi" : "Sertifikasi"}>
            {aLv ? <LevelPill level={aLv.level} days={aLv.days} date={assessment ? fmtDate(assessment.expiryDate) : null} /> : `${data.certifications.length} data`}
          </Field>
        </dl>
        {pending && (
          <Notice tone="warning" className="mt-4">
            {pending.type} dijadwalkan efektif {fmtDate(pending.effectiveDate)}. Pegawai otomatis nonaktif pada tanggal itu, atau segera setelah surat bertanda tangan diunggah.
          </Notice>
        )}
      </Card>

      <TabNav tabs={tabs} value={tab} onChange={setTab} label="Bagian data pegawai" />

      {tab === "profil" && (
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[14px] font-semibold text-ink dark:text-slate-100">Data pribadi dan pekerjaan</h3>
            {data.canReveal && (pm.nik || pm.npwp || pm.bankAccount) && (
              <button type="button" disabled={revealing} onClick={toggleReveal} title="Setiap pembukaan dicatat di Log Audit" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-accent hover:underline disabled:opacity-60">
                {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {revealed ? "Sembunyikan NIK dan rekening" : "Tampilkan NIK dan rekening"}
              </button>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
            <Field label="NIK">{priv("nik")}</Field>
            <Field label="Tempat, tanggal lahir">{f.birthDate || f.birthPlace ? `${f.birthPlace || "-"}, ${fmtDate(f.birthDate || null)}${age !== null ? ` (${age} tahun)` : ""}` : null}</Field>
            <Field label="Jenis kelamin">{f.gender}</Field>
            <Field label="Agama">{f.religion}</Field>
            <Field label="Status perkawinan">{f.maritalStatus ? `${f.maritalStatus}${f.childrenCount ? `, ${f.childrenCount} anak` : ""}` : null}</Field>
            <Field label="Pendidikan">{[f.education, f.major].filter(Boolean).join(", ")}</Field>
            <Field label="NPWP">{priv("npwp")}</Field>
            <Field label="No. HP">{f.phone}</Field>
            <Field label="Alamat KTP">{f.address}</Field>
            <Field label="Rekening">{pm.bankAccount ? `${f.bankName || ""} ${priv("bankAccount")}`.trim() : null}</Field>
            <Field label="Bidang">{f.field}</Field>
            <Field label="Portofolio">{f.portfolio}</Field>
            <Field label="Unit kerja">{f.workUnit}</Field>
            <Field label="Lokasi penempatan">{f.workLocation}</Field>
            {f.employeeType === "LS" && <Field label="Perusahaan penyedia">{f.lsCompany}</Field>}
            <Field label="Catatan">{f.notes}</Field>
          </dl>
          {data.terminations.length > 0 && (
            <div className="mt-6 border-t border-line pt-4 dark:border-slate-800">
              <h3 className="mb-2 text-[14px] font-semibold text-ink dark:text-slate-100">Riwayat pemutusan</h3>
              <ul className="space-y-2">
                {data.terminations.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <span>
                      <b className="text-ink dark:text-slate-100">{t.type}</b>, efektif {fmtDate(t.effectiveDate)}
                      {t.reason ? `, ${t.reason}` : ""} <Pill tone={t.status === "SELESAI" ? "muted" : "warn"}>{t.status === "SELESAI" ? "Diterapkan" : "Dijadwalkan"}</Pill>{" "}
                      {!t.letterComplete && <span className="text-signal-soon">surat belum lengkap</span>}
                    </span>
                    <span className="flex items-center gap-1">
                      <FileLink url={t.fileUrl} label="Surat" />
                      {canManage && (
                        <>
                          <button type="button" aria-label="Ubah pemutusan" onClick={() => setTermForm({ item: t })} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-accent dark:hover:bg-slate-800">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <DeleteButton what="data pemutusan (pegawai diaktifkan kembali)" onConfirm={async () => { const e = await API(`/api/employee-terminations/${t.id}`, "DELETE"); if (!e) router.refresh(); return e; }} />
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {canManage && (
            <div className="mt-6 border-t border-line pt-4 text-right dark:border-slate-800">
              <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1 text-[12.5px] text-slate-500 hover:text-signal-expired">
                <Trash2 className="h-3.5 w-3.5" />
                Hapus pegawai
              </button>
            </div>
          )}
        </Card>
      )}

      {tab === "kontrak" && (
        <Card>
          {data.contracts.length === 0 ? (
            <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
              <p className="max-w-md text-sm text-slate-500">Belum ada kontrak PKWT. Tambahkan kontrak agar sistem mengingatkan 60 dan 30 hari sebelum kontrak berakhir.</p>
              {canManage && (
                <Button size="sm" onClick={() => setContractForm({ item: null })}>
                  <Plus className="h-4 w-4" />
                  Tambah kontrak
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="m-cards w-full text-sm">
                <thead>
                  <tr className="th-row">
                    <th className="py-2.5 pl-5 pr-3 font-semibold">Kontrak</th>
                    <th className="px-3 py-2.5 font-semibold">Periode</th>
                    <th className="px-3 py-2.5 font-semibold">Upah dan tunjangan</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="py-2.5 pl-3 pr-5" />
                  </tr>
                </thead>
                <tbody>
                  {periods.flatMap((p) => [p, ...data.contracts.filter((a) => a.parentId === p.id).sort((a, b) => (a.amendmentNo ?? 0) - (b.amendmentNo ?? 0))]).map((c) => {
                    const isAmend = c.contractType === "AMANDEMEN";
                    const l = !isAmend ? expiryLevel(c.endDate, data.warnDays) : null;
                    const isCurrent = c.id === current?.id;
                    return (
                      <tr key={c.id} className="border-b border-line/70 align-top last:border-0 dark:border-slate-800/60">
                        <td className={`min-w-[14rem] py-3 pr-3 ${isAmend ? "pl-10" : "pl-5"}`}>
                          <p className="font-semibold text-ink dark:text-slate-100">{c.contractNumber}</p>
                          <p className="text-[12.5px] text-slate-500">
                            {CONTRACT_TYPE_LABEL[c.contractType]}
                            {isAmend && c.amendmentNo ? ` ke-${c.amendmentNo}` : ""}, dibuat {fmtDate(c.issueDate)}
                            {c.projectName ? `, ${c.projectName}` : ""}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-[13px]">
                          {fmtDate(c.startDate)} s.d. {fmtDate(c.endDate)}
                        </td>
                        <td className="min-w-[11rem] px-3 py-3 text-[13px]">
                          {!data.canSeeWage ? <p className="text-[12.5px] text-slate-400">Upah hanya untuk HC dan Keuangan</p> : <p>{idr(c.basicWage)}</p>}
                          {(c.attendanceAllowance || c.otherAllowances.length > 0) && (
                            <p className="text-[12px] text-slate-500">
                              {[c.attendanceAllowance ? `Kehadiran ${idr(c.attendanceAllowance)}` : "", ...c.otherAllowances.map((o) => `${o.name} ${idr(o.amount)}`)].filter(Boolean).join(", ")}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {l ? isCurrent ? <LevelPill level={l.level} days={l.days} date={fmtDate(c.endDate)} /> : <Pill tone="muted">Periode lalu</Pill> : <Pill tone="accent">Amandemen</Pill>}
                          {(() => {
                            const k = data.compensations.find((x) => x.contractId === c.id);
                            return k ? <p className="mt-1 text-[12px] text-slate-500">Kompensasi {k.rounded === null ? "" : `${idr(k.rounded)}, `}{k.status === "DIBAYAR" ? "dibayar" : "BAST " + (k.bastNumber || "")}</p> : null;
                          })()}
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <FileLink url={c.fileUrl} label="Scan" />
                            {canManage && (
                              <>
                                <button type="button" aria-label="Ubah kontrak" onClick={() => setContractForm({ item: c })} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-accent dark:hover:bg-slate-800">
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <DeleteButton what={`kontrak ${c.contractNumber}`} onConfirm={async () => { const e = await API(`/api/employee-contracts/${c.id}`, "DELETE"); if (!e) router.refresh(); return e; }} />
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "sertifikasi" && (
        <Card>
          <div className="flex items-center justify-between border-b border-line px-5 py-3 dark:border-slate-800">
            <p className="text-[13px] text-slate-500">Brevet, sertifikat kompetensi, dan pelatihan pegawai ini.</p>
            {canManage && (
              <Link href={`/personnel-certifications/new?employeeId=${f.id}`}>
                <Button size="sm">
                  <Plus className="h-4 w-4" />
                  Tambah sertifikasi
                </Button>
              </Link>
            )}
          </div>
          {data.certifications.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">Belum ada sertifikasi.</p>
          ) : (
            <ul className="divide-y divide-line dark:divide-slate-800">
              {data.certifications.map((c) => {
                const s = brevetStatus(c);
                return (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <Link href={`/personnel-certifications/${c.id}`} className="font-medium text-ink hover:text-accent hover:underline dark:text-slate-100">
                        {c.name}
                      </Link>
                      <p className="text-[12.5px] text-slate-500">
                        {[c.category, c.number].filter(Boolean).join(", ")}
                        {c.isLifetime ? ", berlaku selamanya" : c.expiryDate ? `, berlaku s.d. ${fmtDate(c.expiryDate)}` : ""}
                      </p>
                    </div>
                    <Pill tone={BREVET_TONE[s.status]}>{BREVET_LABEL[s.status]}</Pill>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {tab === "penugasan" && (
        <Card>
          {data.assignments.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">
              Belum pernah ditugaskan ke project. Penugasan diatur di <Link href="/projects/personnel" className="text-accent hover:underline">Penugasan Personil</Link>.
            </p>
          ) : (
            <ul className="divide-y divide-line dark:divide-slate-800">
              {data.assignments.map((a, i) => {
                const beyond = current && a.end && a.ongoing && a.end > current.endDate;
                return (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <Link href={`/projects/${a.projectId}#tim/personil`} className="font-medium text-ink hover:text-accent hover:underline dark:text-slate-100">
                        {a.projectName}
                      </Link>
                      <p className="text-[12.5px] text-slate-500">
                        {a.projectNumber}, sebagai {a.role}, {fmtDate(a.start)} s.d. {fmtDate(a.end)}
                      </p>
                      {beyond && <p className="mt-0.5 text-[12.5px] text-signal-soon">Kontrak berakhir {fmtDate(current!.endDate)}, sebelum penugasan selesai.</p>}
                    </div>
                    <Pill tone={a.ongoing ? "good" : "muted"}>{a.ongoing ? "Berjalan" : "Selesai"}</Pill>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {tab === "asesmen" && (
        <div className="space-y-4">
        {(needsAssessment(f.employeeType) || data.assessments.length > 0) && (
        <Card>
          <div className="flex items-center justify-between border-b border-line px-5 py-3 dark:border-slate-800">
            <p className="text-[13px] text-slate-500">Asesmen psikologi berlaku 2 tahun dan wajib bagi PTT Reguler sebelum perpanjangan kontrak.</p>
            {canManage && (
              <Button size="sm" onClick={() => setAssessForm(true)}>
                <Plus className="h-4 w-4" />
                Catat asesmen
              </Button>
            )}
          </div>
          {data.assessments.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">Belum ada asesmen psikologi.</p>
          ) : (
            <ul className="divide-y divide-line dark:divide-slate-800">
              {data.assessments.map((a, i) => {
                const l = expiryLevel(a.expiryDate, data.warnDays);
                return (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <p className="font-medium text-ink dark:text-slate-100">Asesmen {fmtDate(a.assessmentDate)}</p>
                      <p className="text-[12.5px] text-slate-500">{[a.result, a.institution, `berlaku s.d. ${fmtDate(a.expiryDate)}`].filter(Boolean).join(", ")}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {i === 0 ? <LevelPill level={l.level} days={l.days} /> : <Pill tone="muted">Riwayat</Pill>}
                      <FileLink url={a.fileUrl} label="Laporan" />
                      {canManage && <DeleteButton what="asesmen" onConfirm={async () => { const e = await API(`/api/employee-assessments/${a.id}`, "DELETE"); if (!e) router.refresh(); return e; }} />}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <div className="flex items-center justify-between border-b border-line px-5 py-3 dark:border-slate-800">
              <p className="text-[13.5px] font-semibold text-ink dark:text-slate-100">Coaching</p>
              <Link href="/employees/development?tab=coaching" className="text-[12.5px] text-accent hover:underline">Buka coaching</Link>
            </div>
            {data.coachings.length === 0 ? (
              <p className="px-5 py-6 text-center text-[13px] text-slate-500">{f.employeeType === "PT" || f.employeeType === "PTT Reguler" ? "Belum ada coaching. Wajib satu kali per triwulan." : "Tidak wajib untuk jenis pegawai ini."}</p>
            ) : (
              <ul className="divide-y divide-line dark:divide-slate-800">
                {data.coachings.map((c) => (
                  <li key={c.id} className="px-5 py-2 text-[13px]">
                    <b className="text-ink dark:text-slate-100">TW {c.quarter} {c.year}</b>
                    <span className="text-slate-500">, {fmtDate(c.date)}{c.coach ? `, ${c.coach}` : ""}{c.topic ? `, ${c.topic}` : ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <div className="flex items-center justify-between border-b border-line px-5 py-3 dark:border-slate-800">
              <p className="text-[13.5px] font-semibold text-ink dark:text-slate-100">MCU</p>
              <Link href="/employees/development?tab=mcu" className="text-[12.5px] text-accent hover:underline">Buka MCU</Link>
            </div>
            {data.mcus.length === 0 ? (
              <p className="px-5 py-6 text-center text-[13px] text-slate-500">Belum ada data MCU.</p>
            ) : (
              <ul className="divide-y divide-line dark:divide-slate-800">
                {data.mcus.map((m) => (
                  <li key={m.id} className="px-5 py-2 text-[13px]">
                    <b className="text-ink dark:text-slate-100">{m.year}</b>
                    <span className="text-slate-500">{[m.packageName, m.date && fmtDate(m.date), m.result].filter(Boolean).map((x) => `, ${x}`).join("")}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        </div>
      )}

      {editing && (
        <EmployeeForm
          initial={f}
          privateMask={pm}
          options={options}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            showToast("Data pegawai diperbarui.");
            router.refresh();
          }}
        />
      )}
      {contractForm && (
        <ContractForm
          employeeId={f.id!}
          contracts={data.contracts}
          initial={contractForm.item}
          projects={options.projects}
          defaultProjectId={f.projectId || null}
          defaultPosition={f.position || null}
          onClose={() => setContractForm(null)}
        />
      )}
      {termForm && <TerminationForm employeeId={f.id!} initial={termForm.item} onClose={() => setTermForm(null)} />}
      {assessForm && <AssessmentForm employeeId={f.id!} onClose={() => setAssessForm(false)} />}
      <Modal isOpen={confirmDelete} onClose={() => setConfirmDelete(false)} title="Hapus pegawai">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Hapus <b>{f.name}</b> beserta kontrak dan asesmennya? Untuk pegawai yang keluar, sebaiknya catat Resign / PHK agar riwayatnya tetap tersimpan.
        </p>
        {delError && (
          <Notice tone="danger" className="mt-3">
            {delError}
          </Notice>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmDelete(false)}>
            Batal
          </Button>
          <Button variant="danger" onClick={deleteEmployee}>
            Hapus
          </Button>
        </div>
      </Modal>
    </div>
  );
}
