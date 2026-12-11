"use client";

import { RabTemplateLink } from "@/components/project/RabTemplateLink";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { UploadCloud, FileText, X, Save, FileSpreadsheet, CheckCircle2 } from "lucide-react";
import type { RabData } from "@/lib/project-rab-import";
import { PROVINCES } from "@/lib/indonesia-provinces";
import { projectSchema, type ProjectInput, MAX_FILE_SIZE, ACCEPTED_FILE_TYPES } from "@/lib/validations";
import { Input, Label, Select, Textarea } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { UploadProgressBar } from "@/components/ui/UploadProgressBar";
import { useToast } from "@/components/ui/Toast";
import { Notice } from "@/components/ui/Notice";

function toDateInputValue(value?: string | null) {
  if (!value) return "";
  return new Date(value).toISOString().slice(0, 10);
}

type CategoryLite = { id: string; name: string };

export function ProjectForm({
  categories,
  initialData,
  usePackages = false,
}: {
  categories: CategoryLite[];
  initialData?: ProjectInput & { id: string };
  /** paket pekerjaan: value and dates come from the packages and cannot be typed here */
  usePackages?: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const isEdit = !!initialData;

  const [fileUrl, setFileUrl] = useState<string | null>(initialData?.fileUrl || null);
  const [driveFileId, setDriveFileId] = useState<string | null>(initialData?.driveFileId || null);
  const [fileMimeType, setFileMimeType] = useState<string | null>(initialData?.fileMimeType || null);
  const [fileName, setFileName] = useState<string>(
    initialData?.fileUrl ? "Dokumen tersimpan (klik untuk mengganti)" : ""
  );
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [rabFile, setRabFile] = useState<File | null>(null);
  const [rab, setRab] = useState<RabData | null>(null);
  const [rabBusy, setRabBusy] = useState(false);
  const [rabError, setRabError] = useState<string | null>(null);
  const [simpleTracking, setSimpleTracking] = useState<boolean>(initialData?.simpleTracking ?? false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ProjectInput>({
    resolver: zodResolver(projectSchema),
    defaultValues: initialData
      ? {
          ...initialData,
          startDate: toDateInputValue(initialData.startDate),
          targetEndDate: toDateInputValue(initialData.targetEndDate),
          actualEndDate: toDateInputValue(initialData.actualEndDate),
          contractValue: initialData.contractValue?.toString() || "",
        }
      : { categoryId: "", status: "ONGOING" },
  });

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ACCEPTED_FILE_TYPES.includes(file.type)) {
      setUploadError("Hanya file PDF, JPG, atau PNG yang diterima.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setUploadError("Ukuran file maksimum 20 MB.");
      return;
    }

    setUploadError(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", "projects");

      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const body = await res.json();
      if (!res.ok) {
        setUploadError(body.message || "Gagal mengunggah dokumen.");
        return;
      }
      setFileUrl(body.fileUrl);
      setDriveFileId(body.driveFileId);
      setFileMimeType(body.fileMimeType);
      setFileName(file.name);
    } finally {
      setUploading(false);
    }
  }

  /** Reads the RAB and fills the form; the same file is saved to the project right after it is created. */
  async function handleRab(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setRabBusy(true);
    setRabError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/projects/rab-parse", { method: "POST", body: fd });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRabError(body.message || "File RAB tidak dapat dibaca.");
        return;
      }
      const d = body.data as RabData;
      const opts = { shouldValidate: true, shouldDirty: true };
      if (d.project.contractNumber) setValue("projectNumber", d.project.contractNumber, opts);
      if (d.project.name) setValue("projectName", d.project.name, opts);
      if (d.project.client) setValue("clientName", d.project.client, opts);
      if (d.project.projectManager) setValue("pic", d.project.projectManager, opts);
      setValue("contractValue", String(Math.round(d.revenue)), opts);
      if (d.project.startDate) setValue("startDate", d.project.startDate, opts);
      if (d.project.endDate) setValue("targetEndDate", d.project.endDate, opts);
      const scope = [d.project.objective, ...d.scopes.map((x) => `${x.no}. ${x.scope}`)].filter(Boolean).join("\n");
      if (scope) setValue("description", scope, opts);
      setRab(d);
      setRabFile(file);
    } finally {
      setRabBusy(false);
    }
  }

  async function onSubmit(data: ProjectInput) {
    setServerError(null);
    const payload = { ...data, simpleTracking: usePackages ? false : simpleTracking, fileUrl, driveFileId, fileMimeType };

    const url = isEdit ? `/api/projects/${initialData.id}` : "/api/projects";
    const res = await fetch(url, {
      method: isEdit ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    if (!res.ok) {
      setServerError(body.message || "Gagal menyimpan data.");
      return;
    }

    if (!isEdit && rabFile && body.project?.id) {
      const fd = new FormData();
      fd.append("file", rabFile);
      fd.append("commit", "1");
      const r = await fetch(`/api/projects/${body.project.id}/rab`, { method: "POST", body: fd });
      showToast(r.ok ? "Project dan RAB berhasil disimpan." : "Project tersimpan, tetapi RAB gagal disimpan. Unggah ulang pada tab Keuangan.");
      router.push(`/projects/${body.project.id}#keuangan/biaya`);
      router.refresh();
      return;
    }
    showToast(isEdit ? "Project berhasil diperbarui." : "Project berhasil ditambahkan.");
    router.push(isEdit ? `/projects/${initialData.id}` : "/projects");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {!isEdit && (
        <Card>
          <CardContent className="space-y-3">
            <div>
              <p className="font-bold text-[15px] text-ink dark:text-slate-100">Isi otomatis dari RAB</p>
              <p className="mt-0.5 text-[13px] text-slate-500">
                Pilih file RAB (template Sucofindo). Nomor, nama, klien, manajer, nilai, dan periode project terisi otomatis. RAB tersimpan sebagai baseline saat project disimpan.
              </p>
              <RabTemplateLink className="mt-2" />
            </div>
            <label className="block cursor-pointer">
              <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-5 text-sm text-slate-500 transition-colors hover:border-accent hover:bg-accent/5 dark:border-slate-600">
                {rab ? <CheckCircle2 className="h-4 w-4 text-signal-active" /> : <FileSpreadsheet className="h-4 w-4 text-brand-blue" />}
                {rabBusy ? "Membaca RAB..." : rab && rabFile ? `${rabFile.name}: total RAB Rp ${Math.round(rab.operatingCost).toLocaleString("id-ID")}, margin ${rab.marginPct?.toLocaleString("id-ID") ?? "-"}%` : "Klik untuk memilih file RAB (.xlsx / .xlsm)"}
              </div>
              <input type="file" className="hidden" accept=".xlsx,.xlsm" onChange={handleRab} disabled={rabBusy} />
            </label>
            {rabError && <p className="text-xs text-signal-expired">{rabError}</p>}
            {rab && <p className="text-xs text-slate-500">Periksa kembali isian di bawah, lalu pilih kategori project.</p>}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="pr-number">Nomor project</Label>
              <Input id="pr-number" {...register("projectNumber")} error={errors.projectNumber?.message} placeholder="Contoh: PRJ-2026-001" />
            </div>
            <div>
              <Label htmlFor="pr-category">Kategori / portofolio</Label>
              <Select id="pr-category" {...register("categoryId")} error={errors.categoryId?.message}>
                <option value="">Pilih kategori</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="pr-name">Nama project</Label>
            <Input id="pr-name" {...register("projectName")} error={errors.projectName?.message} placeholder="Nama pekerjaan/kontrak" />
          </div>

          <div>
            <Label htmlFor="pr-client">Klien / pemberi kerja</Label>
            <Input id="pr-client" {...register("clientName")} error={errors.clientName?.message} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="pr-pic">PIC</Label>
              <Input id="pr-pic" {...register("pic")} error={errors.pic?.message} placeholder="Nama penanggung jawab" />
            </div>
            <div>
              <Label htmlFor="pr-picEmail">Email PIC</Label>
              <Input id="pr-picEmail" type="email" {...register("picEmail")} error={errors.picEmail?.message} />
              <p className="text-xs text-slate-400 mt-1">Pengingat project dikirim ke email ini.</p>
            </div>
          </div>

          <div>
            <Label htmlFor="pr-value">Nilai kontrak (Rp)</Label>
            <Input id="pr-value" type="number" step="any" {...register("contractValue")} error={errors.contractValue?.message} placeholder="0" readOnly={usePackages} className={usePackages ? "bg-slate-50 text-slate-500 dark:bg-slate-800" : undefined} />
            {usePackages && <p className="mt-1 text-xs text-slate-500">Nilai, tanggal mulai, dan target selesai dihitung dari paket pekerjaan. Ubah di tab Dokumen, Paket pekerjaan.</p>}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label htmlFor="pr-start">Tanggal mulai</Label>
              <Input id="pr-start" type="date" {...register("startDate")} error={errors.startDate?.message} readOnly={usePackages} className={usePackages ? "bg-slate-50 text-slate-500 dark:bg-slate-800" : undefined} />
            </div>
            <div>
              <Label htmlFor="pr-target">Target selesai</Label>
              <Input id="pr-target" type="date" {...register("targetEndDate")} error={errors.targetEndDate?.message} readOnly={usePackages} className={usePackages ? "bg-slate-50 text-slate-500 dark:bg-slate-800" : undefined} />
              <p className="text-xs text-slate-400 mt-1">Pengingat dihitung dari tanggal ini.</p>
            </div>
            <div>
              <Label htmlFor="pr-status">Status</Label>
              <Select id="pr-status" {...register("status")} error={errors.status?.message}>
                <option value="ONGOING">Berjalan</option>
                <option value="COMPLETED">Selesai</option>
                <option value="CANCELLED">Dibatalkan</option>
              </Select>
            </div>
          </div>

          {!usePackages && (
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-ink dark:text-slate-200">Cara memantau progres</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[
                  { v: false, title: "Lengkap", desc: "Jadwal kegiatan (Gantt) dan Kurva S. Untuk project berjalan berminggu-minggu atau berbulan-bulan." },
                  { v: true, title: "Sederhana", desc: "Tanpa Gantt dan Kurva S, cukup isi persen atau tandai selesai. Untuk jasa ritel atau pekerjaan 1 sampai beberapa hari." },
                ].map((o) => (
                  <label
                    key={o.title}
                    className={`flex cursor-pointer gap-2.5 rounded-lg border px-3.5 py-3 transition ${simpleTracking === o.v ? "border-accent bg-accent/5" : "border-line hover:border-accent/50 dark:border-slate-700"}`}
                  >
                    <input type="radio" name="pr-tracking" className="mt-1 accent-[var(--color-accent,#1E6FB8)]" checked={simpleTracking === o.v} onChange={() => setSimpleTracking(o.v)} />
                    <span>
                      <span className="block text-[13.5px] font-semibold text-ink dark:text-slate-100">{o.title}</span>
                      <span className="block text-[12.5px] text-slate-500">{o.desc}</span>
                    </span>
                  </label>
                ))}
              </div>
              {(() => {
                const s = watch("startDate");
                const t = watch("targetEndDate");
                const days = s && t ? Math.round((Date.parse(t) - Date.parse(s)) / 86400000) + 1 : null;
                return !simpleTracking && days !== null && days > 0 && days <= 7 ? (
                  <p className="mt-1.5 text-xs text-signal-soon">
                    Project ini hanya {days} hari. Mode Sederhana biasanya lebih praktis untuk pekerjaan sesingkat ini.{" "}
                    <button type="button" className="font-semibold underline" onClick={() => setSimpleTracking(true)}>
                      Pakai Sederhana
                    </button>
                  </p>
                ) : null;
              })()}
              {isEdit && <p className="mt-1 text-xs text-slate-400">Data kegiatan yang sudah ada tetap tersimpan bila beralih ke Sederhana, dan tampil lagi bila dikembalikan ke Lengkap.</p>}
            </fieldset>
          )}

          <div>
            <Label htmlFor="pr-actualEnd">Tanggal selesai aktual (opsional)</Label>
            <Input id="pr-actualEnd" type="date" {...register("actualEndDate")} error={errors.actualEndDate?.message} />
            <p className="text-xs text-slate-400 mt-1">Diisi saat pekerjaan benar-benar selesai.</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
            <div>
              <Label htmlFor="pr-province">Provinsi lokasi pekerjaan</Label>
              <Select id="pr-province" {...register("province")} error={errors.province?.message}>
                <option value="">Pilih provinsi</option>
                {PROVINCES.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </Select>
              <p className="mt-1 text-xs text-slate-400">Untuk peta lokasi project di dasbor.</p>
            </div>
            <div>
              <Label htmlFor="pr-lat">Lintang (opsional)</Label>
              <Input id="pr-lat" inputMode="decimal" {...register("latitude")} error={errors.latitude?.message} placeholder="-6.2088" />
            </div>
            <div>
              <Label htmlFor="pr-lon">Bujur (opsional)</Label>
              <Input id="pr-lon" inputMode="decimal" {...register("longitude")} error={errors.longitude?.message} placeholder="106.8456" />
              <p className="mt-1 text-xs text-slate-400">Salin dari Google Maps bila ingin titik yang tepat.</p>
            </div>
          </div>

          <div>
            <Label htmlFor="pr-desc">Deskripsi / lingkup pekerjaan</Label>
            <Textarea id="pr-desc" {...register("description")} error={errors.description?.message} rows={3} />
          </div>

          <div>
            <Label htmlFor="pr-notes">Catatan</Label>
            <Textarea id="pr-notes" {...register("notes")} error={errors.notes?.message} rows={2} />
          </div>

          <div>
            <Label>Dokumen kontrak</Label>
            <label className="cursor-pointer block">
              <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-5 text-sm text-slate-500 transition-colors hover:border-accent hover:bg-accent/5 dark:border-slate-600">
                {fileUrl && !uploading ? <FileText className="h-4 w-4 text-accent" /> : <UploadCloud className="h-4 w-4" />}
                {uploading ? "Mengunggah..." : fileName || "Klik untuk unggah PDF, JPG, atau PNG (maks. 20 MB)"}
              </div>
              <input type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png" onChange={handleFileChange} disabled={uploading} />
            </label>
            {uploading && (
              <div className="mt-2">
                <UploadProgressBar />
              </div>
            )}
            {uploadError && <p className="mt-1 text-xs text-signal-expired">{uploadError}</p>}
          </div>
        </CardContent>
      </Card>

      {serverError && (
        <Notice tone="danger">
          {serverError}
        </Notice>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Batal
        </Button>
        <Button type="submit" isLoading={isSubmitting} disabled={uploading}>
          <Save className="h-4 w-4" />
          {isEdit ? "Simpan perubahan" : "Simpan project"}
        </Button>
      </div>
    </form>
  );
}
