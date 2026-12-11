"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck2, CheckCircle2, ClipboardList, GraduationCap, HeartPulse, PiggyBank, Plus, Stethoscope, Users } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { TabNav } from "@/components/ui/TabNav";
import { Modal } from "@/components/ui/Modal";
import { Input, Label, Select, Textarea } from "@/components/ui/Input";
import { StatCard, StatGrid } from "@/components/ui/Stat";
import { DeleteButton, EMPTY_FILE, FileLink, FileUploadField, FormError, ProgressBar, SubTabs, fmtDate, todayInput, useMonitoringApi, type FileValue } from "@/components/project/monitoring/shared";
import { Pill, idr } from "@/components/hr/ui";
import { coachingRequired } from "@/lib/hr-shared";
import { cn } from "@/lib/utils";

type Emp = { id: string; name: string; employeeType: string; position: string | null; field: string | null; structuralRole: string | null; joinDate?: string | null };
type Participant = { id: string; employeeId: string; name: string; employeeType: string; result: string; certificateNumber: string | null; certFileUrl: string | null; agreementNumber: string | null; agreementFileUrl: string | null; certificationId: string | null };
type Req = {
  id: string; requestType: string; trainingName: string; trainingType: string | null; businessIssue: string | null; neededBy: string | null; quota: number | null; estimatedCost: number | null; proposedVendor: string | null;
  projectId: string | null; projectName: string | null; portfolio: string | null; requiresAgreement: boolean; status: string; startDate: string | null; endDate: string | null; vendor: string | null; location: string | null;
  method: string | null; cost: number | null; invoiceNumber: string | null; validityMonths: number | null; categoryId: string | null; hcNote: string | null; requestedBy: string; createdAt: string; participants: Participant[];
};
type Coaching = { id: string; employeeId: string; quarter: number; date: string; coach: string | null; topic: string | null; fileUrl: string | null };
type Mcu = { id: string; employeeId: string; name: string; employeeType: string; year: number; date: string | null; packageName: string | null; result: string | null; paymentStatus: string | null; budgetSource: string | null; invoiceAmount: number | null; letterNumber: string | null; fileUrl: string | null };
type Budget = { year: number; amount: number; targetBrevet: number | null; targetTraining: number | null; notes: string | null };
type Real = { id: string; name: string; type: string | null; cost: number; date: string; employee: string; employeeType: string };
type Tab = "pelatihan" | "coaching" | "mcu" | "anggaran";
type Opt = { id: string; name: string };

const REQ_LABEL: Record<string, string> = { DIAJUKAN: "Menunggu dijadwalkan HC", TERJADWAL: "Terjadwal", SELESAI: "Selesai", DIBATALKAN: "Dibatalkan" };
const REQ_TONE: Record<string, "warn" | "accent" | "good" | "muted"> = { DIAJUKAN: "warn", TERJADWAL: "accent", SELESAI: "good", DIBATALKAN: "muted" };
/** Coaching wajib bagi pegawai organik: PT dan PTT Reguler (sumber: HC Hub, wajibCoaching_). */
const mustCoach = (e: Emp) => e.employeeType === "PT" || e.employeeType === "PTT Reguler";

/** Pengembangan pegawai: pengajuan pelatihan (LNA, SIMOB), coaching triwulan, MCU, dan anggaran pelatihan (HC Hub). */
export function Development(props: {
  initialTab: Tab; year: number; canManage: boolean; canRequest: boolean; employees: Emp[]; categories: Opt[]; projects: (Opt & { number: string })[];
  requests: Req[]; coachings: Coaching[]; mcus: Mcu[]; budgets: Budget[]; realization: Real[]; today: string;
}) {
  const [tab, setTab] = useState<Tab>(props.initialTab);
  const waiting = props.requests.filter((r) => r.status === "DIAJUKAN").length;
  const q = Math.floor(Number(props.today.slice(5, 7)) / 3.0001) + 1;
  const mandatory = props.employees.filter(mustCoach);
  const doneQ = new Set(props.coachings.filter((c) => c.quarter === q).map((c) => c.employeeId));
  return (
    <div className="space-y-5">
      <TabNav
        label="Bagian pengembangan"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "pelatihan", label: "Pengajuan pelatihan", icon: GraduationCap, badge: waiting || undefined },
          { key: "coaching", label: "Coaching triwulan", icon: Users, badge: props.year === Number(props.today.slice(0, 4)) ? mandatory.filter((e) => !doneQ.has(e.id)).length || undefined : undefined },
          { key: "mcu", label: "MCU", icon: Stethoscope },
          { key: "anggaran", label: "Anggaran pelatihan", icon: PiggyBank },
        ]}
      />
      {tab === "pelatihan" && <Trainings {...props} />}
      {tab === "coaching" && <CoachingMatrix {...props} />}
      {tab === "mcu" && <McuList {...props} />}
      {tab === "anggaran" && <BudgetView {...props} />}
    </div>
  );
}

// ------------------------------------------------------------------ pelatihan (LNA)
function CancelRequestForm({ req, onClose }: { req: Req; onClose: () => void }) {
  const { send, busy } = useMonitoringApi();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function submit() {
    if (reason.trim().length < 3) return setError("Tulis alasan pembatalan.");
    const err = await send("PATCH", `/api/training-requests/${req.id}`, { action: "CANCEL", reason: reason.trim() }, "Pengajuan dibatalkan.");
    if (err) setError(err);
    else onClose();
  }
  return (
    <Modal isOpen onClose={onClose} title="Batalkan pengajuan pelatihan">
      <div className="space-y-4">
        <p className="text-[13px] text-slate-600 dark:text-slate-300">
          Pengajuan <strong className="text-ink dark:text-slate-100">{req.trainingName}</strong> akan dibatalkan dan tidak bisa dijadwalkan lagi.
        </p>
        <div>
          <Label htmlFor="lna-cancel">Alasan pembatalan</Label>
          <Textarea id="lna-cancel" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: kebutuhan project sudah terpenuhi" />
        </div>
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Kembali
          </Button>
          <Button variant="danger" isLoading={busy} onClick={submit}>
            Batalkan pengajuan
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function Trainings({ requests, employees, categories, projects, canManage, canRequest }: Parameters<typeof Development>[0]) {
  const [view, setView] = useState<"aktif" | "selesai">("aktif");
  const [add, setAdd] = useState(false);
  const [schedule, setSchedule] = useState<Req | null>(null);
  const [results, setResults] = useState<Req | null>(null);
  const [cancel, setCancel] = useState<Req | null>(null);
  const { send, busy } = useMonitoringApi();
  const list = requests.filter((r) => (view === "aktif" ? r.status === "DIAJUKAN" || r.status === "TERJADWAL" : r.status === "SELESAI" || r.status === "DIBATALKAN"));
  return (
    <>
      <StatGrid cols={3}>
        <StatCard icon={ClipboardList} label="Menunggu dijadwalkan" tone={requests.some((r) => r.status === "DIAJUKAN") ? "warn" : "good"} value={`${requests.filter((r) => r.status === "DIAJUKAN").length} pengajuan`} sub="HC melengkapi jadwal, penyelenggara, dan biaya" />
        <StatCard icon={CalendarCheck2} label="Terjadwal" value={`${requests.filter((r) => r.status === "TERJADWAL").length} pelatihan`} sub={`${requests.filter((r) => r.status === "TERJADWAL").reduce((s, r) => s + r.participants.length, 0)} peserta`} />
        <StatCard icon={CheckCircle2} label="Selesai" tone="good" value={`${requests.filter((r) => r.status === "SELESAI").length} pelatihan`} sub="Hasilnya sudah masuk Sertifikasi Personil" />
      </StatGrid>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 dark:border-slate-800">
          <SubTabs items={[{ key: "aktif" as const, label: "Berjalan" }, { key: "selesai" as const, label: "Selesai / dibatalkan" }]} value={view} onChange={setView} />
          {canRequest && (
            <Button size="sm" onClick={() => setAdd(true)}>
              <Plus className="h-4 w-4" />
              Ajukan pelatihan
            </Button>
          )}
        </div>
        <p className="border-b border-line px-5 py-2.5 text-[12.5px] text-slate-500 dark:border-slate-800">Alur: diajukan, dijadwalkan HC, hasil per peserta diisi, lalu dikonversi menjadi data Sertifikasi Personil. Peserta lulus yang memerlukan perjanjian pelatihan wajib punya scan perjanjian bertanda tangan.</p>
        {list.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">{view === "aktif" ? "Tidak ada pengajuan pelatihan yang berjalan." : "Belum ada pelatihan yang selesai."}</p>
        ) : (
          <ul className="divide-y divide-line dark:divide-slate-800">
            {list.map((r) => {
              const done = r.participants.filter((p) => p.result !== "BELUM").length;
              return (
                <li key={r.id} className="px-5 py-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink dark:text-slate-100">
                        {r.trainingName}
                        {r.requestType === "PERPANJANGAN" && <span className="ml-2 text-[12px] font-normal text-slate-500">perpanjangan</span>}
                      </p>
                      <p className="text-[12.5px] text-slate-500">
                        {[r.trainingType, r.projectName, `diajukan ${r.requestedBy} pada ${fmtDate(r.createdAt)}`, r.neededBy && `dibutuhkan ${fmtDate(r.neededBy)}`].filter(Boolean).join(", ")}
                      </p>
                      {r.status !== "DIAJUKAN" && r.startDate && (
                        <p className="text-[12.5px] text-slate-600 dark:text-slate-300">
                          {fmtDate(r.startDate)} s.d. {fmtDate(r.endDate)}, {r.vendor}
                          {r.location ? `, ${r.location}` : ""}
                          {r.cost ? `, ${idr(r.cost)}` : ""}
                        </p>
                      )}
                      {r.businessIssue && <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-300">{r.businessIssue}</p>}
                      <p className="mt-1.5 flex flex-wrap gap-1.5">
                        {r.participants.map((p) => (
                          <Pill key={p.id} tone={p.result === "LULUS" ? "good" : p.result === "TIDAK_LULUS" ? "bad" : "muted"}>
                            {p.name}
                            {r.requiresAgreement && p.result === "LULUS" && !p.agreementFileUrl ? ", perjanjian belum" : ""}
                          </Pill>
                        ))}
                      </p>
                    </div>
                    <div className="flex w-full flex-col items-start gap-2 sm:w-auto sm:shrink-0 sm:items-end">
                      <Pill tone={REQ_TONE[r.status]}>{REQ_LABEL[r.status]}</Pill>
                      {canManage && r.status === "DIAJUKAN" && (
                        <Button size="sm" onClick={() => setSchedule(r)}>
                          Jadwalkan
                        </Button>
                      )}
                      {canManage && r.status === "TERJADWAL" && (
                        <div className="flex flex-wrap gap-1.5 sm:justify-end">
                          <Button size="sm" variant="outline" onClick={() => setSchedule(r)}>
                            Ubah jadwal
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setResults(r)}>
                            Isi hasil ({done}/{r.participants.length})
                          </Button>
                          <Button size="sm" isLoading={busy} disabled={done < r.participants.length} onClick={() => send("PATCH", `/api/training-requests/${r.id}`, { action: "CONVERT" }, "Hasil pelatihan masuk ke Sertifikasi Personil.")} title="Buat data sertifikasi untuk setiap peserta">
                            Konversi ke sertifikasi
                          </Button>
                        </div>
                      )}
                      {canManage && (r.status === "DIAJUKAN" || r.status === "TERJADWAL") && (
                        <button type="button" className="text-[12px] text-slate-500 hover:text-signal-expired" onClick={() => setCancel(r)}>
                          Batalkan
                        </button>
                      )}
                      {r.status === "SELESAI" && <Link href="/personnel-certifications" className="text-[12px] text-accent hover:underline">Lihat sertifikasi</Link>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {add && <RequestForm employees={employees} projects={projects} onClose={() => setAdd(false)} />}
      {schedule && <ScheduleForm req={schedule} employees={employees} categories={categories} onClose={() => setSchedule(null)} />}
      {results && <ResultsForm req={results} onClose={() => setResults(null)} />}
      {cancel && <CancelRequestForm req={cancel} onClose={() => setCancel(null)} />}
    </>
  );
}

function PeoplePicker({ employees, value, onChange }: { employees: Emp[]; value: string[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState("");
  const shown = employees.filter((e) => !q || `${e.name} ${e.position || ""} ${e.employeeType}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="rounded-lg border border-line dark:border-slate-700">
      <div className="border-b border-line p-2 dark:border-slate-700">
        <Input aria-label="Cari pegawai" placeholder={`Cari pegawai (${value.length} dipilih)`} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="max-h-48 overflow-y-auto p-1">
        {shown.map((e) => (
          <label key={e.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-[13px] hover:bg-slate-50 dark:hover:bg-slate-800">
            <input type="checkbox" className="rounded border-slate-300" checked={value.includes(e.id)} onChange={(ev) => onChange(ev.target.checked ? [...value, e.id] : value.filter((x) => x !== e.id))} />
            <span className="text-ink dark:text-slate-100">{e.name}</span>
            <span className="text-slate-500">
              {e.employeeType}
              {e.position ? `, ${e.position}` : ""}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

function RequestForm({ employees, projects, onClose }: { employees: Emp[]; projects: (Opt & { number: string })[]; onClose: () => void }) {
  const { send, busy } = useMonitoringApi();
  const [v, setV] = useState({ requestType: "BARU", trainingName: "", trainingType: "Brevet", businessIssue: "", neededBy: "", estimatedCost: "", proposedVendor: "", projectId: "", portfolio: "" });
  const [people, setPeople] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    const err = await send("POST", "/api/training-requests", { ...v, neededBy: v.neededBy || null, estimatedCost: v.estimatedCost ? Number(v.estimatedCost.replace(/\D/g, "")) : null, projectId: v.projectId || null, employeeIds: people }, "Pengajuan pelatihan terkirim ke HC.");
    if (err) setError(err);
    else onClose();
  }
  return (
    <Modal isOpen onClose={onClose} title="Ajukan pelatihan" maxWidth="max-w-2xl">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="lr-name">Nama pelatihan</Label>
            <Input id="lr-name" value={v.trainingName} onChange={(e) => setV({ ...v, trainingName: e.target.value })} placeholder="Contoh: Ahli K3 Umum" />
          </div>
          <div>
            <Label htmlFor="lr-type">Jenis</Label>
            <Input id="lr-type" list="lr-types" value={v.trainingType} onChange={(e) => setV({ ...v, trainingType: e.target.value })} />
            <datalist id="lr-types">
              <option value="Brevet" />
              <option value="Sertifikasi kompetensi" />
              <option value="Pelatihan" />
            </datalist>
          </div>
          <div>
            <Label htmlFor="lr-rt">Pengajuan</Label>
            <Select id="lr-rt" value={v.requestType} onChange={(e) => setV({ ...v, requestType: e.target.value })}>
              <option value="BARU">Pelatihan baru</option>
              <option value="PERPANJANGAN">Perpanjangan sertifikat</option>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="lr-issue">Kebutuhan / alasan bisnis</Label>
            <Textarea id="lr-issue" rows={2} value={v.businessIssue} onChange={(e) => setV({ ...v, businessIssue: e.target.value })} placeholder="Contoh: syarat klien untuk project X, brevet tim akan habis" />
          </div>
          <div>
            <Label htmlFor="lr-need">Dibutuhkan paling lambat</Label>
            <Input id="lr-need" type="date" value={v.neededBy} onChange={(e) => setV({ ...v, neededBy: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="lr-cost">Perkiraan biaya (Rp)</Label>
            <Input id="lr-cost" inputMode="numeric" value={v.estimatedCost} onChange={(e) => setV({ ...v, estimatedCost: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="lr-vendor">Usulan penyelenggara</Label>
            <Input id="lr-vendor" value={v.proposedVendor} onChange={(e) => setV({ ...v, proposedVendor: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="lr-prj">Project</Label>
            <Select id="lr-prj" value={v.projectId} onChange={(e) => setV({ ...v, projectId: e.target.value })}>
              <option value="">Tidak terkait project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div>
          <Label>Peserta</Label>
          <PeoplePicker employees={employees} value={people} onChange={setPeople} />
        </div>
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button isLoading={busy} onClick={save}>
            Kirim pengajuan
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function ScheduleForm({ req, employees, categories, onClose }: { req: Req; employees: Emp[]; categories: Opt[]; onClose: () => void }) {
  const { send, busy } = useMonitoringApi();
  const [v, setV] = useState({
    startDate: req.startDate ?? "", endDate: req.endDate ?? "", vendor: req.vendor ?? req.proposedVendor ?? "", location: req.location ?? "", method: req.method ?? "Tatap muka",
    cost: req.cost != null ? String(req.cost) : req.estimatedCost != null ? String(req.estimatedCost) : "", invoiceNumber: req.invoiceNumber ?? "", validityMonths: req.validityMonths != null ? String(req.validityMonths) : "36",
    categoryId: req.categoryId ?? categories[0]?.id ?? "", requiresAgreement: req.requiresAgreement, hcNote: req.hcNote ?? "",
  });
  const [people, setPeople] = useState<string[]>(req.participants.map((p) => p.employeeId));
  const [lifetime, setLifetime] = useState(req.status === "TERJADWAL" && req.validityMonths === null);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    const err = await send(
      "PATCH",
      `/api/training-requests/${req.id}`,
      { action: "SCHEDULE", ...v, cost: v.cost ? Number(v.cost.replace(/\D/g, "")) : null, validityMonths: lifetime || !v.validityMonths ? null : Number(v.validityMonths), employeeIds: people },
      "Pelatihan dijadwalkan."
    );
    if (err) setError(err);
    else onClose();
  }
  return (
    <Modal isOpen onClose={onClose} title={`Jadwalkan: ${req.trainingName}`} maxWidth="max-w-2xl">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="ls-start">Mulai</Label>
            <Input id="ls-start" type="date" value={v.startDate} onChange={(e) => setV({ ...v, startDate: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="ls-end">Selesai</Label>
            <Input id="ls-end" type="date" value={v.endDate} onChange={(e) => setV({ ...v, endDate: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="ls-method">Metode</Label>
            <Select id="ls-method" value={v.method} onChange={(e) => setV({ ...v, method: e.target.value })}>
              <option>Tatap muka</option>
              <option>Daring</option>
              <option>Campuran</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="ls-vendor">Penyelenggara</Label>
            <Input id="ls-vendor" value={v.vendor} onChange={(e) => setV({ ...v, vendor: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="ls-loc">Lokasi</Label>
            <Input id="ls-loc" value={v.location} onChange={(e) => setV({ ...v, location: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="ls-cost">Biaya total (Rp)</Label>
            <Input id="ls-cost" inputMode="numeric" value={v.cost} onChange={(e) => setV({ ...v, cost: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="ls-inv">Nomor invoice</Label>
            <Input id="ls-inv" value={v.invoiceNumber} onChange={(e) => setV({ ...v, invoiceNumber: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="ls-cat">Kategori sertifikasi hasil</Label>
            <Select id="ls-cat" value={v.categoryId} onChange={(e) => setV({ ...v, categoryId: e.target.value })}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="ls-valid">Masa berlaku sertifikat (bulan)</Label>
            <Input id="ls-valid" type="number" min={1} disabled={lifetime} value={v.validityMonths} onChange={(e) => setV({ ...v, validityMonths: e.target.value })} />
            <label className="mt-1 flex items-center gap-1.5 text-[12px] text-slate-500">
              <input type="checkbox" className="rounded border-slate-300" checked={lifetime} onChange={(e) => setLifetime(e.target.checked)} />
              Berlaku selamanya
            </label>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" className="rounded border-slate-300" checked={v.requiresAgreement} onChange={(e) => setV({ ...v, requiresAgreement: e.target.checked })} />
          Peserta lulus wajib menandatangani perjanjian pelatihan (ikatan dinas)
        </label>
        <div>
          <Label>Peserta</Label>
          <PeoplePicker employees={employees} value={people} onChange={setPeople} />
        </div>
        <div>
          <Label htmlFor="ls-note">Catatan HC</Label>
          <Input id="ls-note" value={v.hcNote} onChange={(e) => setV({ ...v, hcNote: e.target.value })} />
        </div>
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button isLoading={busy} onClick={save}>
            Simpan jadwal
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function ResultsForm({ req, onClose }: { req: Req; onClose: () => void }) {
  const { send, busy } = useMonitoringApi();
  const [rows, setRows] = useState(req.participants.map((p) => ({ ...p, cert: { fileUrl: p.certFileUrl, driveFileId: null, fileMimeType: null } as FileValue, agr: { fileUrl: p.agreementFileUrl, driveFileId: null, fileMimeType: null } as FileValue })));
  const [error, setError] = useState<string | null>(null);
  const set = (i: number, p: Partial<(typeof rows)[number]>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  async function save() {
    const err = await send(
      "PATCH",
      `/api/training-requests/${req.id}`,
      { action: "RESULTS", participants: rows.map((r) => ({ id: r.id, result: r.result, certificateNumber: r.certificateNumber, certFileUrl: r.cert.fileUrl, certDriveFileId: r.cert.driveFileId, certFileMimeType: r.cert.fileMimeType, agreementNumber: r.agreementNumber, agreementFileUrl: r.agr.fileUrl, agreementDriveFileId: r.agr.driveFileId })) },
      "Hasil pelatihan disimpan."
    );
    if (err) setError(err);
    else onClose();
  }
  return (
    <Modal isOpen onClose={onClose} title={`Hasil: ${req.trainingName}`} maxWidth="max-w-3xl">
      <div className="space-y-3">
        <p className="text-[13px] text-slate-500">Status lulus hanya diputuskan HC. {req.requiresAgreement ? "Peserta lulus wajib punya scan perjanjian pelatihan sebelum dikonversi." : ""}</p>
        {rows.map((r, i) => (
          <div key={r.id} className="rounded-lg border border-line p-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-ink dark:text-slate-100">{r.name}</p>
              <Select aria-label="Hasil" className="w-40" value={r.result} onChange={(e) => set(i, { result: e.target.value })}>
                <option value="BELUM">Belum ada hasil</option>
                <option value="LULUS">Lulus</option>
                <option value="TIDAK_LULUS">Tidak lulus</option>
              </Select>
            </div>
            {r.result === "LULUS" && (
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor={`rs-no-${i}`}>Nomor sertifikat</Label>
                  <Input id={`rs-no-${i}`} value={r.certificateNumber ?? ""} onChange={(e) => set(i, { certificateNumber: e.target.value })} />
                </div>
                <FileUploadField value={r.cert} onChange={(cert) => set(i, { cert })} label="Sertifikat" folder="personnel" />
                {req.requiresAgreement && (
                  <>
                    <div>
                      <Label htmlFor={`rs-agr-${i}`}>Nomor perjanjian</Label>
                      <Input id={`rs-agr-${i}`} value={r.agreementNumber ?? ""} onChange={(e) => set(i, { agreementNumber: e.target.value })} />
                    </div>
                    <FileUploadField value={r.agr} onChange={(agr) => set(i, { agr })} label="Scan perjanjian bertanda tangan" folder="personnel" />
                  </>
                )}
              </div>
            )}
          </div>
        ))}
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button isLoading={busy} onClick={save}>
            Simpan hasil
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ coaching
function CoachingMatrix({ employees, coachings, year, today, canManage }: Parameters<typeof Development>[0]) {
  const router = useRouter();
  const [add, setAdd] = useState<{ employeeId: string } | null>(null);
  const curYear = Number(today.slice(0, 4));
  const curQ = Math.floor((Number(today.slice(5, 7)) - 1) / 3) + 1;
  const rows = employees.filter(mustCoach);
  const by = useMemo(() => {
    const m = new Map<string, Coaching[]>();
    for (const c of coachings) m.set(`${c.employeeId}|${c.quarter}`, [...(m.get(`${c.employeeId}|${c.quarter}`) ?? []), c]);
    return m;
  }, [coachings]);
  // wajib coaching hanya setelah pegawai bergabung (lihat coachingRequired)
  const due = (q: number) => rows.filter((e) => coachingRequired(e.joinDate, year, q));
  const pct = (q: number) => {
    const d = due(q);
    return d.length ? Math.round((d.filter((e) => by.has(`${e.id}|${q}`)).length * 100) / d.length) : 100;
  };
  const groups = [...new Set(rows.map((e) => (e.structuralRole ? "Pimpinan" : e.field || "Belum diisi")))].sort();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[13px] text-slate-500">
          Tahun
          <div className="w-28"><Select aria-label="Tahun" value={year} onChange={(e) => router.push(`/employees/development?tab=coaching&tahun=${e.target.value}`)}>
            {[curYear - 2, curYear - 1, curYear, curYear + 1].map((y) => (
              <option key={y}>{y}</option>
            ))}
          </Select></div>
        </div>
        {canManage && (
          <Button size="sm" onClick={() => setAdd({ employeeId: "" })}>
            <Plus className="h-4 w-4" />
            Catat coaching
          </Button>
        )}
      </div>
      <StatGrid cols={4}>
        {[1, 2, 3, 4].map((q) => (
          <StatCard key={q} icon={Users} label={`Triwulan ${q}`} tone={pct(q) === 100 ? "good" : year === curYear && q === curQ ? "warn" : year < curYear || q < curQ ? (pct(q) < 100 ? "bad" : "good") : "default"} value={`${pct(q)}%`} sub={`${due(q).filter((e) => by.has(`${e.id}|${q}`)).length} dari ${due(q).length} pegawai wajib`}>
            <ProgressBar value={pct(q)} className="mt-2" />
          </StatCard>
        ))}
      </StatGrid>
      <Card>
        <p className="border-b border-line px-5 py-2.5 text-[12.5px] text-slate-500 dark:border-slate-800">Coaching wajib satu kali per triwulan bagi pegawai organik (PT dan PTT Reguler), mulai triwulan pertama setelah tanggal masuk. Klik sel kosong untuk mencatat.</p>
        {rows.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">Belum ada pegawai PT atau PTT Reguler yang aktif.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="th-row">
                  <th className="py-2.5 pl-5 pr-3 font-semibold">Pegawai</th>
                  {[1, 2, 3, 4].map((q) => (
                    <th key={q} className={cn("px-3 py-2.5 text-center font-semibold", year === curYear && q === curQ && "text-accent")}>
                      TW {q}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.flatMap((g) => [
                  <tr key={`g-${g}`}>
                    <td colSpan={5} className="bg-slate-50 px-5 py-1.5 text-[12px] font-semibold text-slate-500 dark:bg-slate-900/50">
                      {g}
                    </td>
                  </tr>,
                  ...rows
                    .filter((e) => (e.structuralRole ? "Pimpinan" : e.field || "Belum diisi") === g)
                    .map((e) => (
                      <tr key={e.id} className="border-b border-line/70 last:border-0 dark:border-slate-800/60">
                        <td className="py-2 pl-5 pr-3">
                          <Link href={`/employees/${e.id}`} className="font-medium text-ink hover:text-accent hover:underline dark:text-slate-100">
                            {e.name}
                          </Link>
                          <p className="text-[12px] text-slate-500">{[e.employeeType, e.position].filter(Boolean).join(", ")}</p>
                        </td>
                        {[1, 2, 3, 4].map((q) => {
                          const c = by.get(`${e.id}|${q}`)?.[0];
                          const required = coachingRequired(e.joinDate, year, q);
                          const late = !c && required && (year < curYear || (year === curYear && q < curQ));
                          return (
                            <td key={q} className="px-3 py-2 text-center">
                              {!c && !required ? (
                                <span className="text-[12px] text-slate-300 dark:text-slate-600" title={e.joinDate ? `Bergabung ${fmtDate(e.joinDate)}, belum wajib coaching` : undefined}>
                                  Belum wajib
                                </span>
                              ) : c ? (
                                <span className="inline-flex flex-col items-center text-[12px] text-signal-active" title={[c.coach && `Coach: ${c.coach}`, c.topic].filter(Boolean).join(", ")}>
                                  <CheckCircle2 className="h-4 w-4" />
                                  {fmtDate(c.date)}
                                </span>
                              ) : canManage ? (
                                <button type="button" onClick={() => setAdd({ employeeId: e.id })} className={cn("rounded px-2 py-1 text-[12px] hover:bg-slate-100 dark:hover:bg-slate-800", late ? "text-signal-expired" : "text-slate-400")}>
                                  {late ? "Belum" : "Catat"}
                                </button>
                              ) : (
                                <span className={cn("text-[12px]", late ? "text-signal-expired" : "text-slate-400")}>{late ? "Belum" : "-"}</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    )),
                ])}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {add && <CoachingForm employees={rows} initialId={add.employeeId} onClose={() => setAdd(null)} />}
    </>
  );
}

function CoachingForm({ employees, initialId, onClose }: { employees: Emp[]; initialId: string; onClose: () => void }) {
  const { send, busy } = useMonitoringApi();
  const [employeeId, setEmp] = useState(initialId);
  const [date, setDate] = useState(todayInput());
  const [coach, setCoach] = useState("");
  const [topic, setTopic] = useState("");
  const [file, setFile] = useState<FileValue>(EMPTY_FILE);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    const err = await send("POST", "/api/coachings", { employeeId, coachingDate: date, coach, topic, ...file }, "Coaching dicatat.");
    if (err) setError(err);
    else onClose();
  }
  return (
    <Modal isOpen onClose={onClose} title="Catat coaching" maxWidth="max-w-md">
      <div className="space-y-4">
        <div>
          <Label htmlFor="co-emp">Pegawai</Label>
          <Select id="co-emp" value={employeeId} onChange={(e) => setEmp(e.target.value)}>
            <option value="">Pilih pegawai</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="co-date">Tanggal</Label>
            <Input id="co-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="co-coach">Coach</Label>
            <Input id="co-coach" value={coach} onChange={(e) => setCoach(e.target.value)} />
          </div>
        </div>
        <div>
          <Label htmlFor="co-topic">Topik</Label>
          <Input id="co-topic" value={topic} onChange={(e) => setTopic(e.target.value)} />
        </div>
        <FileUploadField value={file} onChange={setFile} label="Lembar coaching (opsional)" folder="personnel" />
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button isLoading={busy} onClick={save}>
            Simpan
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ MCU
function McuList({ mcus, employees, projects, canManage, today }: Parameters<typeof Development>[0]) {
  const { send } = useMonitoringApi();
  const [add, setAdd] = useState(false);
  const years = [...new Set(mcus.map((m) => m.year))].sort((a, b) => b - a);
  const [year, setYear] = useState<number | "">(years[0] ?? Number(today.slice(0, 4)));
  const list = mcus.filter((m) => !year || m.year === year);
  const done = new Set(list.map((m) => m.employeeId));
  return (
    <>
      <StatGrid cols={3}>
        <StatCard icon={HeartPulse} label={`Sudah MCU ${year || ""}`} value={`${done.size} pegawai`} sub={`${employees.length - done.size} pegawai aktif belum tercatat`} />
        <StatCard icon={Stethoscope} label="Belum dibayar" tone={list.some((m) => m.paymentStatus === "Belum dibayar") ? "warn" : "good"} value={`${list.filter((m) => m.paymentStatus === "Belum dibayar").length} tagihan`} sub={idr(list.filter((m) => m.paymentStatus === "Belum dibayar").reduce((s, m) => s + (m.invoiceAmount || 0), 0))} />
        <StatCard icon={PiggyBank} label="Total tagihan" value={idr(list.reduce((s, m) => s + (m.invoiceAmount || 0), 0))} sub="Dari data MCU yang dicatat" />
      </StatGrid>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 dark:border-slate-800">
          <div className="w-32"><Select aria-label="Tahun" value={year} onChange={(e) => setYear(e.target.value ? Number(e.target.value) : "")}>
            <option value="">Semua tahun</option>
            {[...new Set([Number(today.slice(0, 4)), ...years])].map((y) => (
              <option key={y}>{y}</option>
            ))}
          </Select></div>
          {canManage && (
            <Button size="sm" onClick={() => setAdd(true)}>
              <Plus className="h-4 w-4" />
              Catat MCU
            </Button>
          )}
        </div>
        {list.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">Belum ada data MCU.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="th-row">
                  <th className="py-2.5 pl-5 pr-3 font-semibold">Pegawai</th>
                  <th className="px-3 py-2.5 font-semibold">MCU</th>
                  <th className="px-3 py-2.5 font-semibold">Pembayaran</th>
                  <th className="py-2.5 pl-3 pr-5" />
                </tr>
              </thead>
              <tbody>
                {list.map((m) => (
                  <tr key={m.id} className="border-b border-line/70 last:border-0 dark:border-slate-800/60">
                    <td className="py-2.5 pl-5 pr-3">
                      <Link href={`/employees/${m.employeeId}`} className="font-medium text-ink hover:text-accent hover:underline dark:text-slate-100">
                        {m.name}
                      </Link>
                      <p className="text-[12px] text-slate-500">{m.employeeType}</p>
                    </td>
                    <td className="px-3 py-2.5 text-[13px]">
                      {[m.year, m.packageName, m.date && fmtDate(m.date), m.result].filter(Boolean).join(", ")}
                    </td>
                    <td className="px-3 py-2.5 text-[13px]">
                      {m.invoiceAmount ? idr(m.invoiceAmount) : "-"} {m.paymentStatus && <Pill tone={m.paymentStatus === "Dibayar" ? "good" : "warn"}>{m.paymentStatus}</Pill>}
                      <p className="text-[12px] text-slate-500">{[m.budgetSource, m.letterNumber].filter(Boolean).join(", ")}</p>
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <FileLink url={m.fileUrl} label="Hasil" />
                        {canManage && <DeleteButton what="data MCU" onConfirm={() => send("DELETE", `/api/mcus/${m.id}`, undefined, "Data MCU dihapus.")} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {add && <McuForm employees={employees} projects={projects} onClose={() => setAdd(false)} today={today} />}
    </>
  );
}

function McuForm({ employees, projects, onClose, today }: { employees: Emp[]; projects: (Opt & { number: string })[]; onClose: () => void; today: string }) {
  const { send, busy } = useMonitoringApi();
  const [people, setPeople] = useState<string[]>([]);
  const [v, setV] = useState({ year: today.slice(0, 4), mcuDate: today, packageName: "", result: "", paymentStatus: "Belum dibayar", budgetSource: "Cabang", projectId: "", invoiceAmount: "", letterNumber: "", letterDate: "" });
  const [file, setFile] = useState<FileValue>(EMPTY_FILE);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    const err = await send("POST", "/api/mcus", { ...v, year: Number(v.year), projectId: v.projectId || null, invoiceAmount: v.invoiceAmount ? Number(v.invoiceAmount.replace(/\D/g, "")) : null, letterDate: v.letterDate || null, employeeIds: people, ...file }, "Data MCU dicatat.");
    if (err) setError(err);
    else onClose();
  }
  return (
    <Modal isOpen onClose={onClose} title="Catat MCU" maxWidth="max-w-2xl">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="mc-y">Tahun</Label>
            <Input id="mc-y" type="number" value={v.year} onChange={(e) => setV({ ...v, year: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="mc-d">Tanggal MCU</Label>
            <Input id="mc-d" type="date" value={v.mcuDate} onChange={(e) => setV({ ...v, mcuDate: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="mc-p">Paket</Label>
            <Input id="mc-p" value={v.packageName} onChange={(e) => setV({ ...v, packageName: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="mc-r">Hasil</Label>
            <Input id="mc-r" value={v.result} onChange={(e) => setV({ ...v, result: e.target.value })} placeholder="Contoh: Fit" />
          </div>
          <div>
            <Label htmlFor="mc-s">Asal anggaran</Label>
            <Select id="mc-s" value={v.budgetSource} onChange={(e) => setV({ ...v, budgetSource: e.target.value })}>
              <option>Cabang</option>
              <option>Project</option>
              <option>Klien</option>
            </Select>
          </div>
          {v.budgetSource !== "Cabang" && (
            <div>
              <Label htmlFor="mc-prj">Project</Label>
              <Select id="mc-prj" value={v.projectId} onChange={(e) => setV({ ...v, projectId: e.target.value })}>
                <option value="">Pilih</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div>
            <Label htmlFor="mc-amt">Tagihan total (Rp)</Label>
            <Input id="mc-amt" inputMode="numeric" value={v.invoiceAmount} onChange={(e) => setV({ ...v, invoiceAmount: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="mc-pay">Pembayaran</Label>
            <Select id="mc-pay" value={v.paymentStatus} onChange={(e) => setV({ ...v, paymentStatus: e.target.value })}>
              <option>Belum dibayar</option>
              <option>Dibayar</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="mc-no">Nomor surat</Label>
            <Input id="mc-no" value={v.letterNumber} onChange={(e) => setV({ ...v, letterNumber: e.target.value })} />
          </div>
        </div>
        <div>
          <Label>Pegawai</Label>
          <PeoplePicker employees={employees} value={people} onChange={setPeople} />
          <p className="mt-1 text-[12px] text-slate-500">Tagihan dibagi rata ke pegawai terpilih.</p>
        </div>
        <FileUploadField value={file} onChange={setFile} label="Hasil / surat MCU (opsional)" folder="personnel" />
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button isLoading={busy} onClick={save}>
            Simpan
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ anggaran pelatihan (LMS)
function BudgetView({ budgets, realization, year, canManage, today }: Parameters<typeof Development>[0]) {
  const router = useRouter();
  const { send, busy } = useMonitoringApi();
  const b = budgets.find((x) => x.year === year);
  const [v, setV] = useState({ amount: b ? String(b.amount) : "", targetBrevet: b?.targetBrevet != null ? String(b.targetBrevet) : "", targetTraining: b?.targetTraining != null ? String(b.targetTraining) : "" });
  const [edit, setEdit] = useState(false);
  const spent = realization.reduce((s, r) => s + r.cost, 0);
  const brevet = realization.filter((r) => /brevet|sertifikasi|lisensi/i.test(r.type || "")).length;
  const training = realization.length - brevet;
  const pct = b?.amount ? Math.round((spent * 100) / b.amount) : 0;
  const curYear = Number(today.slice(0, 4));
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[13px] text-slate-500">
          Tahun
          <div className="w-28"><Select aria-label="Tahun" value={year} onChange={(e) => router.push(`/employees/development?tab=anggaran&tahun=${e.target.value}`)}>
            {[curYear - 2, curYear - 1, curYear, curYear + 1].map((y) => (
              <option key={y}>{y}</option>
            ))}
          </Select></div>
        </div>
        {canManage && (
          <Button size="sm" variant="outline" onClick={() => setEdit(true)}>
            {b ? "Ubah anggaran" : "Tetapkan anggaran"}
          </Button>
        )}
      </div>
      <StatGrid cols={3}>
        <StatCard icon={PiggyBank} label={`Realisasi ${year}`} tone={pct > 100 ? "bad" : pct > 80 ? "warn" : "default"} value={idr(spent)} sub={b ? `${pct}% dari anggaran ${idr(b.amount)}` : "Anggaran belum ditetapkan"}>
          {b && <ProgressBar value={pct} className="mt-2" tone={pct > 100 ? "bad" : pct > 80 ? "warn" : undefined} />}
        </StatCard>
        <StatCard icon={GraduationCap} label="Brevet / sertifikasi" value={`${brevet}${b?.targetBrevet ? ` dari ${b.targetBrevet}` : ""}`} sub="Berdasarkan tanggal terbit" />
        <StatCard icon={Users} label="Pelatihan lain" value={`${training}${b?.targetTraining ? ` dari ${b.targetTraining}` : ""}`} sub="Berdasarkan tanggal terbit" />
      </StatGrid>
      <Card>
        <p className="border-b border-line px-5 py-2.5 text-[12.5px] text-slate-500 dark:border-slate-800">Realisasi dihitung dari biaya pada data Sertifikasi Personil yang terbit pada tahun ini, termasuk hasil pengajuan pelatihan.</p>
        {realization.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">Belum ada sertifikasi atau pelatihan yang terbit pada {year}.</p>
        ) : (
          <ul className="divide-y divide-line dark:divide-slate-800">
            {realization
              .slice()
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-[13px]">
                  <span>
                    <Link href={`/personnel-certifications/${r.id}`} className="font-medium text-ink hover:text-accent hover:underline dark:text-slate-100">
                      {r.name}
                    </Link>
                    <span className="text-slate-500">
                      , {r.employee} ({r.employeeType}), {fmtDate(r.date)}
                      {r.type ? `, ${r.type}` : ""}
                    </span>
                  </span>
                  <span className="font-medium">{r.cost ? idr(r.cost) : <span className="text-slate-400">tanpa biaya</span>}</span>
                </li>
              ))}
          </ul>
        )}
      </Card>
      {edit && (
        <Modal isOpen onClose={() => setEdit(false)} title={`Anggaran pelatihan ${year}`} maxWidth="max-w-md">
          <div className="space-y-4">
            <div>
              <Label htmlFor="bd-amt">Anggaran (Rp)</Label>
              <Input id="bd-amt" inputMode="numeric" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="bd-tb">Target brevet</Label>
                <Input id="bd-tb" type="number" min={0} value={v.targetBrevet} onChange={(e) => setV({ ...v, targetBrevet: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="bd-tt">Target pelatihan</Label>
                <Input id="bd-tt" type="number" min={0} value={v.targetTraining} onChange={(e) => setV({ ...v, targetTraining: e.target.value })} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEdit(false)}>
                Batal
              </Button>
              <Button
                isLoading={busy}
                onClick={async () => {
                  const e = await send("PUT", "/api/training-budgets", { year, amount: Number(v.amount.replace(/\D/g, "")) || 0, targetBrevet: v.targetBrevet ? Number(v.targetBrevet) : null, targetTraining: v.targetTraining ? Number(v.targetTraining) : null }, "Anggaran disimpan.");
                  if (!e) setEdit(false);
                }}
              >
                Simpan
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
