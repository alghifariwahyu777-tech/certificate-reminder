"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, ChevronDown, ChevronRight, Copy, Download, FileSpreadsheet, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { ExcelImportDialog } from "@/components/ui/ExcelImportDialog";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input, Label, Select } from "@/components/ui/Input";
import { Notice } from "@/components/ui/Notice";
import { SearchPopoverButton } from "@/components/ui/SearchPopoverButton";
import { useToast } from "@/components/ui/Toast";
import { EMPTY_FILE, FileLink, FileUploadField, FormError, SubTabs, fmtDate, todayInput, type FileValue } from "@/components/project/monitoring/shared";
import { Pill, idr } from "@/components/hr/ui";
import { cn } from "@/lib/utils";
import { DIVISIONS, divisionLabel, PTT_ACCOUNTS } from "@/lib/rbo-shared";
import { CostStats } from "@/components/project/cost/CostStats";
import { DivisionPicker, PrForm, ProcurementList, sortedProjects } from "@/components/project/cost/ProcurementView";
import { PerjabNotaImport } from "@/components/project/cost/PerjabNotaImport";
import { TYPE_LABEL, docTotal, fmtNum, parseRp } from "@/components/project/cost/shared";

export type DocType = "UMK" | "PR" | "VENDOR" | "PTT" | "SPPD";
const TYPE_HINT: Record<DocType, string> = {
  UMK: "Uang muka kerja: dibuka dulu, lalu diperjab dengan rincian nota (bisa diimpor dari rekap nota).",
  PR: "Pengadaan barang atau jasa: PR, tautkan ke RAB, PO, lalu BPG. Bisa diimpor dari tarikan ERP.",
  VENDOR: "Tagihan langsung dari vendor (BPUK vendor).",
  PTT: "Payroll PTT proyek per bulan: total per project, akun 4151 sampai 4153.",
  SPPD: "Perjalanan dinas pegawai per bulan, akun 4302.",
};
const ALLOWED: Partial<Record<DocType, string[]>> = { PTT: [...PTT_ACCOUNTS], SPPD: ["4302"] };

export type CostLine = {
  id?: string;
  projectId: string | null;
  projectName?: string | null;
  costCenter: string;
  accountCode: string;
  accountName?: string;
  amount: number;
  description: string | null;
  employeeId: string | null;
  employeeName?: string | null;
  itemCode?: string | null;
  itemCategory?: string | null;
  quantity?: number | null;
  uom?: string | null;
  unitPrice?: number | null;
  prAmount?: number | null;
  poNumber?: string | null;
  poDate?: string | null;
  poAmount?: number | null;
  vendor?: string | null;
  bpgNumber?: string | null;
  bpgDate?: string | null;
};
export type CostDoc = {
  id: string;
  type: DocType;
  number: string | null;
  docDate: string;
  period: string;
  vendor: string | null;
  amount: number | null;
  requester: string | null;
  status: string;
  settledAt: string | null;
  cancelReason: string | null;
  notes: string | null;
  division?: string | null;
  source?: string | null;
  unitName?: string | null;
  fileUrl: string | null;
  createdBy: string | null;
  createdAt?: string;
  lines: CostLine[];
};
type Opt = { id: string; name: string };
export type CostOptions = {
  projects: (Opt & { number: string; division?: string | null; client?: string })[];
  employees: (Opt & { type: string })[];
  accounts: { code: string; name: string; section: string; sectionName: string; isCost: boolean }[];
  centers: { code: string; name: string }[];
  umkMax: number;
  umkPerWeek: number;
};
type Options = CostOptions;
type View = "SEMUA" | DocType | "BATAL";

const total = docTotal;

/** Realisasi biaya operasi: dokumen UMK, PR, vendor, payroll PTT, dan SPPD (alur KOMPAS). */
export function CostDocuments({ docs, options, canManage }: { docs: CostDoc[]; options: Options; canManage: boolean }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [view, setView] = useState<View>("SEMUA");
  const [q, setQ] = useState("");
  const [division, setDivision] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<{ type: DocType; doc: CostDoc | null; settle?: boolean } | null>(null);
  const [cancel, setCancel] = useState<CostDoc | null>(null);
  const [pick, setPick] = useState(false);
  const [importing, setImporting] = useState<"GENERIC" | "ERP" | "NOTA" | null>(null);

  const openUmk = docs.filter((d) => d.type === "UMK" && d.status === "TERBUKA");
  const prToLink = docs.filter((d) => d.type === "PR" && d.status !== "BATAL" && d.lines.some((l) => !l.projectId || !l.accountCode));
  const scoped = useMemo(() => docs.filter((d) => !division || d.division === division), [docs, division]);
  const ofView = scoped.filter((d) => (view === "SEMUA" ? d.status !== "BATAL" : view === "BATAL" ? d.status === "BATAL" : d.type === view && d.status !== "BATAL"));

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return ofView.filter(
      (d) => !t || [d.number || "", d.vendor || "", d.requester || "", d.notes || "", d.period, ...d.lines.map((l) => `${l.projectName || ""} ${l.accountCode} ${l.description || ""} ${l.employeeName || ""} ${l.poNumber || ""} ${l.bpgNumber || ""} ${l.vendor || ""}`)].some((v) => v.toLowerCase().includes(t))
    );
  }, [ofView, q]);

  const newDoc = () => (view !== "SEMUA" && view !== "BATAL" ? setForm({ type: view, doc: null }) : setPick(true));
  async function restore(d: CostDoc) {
    const res = await fetch(`/api/cost-documents/${d.id}/restore`, { method: "POST" });
    const b = await res.json().catch(() => ({}));
    if (!res.ok) return showToast(b.message || "Gagal memulihkan.", "error");
    showToast("Dokumen dipulihkan; biayanya kembali dihitung.");
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <CostStats view={view} docs={scoped} all={docs} />

      <Card>
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 dark:border-slate-800">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <SubTabs<View>
              items={[
                { key: "SEMUA", label: "Semua" },
                ...(["UMK", "PR", "VENDOR", "PTT", "SPPD"] as DocType[]).map((t) => ({ key: t as View, label: TYPE_LABEL[t], badge: t === "UMK" ? openUmk.length : t === "PR" ? prToLink.length : undefined })),
                { key: "BATAL", label: "Dibatalkan" },
              ]}
              value={view}
              onChange={(v) => { setView(v); setOpen(null); }}
            />
            <div className="flex flex-1 flex-wrap items-center gap-2 lg:justify-end">
              <div className="w-full sm:w-44">
                <Select aria-label="Bidang" value={division} onChange={(e) => setDivision(e.target.value)}>
                  <option value="">Semua bidang</option>
                  {DIVISIONS.map((d) => <option key={d.code} value={d.code}>{d.label}</option>)}
                </Select>
              </div>
              <div className="w-full sm:w-60">
                <SearchPopoverButton value={q} onChange={setQ} label="Cari dokumen" placeholder={view === "PR" ? "Nomor PR, PO, BPG, vendor, barang" : "Nomor, vendor, project, akun"} />
              </div>
            </div>
          </div>
          {view !== "SEMUA" && view !== "BATAL" && <p className="text-[12.5px] text-slate-500">{TYPE_HINT[view]}</p>}
          {canManage && view !== "BATAL" && (
            <div className="flex flex-wrap items-center gap-2">
              {view === "UMK" && (
                <>
                  <Button variant="outline" onClick={() => setImporting("NOTA")}>
                    <FileSpreadsheet className="h-4 w-4" />
                    Impor rekap nota
                  </Button>
                  <a href="/api/cost-documents/perjab-nota/template" className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold text-accent hover:bg-accent/5">
                    <Download className="h-4 w-4" />
                    Template rekap nota
                  </a>
                </>
              )}
              {view === "PR" && (
                <>
                  <Button variant="outline" onClick={() => setImporting("ERP")}>
                    <FileSpreadsheet className="h-4 w-4" />
                    Impor tarikan ERP
                  </Button>
                </>
              )}
              {view !== "UMK" && view !== "PR" && (
                <Button variant="outline" onClick={() => setImporting("GENERIC")}>
                  <FileSpreadsheet className="h-4 w-4" />
                  Impor Excel
                </Button>
              )}
              <span className="hidden flex-1 sm:block" />
              <Button onClick={newDoc}>
                <Plus className="h-4 w-4" />
                {view === "UMK" ? "Buka UMK" : view === "PR" ? "Catat PR manual" : view === "PTT" ? "Catat payroll PTT" : view === "SEMUA" ? "Catat dokumen" : `Catat ${TYPE_LABEL[view]}`}
              </Button>
            </div>
          )}
          {importing === "GENERIC" && (
            <ExcelImportDialog
              title="Impor dokumen biaya dari Excel"
              intro="Untuk tagihan vendor, payroll PTT (total per project), SPPD, dan UMK lama. Satu baris untuk satu baris biaya; baris dengan jenis dan nomor dokumen yang sama digabung menjadi satu dokumen. Pengadaan diimpor dari tarikan ERP di tab PR, dan perjab UMK dari rekap nota di tab UMK."
              endpoint="/api/cost-documents/import"
              templateHref="/api/cost-documents/import/template"
              noun="dokumen"
              onClose={() => setImporting(null)}
            />
          )}
          {importing === "ERP" && (
            <ExcelImportDialog
              title="Impor tarikan ERP pengadaan"
              intro="Unggah berkas tarikan ERP Monitoring Realisasi Pengadaan apa adanya. Satu baris = satu item PR; baris tanpa nomor PR dicatat sebagai pembelian tanpa PR. Impor ulang memperbarui PO, BPG, dan vendor tanpa mengubah tautan project yang sudah dipilih. Item baru masuk ke daftar Perlu ditautkan RAB."
              endpoint="/api/cost-documents/procurement-import"
              templateHref="/api/cost-documents/procurement-import/template"
              noun="PR"
              onClose={() => setImporting(null)}
            />
          )}
          {importing === "NOTA" && <PerjabNotaImport onClose={() => setImporting(null)} />}
        </div>
        {view === "PR" ? (
          <ProcurementList docs={list} options={options} canManage={canManage} onCancel={setCancel} onEdit={(d) => setForm({ type: "PR", doc: d })} />
        ) : list.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-slate-500">
            {view === "BATAL" ? "Tidak ada dokumen yang dibatalkan." : q || division ? "Tidak ada dokumen yang cocok dengan pencarian atau bidang yang dipilih." : "Belum ada dokumen. Catat UMK, PR, tagihan vendor, payroll PTT, atau SPPD; biayanya otomatis masuk ke realisasi project."}
          </p>
        ) : (
          <ul className="divide-y divide-line dark:divide-slate-800">
            {list.map((d) => {
              const isOpen = open === d.id;
              const nProject = new Set(d.lines.filter((l) => l.projectId && l.costCenter !== "00").map((l) => l.projectId)).size;
              return (
                <li key={d.id}>
                  <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <button type="button" onClick={() => setOpen(isOpen ? null : d.id)} className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Rincian">
                      {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                    <div className="min-w-[14rem] flex-1">
                      <p className="flex flex-wrap items-center gap-1.5 font-semibold text-ink dark:text-slate-100">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{TYPE_LABEL[d.type]}</span>
                        <span>{d.number ? (d.type === "UMK" && d.status === "DIPERJAB" ? `P${d.number}` : d.number) : `Periode ${fmtPeriod(d.period)}`}</span>
                        {d.division && <Pill tone="accent">{divisionLabel(d.division)}</Pill>}
                      </p>
                      <p className="text-[12.5px] text-slate-500">
                        {[fmtDate(d.settledAt ?? d.docDate), d.vendor, d.requester, d.type === "PTT" ? `${nProject} project` : d.type === "PR" ? `${d.lines.length} item` : `${d.lines.length} baris`, d.type === "UMK" && d.status === "DIPERJAB" ? `UMK ${d.number}` : ""].filter(Boolean).join(", ")}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-ink dark:text-slate-100">{idr(d.type === "UMK" && d.status === "TERBUKA" ? d.amount : d.status === "BATAL" ? d.amount ?? d.lines.reduce((a, l) => a + (l.costCenter !== "00" ? l.amount : 0), 0) : total(d))}</p>
                      {d.type === "UMK" && d.status === "DIPERJAB" && d.amount !== null && Math.round(total(d)) !== Math.round(d.amount) && <p className="text-[11.5px] text-signal-soon">UMK {idr(d.amount)}</p>}
                    </div>
                    <Pill tone={d.status === "BATAL" ? "muted" : d.status === "TERBUKA" ? "warn" : "good"}>{d.status === "TERBUKA" ? "Belum diperjab" : d.status === "DIPERJAB" ? "Diperjab" : d.status === "BATAL" ? "Dibatalkan" : "Tercatat"}</Pill>
                    {canManage && d.status === "BATAL" && (
                      <Button size="sm" variant="outline" onClick={() => restore(d)}>
                        <RotateCcw className="h-3.5 w-3.5" />
                        Pulihkan
                      </Button>
                    )}
                    {canManage && d.status !== "BATAL" && (
                      <div className="flex items-center gap-1">
                        {d.type === "UMK" && d.status === "TERBUKA" ? (
                          <Button size="sm" onClick={() => setForm({ type: "UMK", doc: d, settle: true })}>
                            Perjab
                          </Button>
                        ) : (
                          <button type="button" aria-label="Ubah" onClick={() => setForm({ type: d.type, doc: d, settle: d.type === "UMK" })} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-accent dark:hover:bg-slate-800">
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        <button type="button" aria-label="Batalkan" onClick={() => setCancel(d)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-signal-expired dark:hover:bg-slate-800">
                          <Ban className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                  {isOpen && (
                    <div className="border-t border-line bg-slate-50/60 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/40">
                      {d.cancelReason && <p className="mb-2 text-[12.5px] text-signal-expired">Dibatalkan: {d.cancelReason}</p>}
                      {d.lines.length === 0 ? (
                        <p className="text-[13px] text-slate-500">Belum ada rincian biaya{d.type === "UMK" ? "; lengkapi lewat Perjab atau impor rekap nota." : "."}</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-[13px]">
                            <thead>
                              <tr className="text-left text-[12px] text-slate-500">
                                <th className="py-1 pr-3 font-medium">Project</th>
                                <th className="px-3 py-1 font-medium">Akun</th>
                                <th className="px-3 py-1 font-medium">{d.type === "PTT" ? "Sifat" : "Seg. 4"}</th>
                                <th className="px-3 py-1 font-medium">Keterangan</th>
                                <th className="py-1 pl-3 text-right font-medium">Nominal</th>
                              </tr>
                            </thead>
                            <tbody>
                              {d.lines.map((l, i) => (
                                <tr key={i} className="border-t border-line/60 dark:border-slate-800/60">
                                  <td className="py-1.5 pr-3">{l.projectId ? <Link href={`/projects/${l.projectId}#keuangan/biaya`} className="text-accent hover:underline">{l.projectName}</Link> : <span className="text-slate-400">-</span>}</td>
                                  <td className="px-3 py-1.5">
                                    {l.accountCode} <span className="text-slate-500">{l.accountName}</span>
                                  </td>
                                  <td className="px-3 py-1.5">{d.type === "PTT" ? (l.costCenter === "00" ? "Pengurang" : "Biaya") : l.costCenter}</td>
                                  <td className="px-3 py-1.5 text-slate-600 dark:text-slate-300">{[l.description, l.employeeName].filter(Boolean).join(", ") || "-"}</td>
                                  <td className={cn("py-1.5 pl-3 text-right", l.amount < 0 && "text-signal-expired")}>{idr(l.amount)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[12px] text-slate-500">
                        {d.notes && <span>Catatan: {d.notes}</span>}
                        {d.createdBy && <span>Dicatat oleh {d.createdBy}</span>}
                        <FileLink url={d.fileUrl} label="Bukti" />
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {pick && (
        <Modal isOpen onClose={() => setPick(false)} title="Jenis dokumen" maxWidth="max-w-md">
          <div className="space-y-2">
            {(["UMK", "PR", "VENDOR", "PTT", "SPPD"] as DocType[]).map((t) => (
              <button key={t} type="button" onClick={() => { setPick(false); setForm({ type: t, doc: null }); }} className="w-full rounded-lg border border-line px-4 py-3 text-left hover:border-accent hover:bg-accent/5 dark:border-slate-700">
                <p className="text-sm font-semibold text-ink dark:text-slate-100">{TYPE_LABEL[t]}</p>
                <p className="text-[12.5px] text-slate-500">{TYPE_HINT[t]}</p>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {form && form.type === "PR" && <PrForm doc={form.doc} options={options} onClose={() => setForm(null)} />}
      {form && form.type !== "PR" && <DocForm type={form.type} doc={form.doc} settle={!!form.settle} options={options} docs={docs} defaultDivision={division} onClose={() => setForm(null)} onSaved={() => router.refresh()} />}
      {cancel && <CancelForm doc={cancel} onClose={() => setCancel(null)} />}
    </div>
  );
}

const fmtPeriod = (p: string) => (/^\d{4}-\d{2}$/.test(p) ? new Date(`${p}-01T00:00:00Z`).toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }) : p);

function DocForm({ type, doc, settle, options, docs, defaultDivision, onClose, onSaved }: { type: DocType; doc: CostDoc | null; settle: boolean; options: Options; docs: CostDoc[]; defaultDivision: string; onClose: () => void; onSaved: () => void }) {
  const { showToast } = useToast();
  const opening = type === "UMK" && !settle;
  const [number, setNumber] = useState(doc?.number ?? "");
  const [date, setDate] = useState(settle && doc?.status === "TERBUKA" ? todayInput() : doc?.settledAt?.slice(0, 10) ?? doc?.docDate.slice(0, 10) ?? todayInput());
  const [period, setPeriod] = useState(doc?.period ?? todayInput().slice(0, 7));
  const [vendor, setVendor] = useState(doc?.vendor ?? "");
  const [amount, setAmount] = useState(doc?.amount != null ? String(doc.amount) : "");
  const [requester, setRequester] = useState(doc?.requester ?? "");
  const [notes, setNotes] = useState(doc?.notes ?? "");
  const [division, setDivision] = useState(doc?.division ?? (DIVISIONS.some((d) => d.code === defaultDivision && (d.code !== "KACAB" || type === "UMK" || type === "VENDOR")) ? defaultDivision : ""));
  const [override, setOverride] = useState(false);
  const ptt = type === "PTT";
  const [file, setFile] = useState<FileValue>(EMPTY_FILE);
  const allowed = ALLOWED[type];
  const blank = (): CostLine => ({ projectId: null, costCenter: "06", accountCode: allowed?.[0] ?? "", amount: 0, description: "", employeeId: null });
  const [lines, setLines] = useState<CostLine[]>(doc?.lines.length ? doc.lines : [blank()]);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [duplicates, setDuplicates] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const accounts = options.accounts.filter((a) => !allowed || allowed.includes(a.code) || !a.isCost);
  const sum = lines.reduce((s, l) => s + (Number(l.amount) || 0), 0);
  const setLine = (i: number, p: Partial<CostLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const projectOpts = sortedProjects(options, division);
  const pttCost = lines.filter((l) => l.costCenter !== "00").reduce((s, l) => s + (Number(l.amount) || 0), 0);
  const pttLess = lines.filter((l) => l.costCenter === "00").reduce((s, l) => s + (Number(l.amount) || 0), 0);
  const pttProjects = new Set(lines.filter((l) => l.projectId && l.costCenter !== "00").map((l) => l.projectId)).size;
  const lastPtt = ptt && !doc ? docs.filter((d) => d.type === "PTT" && d.status !== "BATAL").sort((a, b) => b.period.localeCompare(a.period))[0] : undefined;

  async function save(confirmDuplicates = false) {
    setError(null);
    setBusy(true);
    try {
      const body = {
        confirmDuplicates,
        type,
        stage: type === "UMK" ? (opening ? "OPEN" : "SETTLE") : undefined,
        number: number || null,
        docDate: date,
        period: type === "PTT" || type === "SPPD" ? period : null,
        division: division || null,
        vendor: vendor || null,
        amount: amount ? Number(amount.replace(/\./g, "")) : null,
        requester: requester || null,
        notes: notes || null,
        override,
        ...(file.fileUrl ? file : {}),
        lines: opening ? [] : lines.filter((l) => l.accountCode || l.amount).map((l) => ({ projectId: l.projectId || null, costCenter: l.costCenter, accountCode: l.accountCode.slice(0, 4), amount: ptt && l.costCenter === "00" ? -Math.abs(Number(l.amount) || 0) : Number(l.amount) || 0, description: l.description || null, employeeId: ptt ? null : l.employeeId || null })),
      };
      const res = await fetch(doc ? `/api/cost-documents/${doc.id}` : "/api/cost-documents", { method: doc ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const b = await res.json().catch(() => ({}));
      if (res.status === 409 && b.duplicates) return setDuplicates(b.duplicates);
      if (!res.ok) return setError(b.message || "Gagal menyimpan.");
      setDuplicates([]);
      onSaved();
      if (b.warnings?.length) {
        setWarnings(b.warnings);
        showToast("Dokumen disimpan dengan catatan.");
      } else {
        showToast(opening ? "UMK dibuka." : "Dokumen disimpan; biaya masuk ke realisasi project.");
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal isOpen onClose={onClose} title={opening ? (doc ? "Ubah UMK" : "Buka UMK") : type === "UMK" ? `Perjab UMK ${doc?.number ?? ""}` : `${doc ? "Ubah" : "Catat"} ${TYPE_LABEL[type]}`} maxWidth={ptt ? "max-w-5xl" : "max-w-4xl"}>
      <div className="space-y-4">
        <p className="text-[13px] text-slate-500">{TYPE_HINT[type]}</p>
        {!(type === "UMK" && settle) && <DivisionPicker type={type} value={division} onChange={setDivision} />}
        <div className="grid gap-3 sm:grid-cols-4">
          {type !== "PTT" && type !== "SPPD" && !(type === "UMK" && settle) && (
            <div>
              <Label htmlFor="cd-no">{type === "UMK" ? "Nomor UMK" : "Nomor bukti"}</Label>
              <Input id="cd-no" value={number} onChange={(e) => setNumber(e.target.value)} />
            </div>
          )}
          {(type === "PTT" || type === "SPPD") && (
            <div>
              <Label htmlFor="cd-per">Periode bulan</Label>
              <Input id="cd-per" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
            </div>
          )}
          <div>
            <Label htmlFor="cd-date">{type === "UMK" && settle ? "Tanggal perjab" : ptt ? "Tanggal dicatat" : "Tanggal"}</Label>
            <Input id="cd-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          {type === "VENDOR" && (
            <div className="sm:col-span-2">
              <Label htmlFor="cd-vendor">Vendor</Label>
              <Input id="cd-vendor" value={vendor} onChange={(e) => setVendor(e.target.value)} />
            </div>
          )}
          {ptt && (
            <div className="sm:col-span-2">
              <Label htmlFor="cd-notes-top">Keterangan</Label>
              <Input id="cd-notes-top" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opsional, mis. payroll PTT proyek bulan berjalan" />
            </div>
          )}
          {opening && (
            <>
              <div>
                <Label htmlFor="cd-req">Pemohon (Kabid / PIC)</Label>
                <Input id="cd-req" value={requester} onChange={(e) => setRequester(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="cd-amt">Nilai UMK (Rp)</Label>
                <Input id="cd-amt" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
                <p className="mt-1 text-[11.5px] text-slate-500">Maks. {idr(options.umkMax)}, {options.umkPerWeek} UMK per pemohon per minggu.</p>
              </div>
            </>
          )}
        </div>

        {type === "UMK" && settle && doc && (
          <Notice tone="info">
            UMK {doc.number}, pemohon {doc.requester}, nilai {idr(doc.amount)}. Isi rincian biaya per project. Sisa dana dikembalikan dengan baris segmen 4 = 00, akun 0651. Banyak nota sekaligus lebih cepat lewat Impor rekap nota.
          </Notice>
        )}

        {!opening && ptt && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-[13.5px] font-semibold text-ink dark:text-slate-100">Rincian payroll per project</p>
                <p className="text-[12px] text-slate-500">Satu baris = satu project. Nominal adalah total payroll seluruh PTT di project itu untuk bulan ini, bukan per pegawai.</p>
              </div>
              {lastPtt && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setLines(lastPtt.lines.map((l) => ({ projectId: l.projectId, costCenter: l.costCenter, accountCode: l.accountCode, amount: Math.abs(l.amount), description: l.description, employeeId: null })))}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Salin dari {fmtPeriod(lastPtt.period)}
                </Button>
              )}
            </div>
            <div className="overflow-x-auto rounded-lg border border-line dark:border-slate-800">
              <table className="m-cards w-full min-w-[820px] text-[13px]">
                <thead>
                  <tr className="th-row">
                    <th className="w-8 py-2 pl-3 pr-1 font-semibold">#</th>
                    <th className="px-2 py-2 font-semibold">Proyek (RAB)</th>
                    <th className="px-2 py-2 font-semibold">Segmen 5 (akun)</th>
                    <th className="px-2 py-2 text-right font-semibold">Nominal (Rp)</th>
                    <th className="px-2 py-2 font-semibold">Sifat</th>
                    <th className="px-2 py-2 font-semibold">Keterangan</th>
                    <th className="py-2 pl-2 pr-3" />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={i} className="border-t border-line/70 dark:border-slate-800/60">
                      <td className="py-1.5 pl-3 pr-1 text-slate-400">{i + 1}</td>
                      <td className="px-2 py-1.5">
                        <Select aria-label="Proyek" value={l.projectId ?? ""} onChange={(e) => setLine(i, { projectId: e.target.value || null })}>
                          <option value="">{l.costCenter === "00" ? "Tidak wajib" : "Pilih proyek"}</option>
                          {projectOpts}
                        </Select>
                      </td>
                      <td className="px-2 py-1.5">
                        <Select aria-label="Segmen 5" value={l.accountCode} onChange={(e) => setLine(i, { accountCode: e.target.value })}>
                          {PTT_ACCOUNTS.map((c) => (
                            <option key={c} value={c}>
                              {c} {options.accounts.find((a) => a.code === c)?.name ?? ""}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="px-2 py-1.5">
                        <Input aria-label="Nominal" inputMode="numeric" className="w-36 text-right" value={fmtNum(Math.abs(l.amount))} onChange={(e) => setLine(i, { amount: Math.abs(parseRp(e.target.value)) })} />
                      </td>
                      <td className="px-2 py-1.5">
                        <div className="w-28">
                          <Select aria-label="Sifat" value={l.costCenter === "00" ? "00" : "06"} onChange={(e) => setLine(i, { costCenter: e.target.value })}>
                            <option value="06">Biaya</option>
                            <option value="00">Pengurang</option>
                          </Select>
                        </div>
                      </td>
                      <td className="px-2 py-1.5">
                        <Input aria-label="Keterangan" value={l.description ?? ""} onChange={(e) => setLine(i, { description: e.target.value })} />
                      </td>
                      <td className="py-1.5 pl-2 pr-3">
                        <button type="button" aria-label="Hapus baris" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : [blank()]))} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-signal-expired dark:hover:bg-slate-800">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button type="button" onClick={() => setLines((ls) => [...ls, { ...blank(), accountCode: ls[ls.length - 1]?.accountCode || "4151" }])} className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent hover:underline">
              <Plus className="h-3.5 w-3.5" />
              Tambah proyek
            </button>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-lg border border-line px-3 py-2 dark:border-slate-800">
                <p className="text-[12px] text-slate-500">Jumlah proyek</p>
                <p className="text-lg font-semibold text-ink dark:text-slate-100">{pttProjects}</p>
              </div>
              <div className="rounded-lg border border-line px-3 py-2 dark:border-slate-800">
                <p className="text-[12px] text-slate-500">Pengurang (tidak masuk biaya project)</p>
                <p className="text-lg font-semibold text-ink dark:text-slate-100">{idr(Math.abs(pttLess))}</p>
              </div>
              <div className="rounded-lg border border-accent/40 bg-accent/5 px-3 py-2">
                <p className="text-[12px] text-slate-500">Total payroll PTT</p>
                <p className="text-lg font-semibold text-accent">{idr(pttCost)}</p>
              </div>
            </div>
          </div>
        )}

        {!opening && !ptt && (
          <div className="space-y-2">
            <div className="overflow-x-auto rounded-lg border border-line dark:border-slate-800">
              <table className="m-cards w-full min-w-[760px] text-[13px]">
                <thead>
                  <tr className="th-row">
                    <th className="py-2 pl-3 pr-2 font-semibold">Project</th>
                    <th className="px-2 py-2 font-semibold">Akun</th>
                    <th className="px-2 py-2 font-semibold">Seg. 4</th>
                    {type === "SPPD" && <th className="px-2 py-2 font-semibold">Pegawai</th>}
                    <th className="px-2 py-2 font-semibold">Keterangan</th>
                    <th className="px-2 py-2 text-right font-semibold">Nominal (Rp)</th>
                    <th className="py-2 pl-2 pr-3" />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={i} className="border-t border-line/70 dark:border-slate-800/60">
                      <td className="py-1.5 pl-3 pr-2">
                        <Select aria-label="Project" value={l.projectId ?? ""} onChange={(e) => setLine(i, { projectId: e.target.value || null })} disabled={l.costCenter === "00"}>
                          <option value="">{l.costCenter === "00" ? "Tidak perlu" : "Pilih project"}</option>
                          {projectOpts}
                        </Select>
                      </td>
                      <td className="px-2 py-1.5">
                        <Input aria-label="Akun" list="cd-accounts" value={l.accountCode} onChange={(e) => setLine(i, { accountCode: e.target.value.trim().slice(0, 4) })} placeholder="4302" className="w-28" />
                        <p className="mt-0.5 max-w-[11rem] truncate text-[11px] text-slate-500">{options.accounts.find((a) => a.code === l.accountCode)?.name ?? ""}</p>
                      </td>
                      <td className="px-2 py-1.5">
                        <div className="w-24">
                          <Select aria-label="Segmen 4" value={l.costCenter} onChange={(e) => setLine(i, { costCenter: e.target.value, ...(e.target.value === "00" ? { projectId: null } : {}) })}>
                            {options.centers.map((c) => (
                              <option key={c.code} value={c.code} title={c.name}>
                                {c.code}
                              </option>
                            ))}
                          </Select>
                        </div>
                      </td>
                      {type === "SPPD" && (
                        <td className="px-2 py-1.5">
                          <Select aria-label="Pegawai" value={l.employeeId ?? ""} onChange={(e) => setLine(i, { employeeId: e.target.value || null })}>
                            <option value="">Pilih</option>
                            {options.employees.map((e) => (
                              <option key={e.id} value={e.id}>
                                {e.name}
                              </option>
                            ))}
                          </Select>
                        </td>
                      )}
                      <td className="px-2 py-1.5">
                        <Input aria-label="Keterangan" value={l.description ?? ""} onChange={(e) => setLine(i, { description: e.target.value })} />
                      </td>
                      <td className="px-2 py-1.5">
                        <Input aria-label="Nominal" inputMode="numeric" className="w-36 text-right" value={l.amount ? String(l.amount) : ""} onChange={(e) => setLine(i, { amount: Number(e.target.value.replace(/[^\d-]/g, "")) || 0 })} />
                      </td>
                      <td className="py-1.5 pl-2 pr-3">
                        <button type="button" aria-label="Hapus baris" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : [blank()]))} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-signal-expired dark:hover:bg-slate-800">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <datalist id="cd-accounts">
              {accounts.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.code} {a.name}
                </option>
              ))}
            </datalist>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={() => setLines((ls) => [...ls, { ...blank(), projectId: ls[ls.length - 1]?.projectId ?? null }])} className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent hover:underline">
                <Plus className="h-3.5 w-3.5" />
                Tambah baris
              </button>
              <p className="text-[13px] text-slate-600 dark:text-slate-300">
                Total <b className="text-ink dark:text-slate-100">{idr(sum)}</b>
                {type === "UMK" && doc?.amount != null && <span className="text-slate-500"> dari UMK {idr(doc.amount)}</span>}
              </p>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {!ptt && (
            <div>
              <Label htmlFor="cd-notes">Catatan</Label>
              <Input id="cd-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          )}
          <FileUploadField value={file} onChange={setFile} label="Bukti (opsional)" folder="projects" />
        </div>
        {opening && !doc && (
          <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input type="checkbox" className="rounded border-slate-300" checked={override} onChange={(e) => setOverride(e.target.checked)} />
            Abaikan aturan UMK (khusus Keuangan atau Admin)
          </label>
        )}
        {warnings.length > 0 && (
          <Notice tone="warning">
            <div>
              <p className="font-semibold">Dokumen tersimpan, dengan catatan:</p>
              <ul className="mt-1 list-disc pl-5">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          </Notice>
        )}
        {duplicates.length > 0 && (
          <Notice tone="warning">
            <div>
              <p className="font-semibold">Biaya ini kemungkinan sudah tercatat di realisasi project:</p>
              <ul className="mt-1 list-disc pl-5">
                {duplicates.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
              <p className="mt-1">Periksa dulu agar biaya tidak terhitung dua kali. Bila memang berbeda, pilih Tetap simpan.</p>
            </div>
          </Notice>
        )}
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            {warnings.length ? "Tutup" : "Batal"}
          </Button>
          {duplicates.length > 0 && !warnings.length && (
            <Button variant="outline" isLoading={busy} onClick={() => save(true)}>
              Tetap simpan
            </Button>
          )}
          {!warnings.length && !duplicates.length && (
            <Button isLoading={busy} onClick={() => save()}>
              {opening ? "Buka UMK" : type === "UMK" ? "Simpan perjab" : "Simpan"}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

function CancelForm({ doc, onClose }: { doc: CostDoc; onClose: () => void }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const res = await fetch(`/api/cost-documents/${doc.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }) });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) return setError(b.message || "Gagal membatalkan.");
      showToast("Dokumen dibatalkan; biayanya dikeluarkan dari realisasi project.");
      router.refresh();
      onClose();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal isOpen onClose={onClose} title="Batalkan dokumen" maxWidth="max-w-md">
      <div className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {TYPE_LABEL[doc.type]} {doc.number || doc.period} dibatalkan dan biayanya dikeluarkan dari realisasi project. Dokumen tetap tersimpan di tab Dibatalkan.
        </p>
        <div>
          <Label htmlFor="cc-r">Alasan pembatalan</Label>
          <Input id="cc-r" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Kembali
          </Button>
          <Button variant="danger" isLoading={busy} onClick={save}>
            Batalkan dokumen
          </Button>
        </div>
      </div>
    </Modal>
  );
}
