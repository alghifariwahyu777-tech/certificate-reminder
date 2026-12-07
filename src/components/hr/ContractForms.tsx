"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Input";
import { EMPTY_FILE, FileUploadField, FormError, todayInput, useMonitoringApi, type FileValue } from "@/components/project/monitoring/shared";
import { CONTRACT_TYPE_LABEL, TERMINATION_TYPES, type ContractType } from "@/lib/hr-shared";

export type ContractItem = {
  id: string;
  contractType: ContractType;
  parentId: string | null;
  amendmentNo: number | null;
  contractNumber: string;
  issueDate: string;
  startDate: string;
  endDate: string;
  projectId: string | null;
  projectName: string | null;
  position: string | null;
  basicWage: number | null;
  attendanceAllowance: number | null;
  absenceDeduction: number | null;
  otherAllowances: { name: string; amount: number }[];
  notes: string | null;
  fileUrl: string | null;
  driveFileId: string | null;
  fileMimeType: string | null;
};

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const addYears = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + n);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};
const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(/\./g, "").replace(",", ".")));

/** Tambah/ubah kontrak PKWT. Perpanjangan otomatis mulai sehari setelah kontrak terakhir; amandemen mengikuti periode induk. */
export function ContractForm({
  employeeId,
  contracts,
  initial,
  projects,
  defaultProjectId,
  defaultPosition,
  onClose,
}: {
  employeeId: string;
  contracts: ContractItem[];
  initial: ContractItem | null;
  projects: { id: string; name: string; number: string }[];
  defaultProjectId: string | null;
  defaultPosition: string | null;
  onClose: () => void;
}) {
  const { send, busy } = useMonitoringApi();
  const periods = contracts.filter((c) => c.contractType !== "AMANDEMEN" && c.id !== initial?.id);
  const last = periods.reduce<ContractItem | null>((b, c) => (!b || c.endDate > b.endDate ? c : b), null);
  const [type, setType] = useState<ContractType>(initial?.contractType ?? (last ? "PERPANJANGAN" : "AWAL"));
  const [parentId, setParentId] = useState(initial?.parentId ?? last?.id ?? "");
  const [number, setNumber] = useState(initial?.contractNumber ?? "");
  const [suggested, setSuggested] = useState("");
  const [issueDate, setIssueDate] = useState(initial?.issueDate ?? todayInput());
  const start0 = initial?.startDate ?? (last ? addDays(last.endDate, 1) : todayInput());
  const [startDate, setStartDate] = useState(start0);
  const [endDate, setEndDate] = useState(initial?.endDate ?? addYears(start0, 1));
  const [projectId, setProjectId] = useState(initial?.projectId ?? last?.projectId ?? defaultProjectId ?? "");
  const [position, setPosition] = useState(initial?.position ?? last?.position ?? defaultPosition ?? "");
  const [wage, setWage] = useState(initial?.basicWage != null ? String(initial.basicWage) : last?.basicWage != null ? String(last.basicWage) : "");
  const [att, setAtt] = useState(initial?.attendanceAllowance != null ? String(initial.attendanceAllowance) : "");
  const [abs, setAbs] = useState(initial?.absenceDeduction != null ? String(initial.absenceDeduction) : "");
  const [others, setOthers] = useState<{ name: string; amount: string }[]>((initial?.otherAllowances ?? []).map((o) => ({ name: o.name, amount: String(o.amount) })));
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [file, setFile] = useState<FileValue>(initial ? { fileUrl: initial.fileUrl, driveFileId: initial.driveFileId, fileMimeType: initial.fileMimeType } : EMPTY_FILE);
  const [error, setError] = useState<string | null>(null);

  // nomor otomatis mengikuti tahun dan bulan tanggal pembuatan
  useEffect(() => {
    if (initial) return;
    let stop = false;
    fetch(`/api/employee-contracts/next-number?date=${issueDate}&employeeId=${encodeURIComponent(employeeId)}`)
      .then((r) => r.json())
      .then((b) => !stop && setSuggested(b.contractNumber || ""))
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [issueDate, initial, employeeId]);

  // amandemen: periode mengikuti kontrak induk
  useEffect(() => {
    if (type !== "AMANDEMEN" || initial) return;
    const p = contracts.find((c) => c.id === parentId);
    if (p) {
      setStartDate(p.startDate);
      setEndDate(p.endDate);
    }
  }, [type, parentId, contracts, initial]);

  async function save() {
    setError(null);
    if (type === "AMANDEMEN" && !parentId) return setError("Pilih kontrak induk yang diamandemen.");
    if (endDate < startDate) return setError("Tanggal selesai tidak boleh sebelum tanggal mulai.");
    const body = {
      contractType: type,
      parentId: type === "AMANDEMEN" ? parentId : null,
      contractNumber: number.trim() || null,
      issueDate,
      startDate,
      endDate,
      projectId: projectId || null,
      position: position || null,
      basicWage: num(wage),
      attendanceAllowance: num(att),
      absenceDeduction: num(abs),
      otherAllowances: others.filter((o) => o.name.trim()).map((o) => ({ name: o.name.trim(), amount: num(o.amount) ?? 0 })),
      notes: notes || null,
      ...file,
    };
    const err = initial
      ? await send("PUT", `/api/employee-contracts/${initial.id}`, body, "Kontrak berhasil diperbarui.")
      : await send("POST", `/api/employees/${employeeId}/contracts`, body, "Kontrak berhasil ditambahkan.");
    if (err) setError(err);
    else onClose();
  }

  return (
    <Modal isOpen onClose={onClose} title={initial ? "Ubah kontrak" : "Tambah kontrak PKWT"} maxWidth="max-w-2xl">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="c-type">Jenis kontrak</Label>
            <Select id="c-type" value={type} onChange={(e) => setType(e.target.value as ContractType)} disabled={!!initial}>
              {(["AWAL", "PERPANJANGAN", "AMANDEMEN"] as const).map((t) => (
                <option key={t} value={t} disabled={t === "AMANDEMEN" && periods.length === 0}>
                  {CONTRACT_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
            <p className="mt-1 text-[12px] text-slate-500">
              {type === "AMANDEMEN" ? "Mengubah isi kontrak induk (mis. upah) tanpa membuka periode baru." : type === "PERPANJANGAN" ? "Periode baru setelah kontrak sebelumnya." : "Kontrak pertama pegawai."}
            </p>
          </div>
          {type === "AMANDEMEN" ? (
            <div>
              <Label htmlFor="c-parent">Kontrak induk</Label>
              <Select id="c-parent" value={parentId} onChange={(e) => setParentId(e.target.value)}>
                <option value="">Pilih kontrak</option>
                {periods.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.contractNumber}
                  </option>
                ))}
              </Select>
            </div>
          ) : (
            <div>
              <Label htmlFor="c-no">Nomor kontrak</Label>
              <Input id="c-no" value={number} onChange={(e) => setNumber(e.target.value)} placeholder={suggested || "Dibuat otomatis"} />
              <p className="mt-1 text-[12px] text-slate-500">Kosongkan untuk nomor otomatis{suggested ? `: ${suggested}` : ""}.</p>
            </div>
          )}
          {type === "AMANDEMEN" && (
            <div className="sm:col-span-2">
              <Label htmlFor="c-no2">Nomor amandemen</Label>
              <Input id="c-no2" value={number} onChange={(e) => setNumber(e.target.value)} placeholder={suggested || "Dibuat otomatis"} />
            </div>
          )}
          <div>
            <Label htmlFor="c-issue">Tanggal pembuatan</Label>
            <Input id="c-issue" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="c-start">Mulai</Label>
              <Input id="c-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="c-end">Selesai</Label>
              <Input id="c-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>
          <div>
            <Label htmlFor="c-prj">Project</Label>
            <Select id="c-prj" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">Tidak terkait project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.number})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="c-pos">Jabatan pada kontrak</Label>
            <Input id="c-pos" value={position} onChange={(e) => setPosition(e.target.value)} />
          </div>
        </div>

        <div className="grid gap-3 border-t border-line pt-4 sm:grid-cols-3 dark:border-slate-800">
          <div>
            <Label htmlFor="c-wage">Upah pokok / bulan (Rp)</Label>
            <Input id="c-wage" inputMode="numeric" value={wage} onChange={(e) => setWage(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="c-att">Tunjangan kehadiran (Rp)</Label>
            <Input id="c-att" inputMode="numeric" value={att} onChange={(e) => setAtt(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="c-abs">Potongan ketidakhadiran (Rp)</Label>
            <Input id="c-abs" inputMode="numeric" value={abs} onChange={(e) => setAbs(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-3">
            {others.map((o, i) => (
              <div key={i} className="flex gap-2">
                <Input aria-label="Nama tunjangan" placeholder="Nama tunjangan lain" value={o.name} onChange={(e) => setOthers(others.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <Input aria-label="Nominal" placeholder="Nominal (Rp)" inputMode="numeric" className="w-44" value={o.amount} onChange={(e) => setOthers(others.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
                <button type="button" aria-label="Hapus tunjangan" onClick={() => setOthers(others.filter((_, j) => j !== i))} className="rounded p-2 text-slate-400 hover:bg-slate-100 hover:text-signal-expired dark:hover:bg-slate-800">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {others.length < 10 && (
              <button type="button" onClick={() => setOthers([...others, { name: "", amount: "" }])} className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent hover:underline">
                <Plus className="h-3.5 w-3.5" />
                Tunjangan lain
              </button>
            )}
          </div>
        </div>

        <FileUploadField value={file} onChange={setFile} label="Scan kontrak bertanda tangan (opsional)" folder="personnel" />
        <div>
          <Label htmlFor="c-notes">Catatan</Label>
          <Input id="c-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button isLoading={busy} onClick={save}>
            Simpan kontrak
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export type TerminationItem = {
  id: string;
  type: string;
  submittedDate: string;
  effectiveDate: string;
  reason: string | null;
  letterComplete: boolean;
  status: string;
  fileUrl: string | null;
  driveFileId: string | null;
  fileMimeType: string | null;
};

/** Catat resign/PHK. Pegawai otomatis nonaktif pada tanggal efektif, atau langsung bila surat bertanda tangan diunggah. */
export function TerminationForm({ employeeId, initial, onClose }: { employeeId: string; initial: TerminationItem | null; onClose: () => void }) {
  const { send, busy } = useMonitoringApi();
  const [type, setType] = useState(initial?.type ?? "Resign");
  const [submittedDate, setSubmitted] = useState(initial?.submittedDate ?? todayInput());
  const [effectiveDate, setEffective] = useState(initial?.effectiveDate ?? todayInput());
  const [reason, setReason] = useState(initial?.reason ?? "");
  const [letter, setLetter] = useState(initial?.letterComplete ?? false);
  const [file, setFile] = useState<FileValue>(initial ? { fileUrl: initial.fileUrl, driveFileId: initial.driveFileId, fileMimeType: initial.fileMimeType } : EMPTY_FILE);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    const body = { type, submittedDate, effectiveDate, reason: reason || null, letterComplete: letter, ...file };
    const err = initial
      ? await send("PUT", `/api/employee-terminations/${initial.id}`, body, "Data pemutusan diperbarui.")
      : await send("POST", `/api/employees/${employeeId}/terminations`, body, "Pemutusan berhasil dicatat.");
    if (err) setError(err);
    else onClose();
  }

  return (
    <Modal isOpen onClose={onClose} title={initial ? "Ubah pemutusan hubungan kerja" : "Catat resign / PHK"} maxWidth="max-w-lg">
      <div className="space-y-4">
        <div>
          <Label htmlFor="t-type">Jenis</Label>
          <Select id="t-type" value={type} onChange={(e) => setType(e.target.value)}>
            {TERMINATION_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="t-sub">Tanggal pengajuan</Label>
            <Input id="t-sub" type="date" value={submittedDate} onChange={(e) => setSubmitted(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="t-eff">Tanggal efektif</Label>
            <Input id="t-eff" type="date" value={effectiveDate} onChange={(e) => setEffective(e.target.value)} />
          </div>
        </div>
        <div>
          <Label htmlFor="t-reason">Alasan</Label>
          <Input id="t-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <FileUploadField value={file} onChange={setFile} label="Surat bertanda tangan (opsional)" folder="personnel" />
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" className="rounded border-slate-300" checked={letter || !!file.fileUrl} disabled={!!file.fileUrl} onChange={(e) => setLetter(e.target.checked)} />
          Surat sudah lengkap
        </label>
        <p className="text-[12.5px] text-slate-500">Pegawai menjadi nonaktif pada tanggal efektif, atau segera bila surat bertanda tangan sudah diunggah. Pengingat kontraknya berhenti.</p>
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

export function AssessmentForm({ employeeId, onClose }: { employeeId: string; onClose: () => void }) {
  const { send, busy } = useMonitoringApi();
  const [date, setDate] = useState(todayInput());
  const [expiry, setExpiry] = useState("");
  const [result, setResult] = useState("");
  const [inst, setInst] = useState("");
  const [file, setFile] = useState<FileValue>(EMPTY_FILE);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    const err = await send("POST", `/api/employees/${employeeId}/assessments`, { assessmentDate: date, expiryDate: expiry || null, result: result || null, institution: inst || null, ...file }, "Asesmen berhasil dicatat.");
    if (err) setError(err);
    else onClose();
  }
  return (
    <Modal isOpen onClose={onClose} title="Catat asesmen psikologi" maxWidth="max-w-lg">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="a-date">Tanggal asesmen</Label>
            <Input id="a-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="a-exp">Berlaku sampai</Label>
            <Input id="a-exp" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
            <p className="mt-1 text-[12px] text-slate-500">Kosong = 2 tahun dari tanggal asesmen.</p>
          </div>
          <div>
            <Label htmlFor="a-res">Hasil</Label>
            <Input id="a-res" value={result} onChange={(e) => setResult(e.target.value)} placeholder="Contoh: Disarankan" />
          </div>
          <div>
            <Label htmlFor="a-inst">Lembaga</Label>
            <Input id="a-inst" value={inst} onChange={(e) => setInst(e.target.value)} />
          </div>
        </div>
        <FileUploadField value={file} onChange={setFile} label="Laporan asesmen (opsional)" folder="personnel" />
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
