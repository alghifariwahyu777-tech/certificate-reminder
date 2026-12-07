"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Input";
import { Notice } from "@/components/ui/Notice";
import {
  EDUCATIONS,
  EMPLOYEE_TYPES,
  EMPLOYEE_TYPE_LABEL,
  GENDERS,
  MARITAL,
  RELIGIONS,
  STRUCTURAL_ROLES,
  hasContract,
  hasHomeProject,
  needsAssessment,
} from "@/lib/hr-shared";

export type EmployeeFormValue = {
  id?: string;
  name: string;
  employeeId: string;
  position: string;
  departmentId: string;
  email: string;
  isActive: boolean;
  employeeType: string;
  nik: string;
  birthPlace: string;
  birthDate: string;
  gender: string;
  religion: string;
  maritalStatus: string;
  childrenCount: string;
  education: string;
  major: string;
  npwp: string;
  phone: string;
  address: string;
  bankName: string;
  bankAccount: string;
  jobLevel: string;
  field: string;
  portfolio: string;
  workUnit: string;
  workLocation: string;
  structuralRole: string;
  lsCompany: string;
  projectId: string;
  joinDate: string;
  notes: string;
};

export const EMPTY_EMPLOYEE: EmployeeFormValue = {
  name: "", employeeId: "", position: "", departmentId: "", email: "", isActive: true, employeeType: "PT", nik: "", birthPlace: "", birthDate: "", gender: "", religion: "",
  maritalStatus: "", childrenCount: "", education: "", major: "", npwp: "", phone: "", address: "", bankName: "", bankAccount: "", jobLevel: "", field: "", portfolio: "",
  workUnit: "", workLocation: "", structuralRole: "", lsCompany: "", projectId: "", joinDate: "", notes: "",
};

export type Options = {
  departments: { id: string; name: string }[];
  projects: { id: string; name: string; number: string }[];
  suggestions: { field: string[]; portfolio: string[]; workUnit: string[]; workLocation: string[] };
};

/** One form for adding and editing an employee. Only the fields relevant to the employee type are shown. */
export function EmployeeForm({
  initial,
  options,
  onClose,
  onSaved,
  privateMask,
}: {
  initial: EmployeeFormValue;
  options: Options;
  onClose: () => void;
  onSaved: (employee: { id: string; name: string }) => void;
  /** NIK/NPWP/rekening tersimpan (tersamar); kolomnya kosong dan nilai lama tetap bila tidak diisi ulang */
  privateMask?: { nik: string | null; npwp: string | null; bankAccount: string | null };
}) {
  const keepHint = (v: string | null | undefined, fallback: string) => (v ? `Tersimpan ${v}. Kosongkan bila tidak diubah` : fallback);
  const [f, setF] = useState<EmployeeFormValue>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof EmployeeFormValue>(k: K, v: EmployeeFormValue[K]) => setF((p) => ({ ...p, [k]: v }));
  const edit = !!initial.id;

  async function save() {
    setError(null);
    if (!f.name.trim() || !f.email.trim()) return setError("Nama dan email wajib diisi.");
    if (f.nik && !/^\d{16}$/.test(f.nik)) return setError("NIK harus 16 digit angka.");
    setSaving(true);
    try {
      const res = await fetch(edit ? `/api/employees/${initial.id}` : "/api/employees", {
        method: edit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...f,
          employeeId: f.employeeId.trim() || undefined,
          position: f.position.trim() || undefined,
          departmentId: f.departmentId || undefined,
          childrenCount: f.childrenCount === "" ? null : Number(f.childrenCount),
          birthDate: f.birthDate || null,
          joinDate: f.joinDate || null,
          projectId: f.projectId || null,
          // data pribadi hanya dikirim bila diisi; saat mengubah, kolom kosong berarti tidak diubah
          nik: f.nik || (edit ? undefined : null),
          npwp: f.npwp || (edit ? undefined : null),
          bankAccount: f.bankAccount || (edit ? undefined : null),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return setError(body.message || "Gagal menyimpan data.");
      onSaved(body.employee);
    } finally {
      setSaving(false);
    }
  }

  const t = f.employeeType;
  return (
    <Modal isOpen onClose={onClose} title={edit ? "Ubah data pegawai" : "Tambah pegawai"} maxWidth="max-w-3xl">
      <div className="space-y-5">
        <section className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="e-name">Nama lengkap (sesuai KTP)</Label>
              <Input id="e-name" value={f.name} onChange={(e) => set("name", e.target.value)} />
            </div>
            <div>
              <Label htmlFor="e-type">Jenis pegawai</Label>
              <Select id="e-type" value={t} onChange={(e) => set("employeeType", e.target.value)}>
                {EMPLOYEE_TYPES.map((x) => (
                  <option key={x} value={x}>
                    {EMPLOYEE_TYPE_LABEL[x]}
                  </option>
                ))}
              </Select>
              <p className="mt-1 text-[12px] text-slate-500">
                {hasContract(t)
                  ? `Kontrak PKWT dipantau dan diingatkan sebelum berakhir.${needsAssessment(t) ? " Asesmen psikologi wajib." : ""}`
                  : t === "LS"
                    ? "Tenaga dari perusahaan penyedia; ditempatkan di satu project."
                    : "Pegawai organik; tidak memakai kontrak PKWT."}
              </p>
            </div>
            <div>
              <Label htmlFor="e-npp">NPP / nomor pegawai</Label>
              <Input id="e-npp" value={f.employeeId} onChange={(e) => set("employeeId", e.target.value)} />
            </div>
            <div>
              <Label htmlFor="e-email">Email</Label>
              <Input id="e-email" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} placeholder="nama@sucofindo.co.id" />
            </div>
            <div>
              <Label htmlFor="e-phone">No. HP</Label>
              <Input id="e-phone" value={f.phone} onChange={(e) => set("phone", e.target.value)} />
            </div>
          </div>
        </section>

        <section className="space-y-3 border-t border-line pt-4 dark:border-slate-800">
          <h3 className="text-[13px] font-semibold text-ink dark:text-slate-100">Pekerjaan</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="e-pos">Jabatan</Label>
              <Input id="e-pos" value={f.position} onChange={(e) => set("position", e.target.value)} placeholder="Contoh: Inspector" />
            </div>
            <div>
              <Label htmlFor="e-lvl">Tingkat jabatan</Label>
              <Input id="e-lvl" value={f.jobLevel} onChange={(e) => set("jobLevel", e.target.value)} placeholder="Contoh: 2" />
            </div>
            <div>
              <Label htmlFor="e-dept">Divisi</Label>
              <Select id="e-dept" value={f.departmentId} onChange={(e) => set("departmentId", e.target.value)}>
                <option value="">Tidak ditentukan</option>
                {options.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </div>
            <Suggest id="e-field" label="Bidang" value={f.field} onChange={(v) => set("field", v)} list={options.suggestions.field} />
            <Suggest id="e-porto" label="Portofolio" value={f.portfolio} onChange={(v) => set("portfolio", v)} list={options.suggestions.portfolio} />
            <div>
              <Label htmlFor="e-struct">Peran struktural</Label>
              <Select id="e-struct" value={f.structuralRole} onChange={(e) => set("structuralRole", e.target.value)}>
                <option value="">Tidak ada</option>
                {STRUCTURAL_ROLES.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </div>
            <Suggest id="e-unit" label="Unit kerja" value={f.workUnit} onChange={(v) => set("workUnit", v)} list={options.suggestions.workUnit} />
            <Suggest id="e-loc" label="Lokasi penempatan" value={f.workLocation} onChange={(v) => set("workLocation", v)} list={options.suggestions.workLocation} />
            <div>
              <Label htmlFor="e-join">Tanggal mulai bekerja</Label>
              <Input id="e-join" type="date" value={f.joinDate} onChange={(e) => set("joinDate", e.target.value)} />
            </div>
            {hasHomeProject(t) && (
              <div className="sm:col-span-2">
                <Label htmlFor="e-prj">Project penempatan</Label>
                <Select id="e-prj" value={f.projectId} onChange={(e) => set("projectId", e.target.value)}>
                  <option value="">Belum ditempatkan</option>
                  {options.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.number})
                    </option>
                  ))}
                </Select>
              </div>
            )}
            {t === "LS" && (
              <div>
                <Label htmlFor="e-ls">Perusahaan penyedia</Label>
                <Input id="e-ls" value={f.lsCompany} onChange={(e) => set("lsCompany", e.target.value)} />
              </div>
            )}
          </div>
        </section>

        <details className="group border-t border-line pt-4 dark:border-slate-800" open={edit && !!(privateMask?.nik || f.birthDate)}>
          <summary className="cursor-pointer select-none text-[13px] font-semibold text-ink dark:text-slate-100">
            Biodata <span className="font-normal text-slate-500">(untuk formulir PKWT dan pendaftaran pelatihan)</span>
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="e-nik">NIK</Label>
              <Input id="e-nik" inputMode="numeric" maxLength={16} value={f.nik} onChange={(e) => set("nik", e.target.value.replace(/\D/g, ""))} placeholder={keepHint(privateMask?.nik, "16 digit")} />
            </div>
            <div>
              <Label htmlFor="e-bp">Tempat lahir</Label>
              <Input id="e-bp" value={f.birthPlace} onChange={(e) => set("birthPlace", e.target.value)} />
            </div>
            <div>
              <Label htmlFor="e-bd">Tanggal lahir</Label>
              <Input id="e-bd" type="date" value={f.birthDate} onChange={(e) => set("birthDate", e.target.value)} />
            </div>
            <SelectField id="e-g" label="Jenis kelamin" value={f.gender} onChange={(v) => set("gender", v)} options={GENDERS} />
            <SelectField id="e-r" label="Agama" value={f.religion} onChange={(v) => set("religion", v)} options={RELIGIONS} />
            <SelectField id="e-m" label="Status perkawinan" value={f.maritalStatus} onChange={(v) => set("maritalStatus", v)} options={MARITAL} />
            <div>
              <Label htmlFor="e-ch">Jumlah anak</Label>
              <Input id="e-ch" type="number" min={0} value={f.childrenCount} onChange={(e) => set("childrenCount", e.target.value)} />
            </div>
            <SelectField id="e-ed" label="Pendidikan terakhir" value={f.education} onChange={(v) => set("education", v)} options={EDUCATIONS} />
            <div>
              <Label htmlFor="e-mj">Jurusan</Label>
              <Input id="e-mj" value={f.major} onChange={(e) => set("major", e.target.value)} />
            </div>
            <div>
              <Label htmlFor="e-npwp">NPWP</Label>
              <Input id="e-npwp" value={f.npwp} onChange={(e) => set("npwp", e.target.value)} placeholder={keepHint(privateMask?.npwp, "")} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="e-addr">Alamat KTP</Label>
              <Input id="e-addr" value={f.address} onChange={(e) => set("address", e.target.value)} />
            </div>
            <div>
              <Label htmlFor="e-bank">Bank</Label>
              <Input id="e-bank" value={f.bankName} onChange={(e) => set("bankName", e.target.value)} />
            </div>
            <div>
              <Label htmlFor="e-acc">No. rekening</Label>
              <Input id="e-acc" value={f.bankAccount} onChange={(e) => set("bankAccount", e.target.value)} placeholder={keepHint(privateMask?.bankAccount, "")} />
            </div>
          </div>
        </details>

        <div className="border-t border-line pt-4 dark:border-slate-800">
          <Label htmlFor="e-notes">Catatan</Label>
          <Input id="e-notes" value={f.notes} onChange={(e) => set("notes", e.target.value)} />
          <label className="mt-3 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={f.isActive} onChange={(e) => set("isActive", e.target.checked)} className="rounded border-slate-300" />
            Pegawai aktif (nonaktif menghentikan semua pengingat tanpa menghapus data)
          </label>
        </div>

        {error && <Notice tone="danger">{error}</Notice>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            <X className="h-4 w-4" />
            Batal
          </Button>
          <Button isLoading={saving} onClick={save}>
            <Check className="h-4 w-4" />
            Simpan
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function Suggest({ id, label, value, onChange, list }: { id: string; label: string; value: string; onChange: (v: string) => void; list: string[] }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} list={`${id}-list`} value={value} onChange={(e) => onChange(e.target.value)} />
      <datalist id={`${id}-list`}>
        {list.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
    </div>
  );
}

function SelectField({ id, label, value, onChange, options }: { id: string; label: string; value: string; onChange: (v: string) => void; options: readonly string[] }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Pilih</option>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </Select>
    </div>
  );
}
