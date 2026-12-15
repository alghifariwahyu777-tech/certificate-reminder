"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, RotateCcw, ShoppingCart, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input, Label, Select } from "@/components/ui/Input";
import { Notice } from "@/components/ui/Notice";
import { useToast } from "@/components/ui/Toast";
import { FormError, fmtDate, todayInput } from "@/components/project/monitoring/shared";
import { Pill, idr, type BadgeTone } from "@/components/hr/ui";
import { cn } from "@/lib/utils";
import { divisionLabel, divisionsFor, isFinal, isLinked, isNoPr, noPrNumber, procNext, procSteps, procSummary, type ProcSummary } from "@/lib/rbo-shared";
import type { CostDoc, CostLine, CostOptions } from "@/components/project/CostDocuments";
import { fmtNum, parseRp, procItem, procItems } from "@/components/project/cost/shared";

type Filter = "LINK" | "BPG" | "ALL";
const PAGE = 40;
const TONE: Record<string, BadgeTone> = { warn: "warn", info: "accent", good: "good", muted: "muted" };

/** Alur PR > RAB > PO > BPG dalam empat langkah (sumber: KOMPAS prFlow). */
export function FlowSteps({ s, date, big }: { s: ProcSummary; date: string; big?: boolean }) {
  const steps = procSteps(s, fmtDate(date));
  return (
    <ol className={cn("flex items-start", big ? "gap-1" : "gap-0.5")} aria-label="Alur pengadaan">
      {steps.map((st, i) => (
        <li key={st.key} className="flex min-w-0 flex-1 items-start">
          <div className="flex min-w-0 flex-1 flex-col items-center text-center">
            <span
              className={cn(
                "grid place-items-center rounded-full border text-[11px] font-bold",
                big ? "h-7 w-7" : "h-5 w-5",
                st.state === "done" && "border-signal-active bg-signal-active text-white",
                st.state === "part" && "border-signal-soon bg-signal-soonBg text-signal-soon dark:bg-signal-soon/15",
                st.state === "todo" && "border-slate-300 bg-white text-slate-300 dark:border-slate-600 dark:bg-slate-900"
              )}
            >
              {st.state === "done" ? <Check className={big ? "h-4 w-4" : "h-3 w-3"} strokeWidth={3} /> : st.state === "part" ? "•" : ""}
            </span>
            <span className={cn("mt-0.5 font-semibold text-ink dark:text-slate-200", big ? "text-[12.5px]" : "text-[11px]")}>{st.label}</span>
            <span className={cn("truncate text-slate-500", big ? "text-[11.5px]" : "text-[10.5px]")}>{st.note || (st.state === "done" ? "selesai" : "belum")}</span>
          </div>
          {i < steps.length - 1 && <span className={cn("mt-2.5 h-px flex-1 min-w-2", steps[i + 1].state !== "todo" ? "bg-signal-active" : "bg-slate-300 dark:bg-slate-700", big && "mt-3.5")} />}
        </li>
      ))}
    </ol>
  );
}

export function ProcurementList({ docs, options, canManage, onCancel, onEdit }: { docs: CostDoc[]; options: CostOptions; canManage: boolean; onCancel: (d: CostDoc) => void; onEdit: (d: CostDoc) => void }) {
  const [filter, setFilter] = useState<Filter>("ALL");
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const rows = useMemo(() => docs.map((d) => ({ d, s: procSummary(procItems(d)) })), [docs]);
  const nLink = rows.filter((r) => r.d.status !== "BATAL" && r.s.linked < r.s.items).length;
  const nBpg = rows.filter((r) => r.d.status !== "BATAL" && r.s.final < r.s.items).length;
  const list = rows.filter((r) => filter === "ALL" || (filter === "LINK" ? r.s.linked < r.s.items : r.s.final < r.s.items));
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const p = Math.min(page, pages - 1);
  const view = list.slice(p * PAGE, p * PAGE + PAGE);
  const open = docs.find((d) => d.id === openId) ?? null;
  const projName = (id: string) => options.projects.find((x) => x.id === id)?.number ?? "project lain";

  const chip = (k: Filter, label: string, n: number | null) => (
    <button
      key={k}
      type="button"
      onClick={() => { setFilter(k); setPage(0); }}
      className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-semibold", filter === k ? "border-accent bg-accent/10 text-accent" : "border-line text-slate-600 hover:border-accent dark:border-slate-700 dark:text-slate-300")}
    >
      {label}
      {n !== null && <span className={cn("rounded-full px-1.5 text-[10.5px]", k === "LINK" && n ? "bg-signal-soon text-white" : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-200")}>{n}</span>}
    </button>
  );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5 dark:border-slate-800">
        {chip("LINK", "Perlu ditautkan RAB", nLink)}
        {chip("BPG", "Menunggu BPG", nBpg)}
        {chip("ALL", "Semua PR", rows.length)}
        <span className="ml-auto hidden text-[12px] text-slate-500 md:inline">Klik satu PR untuk menautkan RAB, mengisi PO, dan BPG</span>
      </div>
      {view.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-5 py-12 text-center text-sm text-slate-500">
          <ShoppingCart className="h-6 w-6 text-slate-400" />
          {docs.length === 0 ? "Belum ada data pengadaan. Impor tarikan ERP (Monitoring Realisasi Pengadaan) atau catat PR manual, lalu tautkan tiap PR ke project (RAB)." : filter === "LINK" ? "Semua PR sudah ditautkan ke RAB." : filter === "BPG" ? "Tidak ada PR yang menunggu BPG." : "Tidak ada PR yang cocok."}
        </div>
      ) : (
        <ul className="divide-y divide-line dark:divide-slate-800">
          {view.map(({ d, s }) => {
            const nx = procNext(s, d.status === "BATAL");
            const projects = Array.from(new Set(d.lines.map((l) => l.projectId).filter((x): x is string => !!x)));
            return (
              <li key={d.id}>
                <button type="button" onClick={() => setOpenId(d.id)} className="grid w-full gap-3 px-4 py-3 text-left hover:bg-slate-50 md:grid-cols-[minmax(0,1.3fr)_minmax(15rem,1fr)_auto] md:items-center dark:hover:bg-slate-900/50">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 font-semibold text-ink dark:text-slate-100">
                      <span className="font-mono text-[13.5px]">{d.number}</span>
                      {isNoPr(d.number) && <Pill tone="muted">Tanpa PR</Pill>}
                      {d.division && <Pill tone="accent">{divisionLabel(d.division)}</Pill>}
                      {d.source === "ERP" && <span className="text-[11px] font-medium text-slate-400">ERP</span>}
                    </p>
                    <p className="text-[12.5px] text-slate-500">{[fmtDate(d.docDate), d.requester, `${s.items} item`].filter(Boolean).join(", ")}</p>
                    <p className="truncate text-[12.5px] text-slate-500">
                      RAB: {projects.length ? `${projName(projects[0])}${projects.length > 1 ? ` dan ${projects.length - 1} project lain` : ""}` : <span className="text-signal-soon">belum ditautkan</span>}
                      {projects.length > 0 && s.linked < s.items && <span className="text-signal-soon"> (sebagian)</span>}
                    </p>
                  </div>
                  <FlowSteps s={s} date={d.docDate} />
                  <div className="flex items-center justify-between gap-3 md:flex-col md:items-end md:justify-center">
                    <div className="text-left md:text-right">
                      <p className="text-[12px] text-slate-500">{isNoPr(d.number) ? "Tanpa PR" : `PR ${idr(s.prTotal)}`}</p>
                      <p className="font-semibold text-ink dark:text-slate-100">{s.poTotal ? `PO ${idr(s.poTotal)}` : <span className="text-slate-400">PO belum ada</span>}</p>
                    </div>
                    <Pill tone={TONE[nx.tone]}>{nx.label}</Pill>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {list.length > PAGE && (
        <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-[12.5px] text-slate-500 dark:border-slate-800">
          <span>{list.length} PR, halaman {p + 1} dari {pages}</span>
          <span className="flex gap-2">
            {p > 0 && <Button size="sm" variant="outline" onClick={() => setPage(p - 1)}>Sebelumnya</Button>}
            {p < pages - 1 && <Button size="sm" variant="outline" onClick={() => setPage(p + 1)}>Berikutnya</Button>}
          </span>
        </div>
      )}
      {open && <ProcurementDetail doc={open} options={options} canManage={canManage} onClose={() => setOpenId(null)} onCancel={() => { setOpenId(null); onCancel(open); }} onEdit={() => { setOpenId(null); onEdit(open); }} />}
    </div>
  );
}

type Edit = { projectId: string; accountCode: string; poNumber: string; poAmount: string; vendor: string; bpgNumber: string; bpgDate: string };
const editOf = (l: CostLine): Edit => ({ projectId: l.projectId ?? "", accountCode: l.accountCode ?? "", poNumber: l.poNumber ?? "", poAmount: fmtNum(l.poAmount), vendor: l.vendor ?? "", bpgNumber: l.bpgNumber ?? "", bpgDate: l.bpgDate?.slice(0, 10) ?? "" });

/** Detail satu PR: tautan RAB dan akun, PO, dan BPG per item, dengan pengisian cepat (sumber: KOMPAS pgDetail). */
function ProcurementDetail({ doc, options, canManage, onClose, onCancel, onEdit }: { doc: CostDoc; options: CostOptions; canManage: boolean; onClose: () => void; onCancel: () => void; onEdit: () => void }) {
  const router = useRouter();
  const { showToast } = useToast();
  const dead = doc.status === "BATAL";
  const ro = dead || !canManage;
  const [edits, setEdits] = useState<Record<string, Edit>>(() => Object.fromEntries(doc.lines.map((l) => [l.id!, editOf(l)])));
  const [allProject, setAllProject] = useState("");
  const [allPo, setAllPo] = useState("");
  const [allBpg, setAllBpg] = useState("");
  const [allBpgDate, setAllBpgDate] = useState(todayInput());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (id: string, p: Partial<Edit>) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...p } }));
  const live = doc.lines.map((l) => ({ ...procItem(l), ...(edits[l.id!] ? { projectId: edits[l.id!].projectId || null, accountCode: edits[l.id!].accountCode || null, poNumber: edits[l.id!].poNumber || null, poAmount: parseRp(edits[l.id!].poAmount), bpgNumber: edits[l.id!].bpgNumber || null } : {}) }));
  const s = procSummary(live);
  const costAccounts = options.accounts.filter((a) => a.isCost);
  const projectOpts = sortedProjects(options, doc.division);

  async function save() {
    setError(null);
    const patches = doc.lines
      .map((l) => {
        const e = edits[l.id!];
        const o = editOf(l);
        if (JSON.stringify(e) === JSON.stringify(o)) return null;
        return { id: l.id!, projectId: e.projectId || null, accountCode: e.accountCode.trim() || null, poNumber: e.poNumber.trim() || null, poAmount: parseRp(e.poAmount) || null, vendor: e.vendor.trim() || null, bpgNumber: e.bpgNumber.trim() || null, bpgDate: e.bpgDate || null };
      })
      .filter(Boolean);
    if (!patches.length) return onClose();
    setBusy(true);
    try {
      const res = await fetch(`/api/cost-documents/${doc.id}/procurement`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ patches }) });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) return setError(b.message || "Gagal menyimpan.");
      showToast(`${b.changed ?? patches.length} item diperbarui; biaya project dihitung ulang.`);
      router.refresh();
      onClose();
    } finally {
      setBusy(false);
    }
  }
  async function restore() {
    setBusy(true);
    try {
      const res = await fetch(`/api/cost-documents/${doc.id}/restore`, { method: "POST" });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) return setError(b.message || "Gagal memulihkan.");
      showToast("PR dipulihkan; biayanya kembali dihitung.");
      router.refresh();
      onClose();
    } finally {
      setBusy(false);
    }
  }
  const fillProject = () => { if (!allProject) return; setEdits((e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, { ...v, projectId: allProject }]))); };
  const fillPo = () => {
    if (!allPo.trim()) return;
    let n = 0;
    setEdits((e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v.poNumber ? v : (n++, { ...v, poNumber: allPo.trim() })])));
    showToast(n ? `${n} item diisi nomor PO.` : "Semua item sudah punya nomor PO.");
  };
  const fillBpg = () => {
    if (!allBpg.trim() || !allBpgDate) return setError("Isi nomor BPG dan tanggalnya dulu.");
    let n = 0;
    let skip = 0;
    setEdits((e) => Object.fromEntries(Object.entries(e).map(([k, v]) => {
      if (v.bpgNumber) return [k, v];
      if (!(parseRp(v.poAmount) > 0)) { skip++; return [k, v]; }
      n++;
      return [k, { ...v, bpgNumber: allBpg.trim(), bpgDate: allBpgDate }];
    })));
    setError(null);
    showToast(`${n} item diisi BPG${skip ? `, ${skip} item dilewati karena nilai PO belum diisi` : ""}.`);
  };

  return (
    <Modal isOpen onClose={onClose} title={`Pengadaan ${doc.number ?? ""}`} maxWidth="max-w-6xl">
      <div className="space-y-4">
        <div className="grid gap-4 rounded-lg border border-line p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] dark:border-slate-800">
          <div className="min-w-0 space-y-1">
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-mono font-semibold text-ink dark:text-slate-100">{doc.number}</span>
              {dead ? <Pill tone="muted">Dibatalkan</Pill> : <Pill tone={TONE[procNext(s, false).tone]}>{procNext(s, false).label}</Pill>}
              {doc.division && <Pill tone="accent">{divisionLabel(doc.division)}</Pill>}
            </p>
            <p className="text-[12.5px] text-slate-500">{[fmtDate(doc.docDate), doc.requester, doc.unitName, doc.source === "ERP" ? "dari tarikan ERP" : "dicatat manual"].filter(Boolean).join(", ")}</p>
            <div className="flex flex-wrap gap-x-5 gap-y-1 pt-1 text-[13px]">
              <span>Nilai PR <b className="text-ink dark:text-slate-100">{idr(s.prTotal)}</b></span>
              <span>Nilai PO <b className="text-ink dark:text-slate-100">{idr(s.poTotal)}</b></span>
              <span>Diakui <b className="text-accent">{idr(s.recognized)}</b></span>
            </div>
            {(s.over > 0 || s.back > 0) && <p className="text-[12px] text-slate-500">{s.over > 0 ? `PO melebihi PR ${idr(s.over)} (ditahan di nilai PR). ` : ""}{s.back > 0 ? `PO di bawah PR ${idr(s.back)}, kembali menjadi saldo anggaran.` : ""}</p>}
          </div>
          {!dead && <FlowSteps s={s} date={doc.docDate} big />}
        </div>
        {dead && <Notice tone="warning">PR ini dibatalkan{doc.cancelReason ? `: ${doc.cancelReason}` : ""}. Biayanya tidak dihitung di project manapun.</Notice>}

        {!ro && (
          <div className="grid gap-3 rounded-lg bg-slate-50 p-3 lg:grid-cols-[1fr_1fr_1.3fr] dark:bg-slate-900/50">
            <div>
              <Label htmlFor="pq-p">1. Tautkan semua item ke project (RAB)</Label>
              <div className="flex gap-2">
                <Select id="pq-p" value={allProject} onChange={(e) => setAllProject(e.target.value)}>
                  <option value="">Pilih project</option>
                  {projectOpts}
                </Select>
                <Button variant="outline" onClick={fillProject}>Terapkan</Button>
              </div>
            </div>
            <div>
              <Label htmlFor="pq-po">2. Nomor PO untuk item yang masih kosong</Label>
              <div className="flex gap-2">
                <Input id="pq-po" value={allPo} onChange={(e) => setAllPo(e.target.value)} placeholder="Nomor PO" />
                <Button variant="outline" onClick={fillPo}>Terapkan</Button>
              </div>
            </div>
            <div>
              <Label htmlFor="pq-b">3. BPG untuk item yang sudah ada nilai PO</Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] [&>button]:col-span-2 sm:[&>button]:col-span-1">
                <Input id="pq-b" value={allBpg} onChange={(e) => setAllBpg(e.target.value)} placeholder="Nomor BPG" />
                <Input aria-label="Tanggal BPG" type="date" value={allBpgDate} onChange={(e) => setAllBpgDate(e.target.value)} />
                <Button variant="outline" onClick={fillBpg}>Terapkan</Button>
              </div>
            </div>
          </div>
        )}

        <div className="overflow-auto rounded-lg border sm:max-h-[52vh] border-line dark:border-slate-800">
          <table className="m-cards w-full min-w-[980px] text-[13px]">
            <thead className="sticky top-0 z-[1] bg-white dark:bg-slate-950">
              <tr className="th-row text-left">
                <th className="py-2 pl-3 pr-2 font-semibold">Barang / jasa</th>
                <th className="px-2 py-2 text-right font-semibold">Nilai PR</th>
                <th className="px-2 py-2 font-semibold">Project (RAB) dan akun</th>
                <th className="px-2 py-2 font-semibold">PO</th>
                <th className="py-2 pl-2 pr-3 font-semibold">BPG (penerimaan)</th>
              </tr>
            </thead>
            <tbody>
              {doc.lines.map((l, i) => {
                const e = edits[l.id!];
                const it = live[i];
                const acc = options.accounts.find((a) => a.code === e.accountCode);
                const st = isFinal(it) ? { t: "BPG", tone: "good" as const } : it.poNumber ? { t: "Menunggu BPG", tone: "warn" as const } : { t: "Belum PO", tone: "muted" as const };
                return (
                  <tr key={l.id} className="border-t border-line/70 align-top dark:border-slate-800/60">
                    <td className="py-2 pl-3 pr-2">
                      <p className="font-semibold text-ink dark:text-slate-100">{l.description}</p>
                      <p className="text-[11.5px] text-slate-500">{[l.itemCategory, l.itemCode, l.quantity ? `${fmtNum(l.quantity)} ${l.uom ?? ""}`.trim() : ""].filter(Boolean).join(", ")}</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <Pill tone={st.tone}>{st.t}</Pill>
                        {!isLinked(it) && <Pill tone="warn">{!it.projectId ? "Project belum dipilih" : "Akun belum diisi"}</Pill>}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right">
                      <p className="font-semibold">{l.prAmount ? idr(l.prAmount) : <span className="text-slate-400">tanpa PR</span>}</p>
                      <p className="text-[11.5px] text-slate-500">diakui {idr(doc.lines[i].amount)}</p>
                    </td>
                    <td className="w-64 px-2 py-2">
                      <Select aria-label="Project" value={e.projectId} onChange={(x) => set(l.id!, { projectId: x.target.value })} disabled={ro}>
                        <option value="">Belum ditautkan</option>
                        {l.projectId && !options.projects.some((p) => p.id === l.projectId) && <option value={l.projectId}>{l.projectName}</option>}
                        {projectOpts}
                      </Select>
                      <Input aria-label="Akun" list="pq-accounts" className="mt-1 font-mono" maxLength={4} placeholder="Akun 4 digit" value={e.accountCode} onChange={(x) => set(l.id!, { accountCode: x.target.value.replace(/\D/g, "").slice(0, 4) })} disabled={ro} />
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">{acc ? acc.name : e.accountCode ? "Akun tidak ada di Master Akun" : ""}</p>
                    </td>
                    <td className="w-48 px-2 py-2">
                      <Input aria-label="Nomor PO" placeholder="Nomor PO" value={e.poNumber} onChange={(x) => set(l.id!, { poNumber: x.target.value })} disabled={ro} />
                      <Input aria-label="Nilai PO" inputMode="numeric" placeholder="Nilai PO" className="mt-1 text-right" value={e.poAmount} onChange={(x) => set(l.id!, { poAmount: fmtNum(parseRp(x.target.value)) })} disabled={ro} />
                      <Input aria-label="Vendor" placeholder="Vendor" className="mt-1" value={e.vendor} onChange={(x) => set(l.id!, { vendor: x.target.value })} disabled={ro} />
                    </td>
                    <td className="w-44 py-2 pl-2 pr-3">
                      <Input aria-label="Nomor BPG" placeholder="Nomor BPG" value={e.bpgNumber} onChange={(x) => set(l.id!, { bpgNumber: x.target.value })} disabled={ro} />
                      <Input aria-label="Tanggal BPG" type="date" className="mt-1" value={e.bpgDate} onChange={(x) => set(l.id!, { bpgDate: x.target.value })} disabled={ro} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <datalist id="pq-accounts">
            {costAccounts.map((a) => (
              <option key={a.code} value={a.code}>{a.code} {a.name}</option>
            ))}
          </datalist>
        </div>
        {!dead && <p className="text-[12px] text-slate-500">Biaya tercatat sebesar nilai PR. Begitu nomor BPG dan nilai PO terisi, biaya yang diakui menjadi nilai PO (paling tinggi sebesar nilai PR). Biaya baru masuk ke project setelah item ditautkan ke project dan akun.</p>}
        <FormError message={error} />
        <div className="flex flex-wrap items-center gap-2">
          {canManage && !dead && <Button variant="danger" onClick={onCancel}>Batalkan PR</Button>}
          {canManage && dead && <Button variant="outline" isLoading={busy} onClick={restore}><RotateCcw className="h-4 w-4" />Pulihkan PR</Button>}
          {canManage && !dead && doc.source !== "ERP" && <Button variant="outline" onClick={onEdit}>Ubah data PR</Button>}
          <span className="flex-1" />
          <Button variant="outline" onClick={onClose}>Tutup</Button>
          {!ro && <Button isLoading={busy} onClick={save}>Simpan</Button>}
        </div>
      </div>
    </Modal>
  );
}

/** Pilihan project: bidang dokumen lebih dulu, lalu bidang lain. */
export function sortedProjects(options: CostOptions, division: string | null | undefined) {
  const mine = division ? options.projects.filter((p) => p.division === division) : [];
  const rest = options.projects.filter((p) => !mine.includes(p));
  const opt = (p: CostOptions["projects"][number]) => (
    <option key={p.id} value={p.id}>
      {p.number} {p.name}
    </option>
  );
  if (!mine.length) return rest.map(opt);
  return [
    <optgroup key="mine" label={`Bidang ${divisionLabel(division)}`}>{mine.map(opt)}</optgroup>,
    <optgroup key="rest" label="Bidang lain atau belum ditentukan">{rest.map(opt)}</optgroup>,
  ];
}

type Item = { key: number; line?: CostLine; description: string; itemCategory: string; quantity: string; uom: string; unitPrice: string; value: string; accountCode: string; projectId: string };
const blankItem = (key: number): Item => ({ key, description: "", itemCategory: "", quantity: "1", uom: "", unitPrice: "", value: "", accountCode: "", projectId: "" });

/** PR manual: daftar barang, lalu PO dan BPG diisi di detail PR (sumber: KOMPAS pgManual). */
export function PrForm({ doc, options, onClose }: { doc: CostDoc | null; options: CostOptions; onClose: () => void }) {
  const router = useRouter();
  const { showToast } = useToast();
  const wasNoPr = isNoPr(doc?.number);
  const [noPr, setNoPr] = useState(wasNoPr);
  const [number, setNumber] = useState(wasNoPr ? (doc?.number ?? "").replace(/^TANPA PR\s*/i, "") : doc?.number ?? "");
  const [date, setDate] = useState(doc?.docDate.slice(0, 10) ?? todayInput());
  const [requester, setRequester] = useState(doc?.requester ?? "");
  const [division, setDivision] = useState(doc?.division ?? "");
  const [vendor, setVendor] = useState(wasNoPr ? doc?.lines[0]?.vendor ?? "" : "");
  const [notes, setNotes] = useState(doc?.notes ?? "");
  const [items, setItems] = useState<Item[]>(() =>
    doc?.lines.length
      ? doc.lines.map((l, i) => ({ key: i, line: l, description: l.description ?? "", itemCategory: l.itemCategory ?? "", quantity: l.quantity ? String(l.quantity) : "", uom: l.uom ?? "", unitPrice: fmtNum(l.unitPrice), value: fmtNum(wasNoPr ? l.poAmount : l.prAmount), accountCode: l.accountCode ?? "", projectId: l.projectId ?? "" }))
      : [blankItem(0)]
  );
  const [error, setError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const setItem = (k: number, p: Partial<Item>) =>
    setItems((xs) =>
      xs.map((x) => {
        if (x.key !== k) return x;
        const n = { ...x, ...p };
        if ((p.quantity !== undefined || p.unitPrice !== undefined) && parseRp(n.unitPrice) > 0) n.value = fmtNum(Math.round((Number(n.quantity.replace(",", ".")) || 0) * parseRp(n.unitPrice)));
        return n;
      })
    );
  const total = items.reduce((s, x) => s + parseRp(x.value), 0);
  const projectOpts = sortedProjects(options, division);

  async function save(confirmDuplicates = false) {
    setError(null);
    const ls = items.filter((x) => x.description.trim() || parseRp(x.value));
    if (!ls.length) return setError("Isi minimal satu barang atau jasa.");
    setBusy(true);
    try {
      const body = {
        type: "PR",
        number: noPr ? (number.trim() ? noPrNumber(number) : "") : number.trim(),
        docDate: date,
        requester: requester || null,
        division: division || null,
        notes: notes || null,
        confirmDuplicates,
        lines: ls.map((x) => {
          const val = parseRp(x.value);
          const keep = x.line;
          return {
            projectId: x.projectId || null,
            costCenter: "06",
            accountCode: x.accountCode,
            amount: val,
            description: x.description.trim(),
            itemCategory: x.itemCategory || null,
            quantity: Number(x.quantity.replace(",", ".")) || null,
            uom: x.uom || null,
            unitPrice: parseRp(x.unitPrice) || null,
            prAmount: noPr ? 0 : val,
            poNumber: noPr ? number.trim() : keep?.poNumber ?? null,
            poDate: keep?.poDate ?? null,
            poAmount: noPr ? val : keep?.poAmount ?? null,
            vendor: noPr ? vendor || null : keep?.vendor ?? null,
            bpgNumber: keep?.bpgNumber ?? null,
            bpgDate: keep?.bpgDate ?? null,
            itemCode: keep?.itemCode ?? null,
          };
        }),
      };
      const res = await fetch(doc ? `/api/cost-documents/${doc.id}` : "/api/cost-documents", { method: doc ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const b = await res.json().catch(() => ({}));
      if (res.status === 409 && b.duplicates) return setDuplicates(b.duplicates);
      if (!res.ok) return setError(b.message || "Gagal menyimpan.");
      showToast(b.warnings?.length ? `PR disimpan. ${b.warnings[0]}` : "PR disimpan; biaya masuk ke project.");
      router.refresh();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal isOpen onClose={onClose} title={doc ? `Ubah PR ${doc.number ?? ""}` : "Catat PR manual"} maxWidth="max-w-6xl">
      <div className="space-y-4">
        <DivisionPicker type="PR" value={division} onChange={setDivision} />
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" className="rounded border-slate-300" checked={noPr} onChange={(e) => setNoPr(e.target.checked)} disabled={!!doc} />
          Pembelian tanpa PR (PO langsung)
        </label>
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <Label htmlFor="pr-no">{noPr ? "Nomor PO" : "Nomor PR"}</Label>
            <Input id="pr-no" value={number} onChange={(e) => setNumber(e.target.value)} readOnly={!!doc && doc.source === "ERP"} />
          </div>
          <div>
            <Label htmlFor="pr-date">{noPr ? "Tanggal PO" : "Tanggal PR"}</Label>
            <Input id="pr-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="pr-req">Peminta</Label>
            <Input id="pr-req" value={requester} onChange={(e) => setRequester(e.target.value)} />
          </div>
          {noPr ? (
            <div>
              <Label htmlFor="pr-ven">Vendor</Label>
              <Input id="pr-ven" value={vendor} onChange={(e) => setVendor(e.target.value)} />
            </div>
          ) : (
            <div>
              <Label htmlFor="pr-notes">Catatan</Label>
              <Input id="pr-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          )}
        </div>
        <div className="overflow-x-auto rounded-lg border border-line dark:border-slate-800">
          <table className="m-cards w-full min-w-[1040px] text-[13px]">
            <thead>
              <tr className="th-row text-left">
                <th className="py-2 pl-3 pr-2 font-semibold">Uraian barang / jasa</th>
                <th className="px-2 py-2 font-semibold">Kategori</th>
                <th className="px-2 py-2 text-right font-semibold">Jumlah</th>
                <th className="px-2 py-2 font-semibold">Satuan</th>
                <th className="px-2 py-2 text-right font-semibold">Harga satuan</th>
                <th className="px-2 py-2 text-right font-semibold">{noPr ? "Nilai PO" : "Nilai PR"}</th>
                <th className="px-2 py-2 font-semibold">Akun</th>
                <th className="px-2 py-2 font-semibold">Project (RAB)</th>
                <th className="py-2 pl-2 pr-3" />
              </tr>
            </thead>
            <tbody>
              {items.map((x) => (
                <tr key={x.key} className="border-t border-line/70 dark:border-slate-800/60">
                  <td className="min-w-[15rem] py-1.5 pl-3 pr-2"><Input aria-label="Uraian" value={x.description} onChange={(e) => setItem(x.key, { description: e.target.value })} /></td>
                  <td className="px-2 py-1.5"><Input aria-label="Kategori" className="w-28" value={x.itemCategory} onChange={(e) => setItem(x.key, { itemCategory: e.target.value })} /></td>
                  <td className="px-2 py-1.5"><Input aria-label="Jumlah" inputMode="decimal" className="w-16 text-right" value={x.quantity} onChange={(e) => setItem(x.key, { quantity: e.target.value })} /></td>
                  <td className="px-2 py-1.5"><Input aria-label="Satuan" className="w-16" value={x.uom} onChange={(e) => setItem(x.key, { uom: e.target.value })} /></td>
                  <td className="px-2 py-1.5"><Input aria-label="Harga satuan" inputMode="numeric" className="w-28 text-right" value={x.unitPrice} onChange={(e) => setItem(x.key, { unitPrice: fmtNum(parseRp(e.target.value)) })} /></td>
                  <td className="px-2 py-1.5"><Input aria-label="Nilai" inputMode="numeric" className="w-32 text-right" value={x.value} onChange={(e) => setItem(x.key, { value: fmtNum(parseRp(e.target.value)) })} /></td>
                  <td className="px-2 py-1.5">
                    <Input aria-label="Akun" list="pr-accounts" className="w-20 font-mono" maxLength={4} value={x.accountCode} onChange={(e) => setItem(x.key, { accountCode: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
                  </td>
                  <td className="px-2 py-1.5">
                    <Select aria-label="Project" value={x.projectId} onChange={(e) => setItem(x.key, { projectId: e.target.value })}>
                      <option value="">Tautkan nanti</option>
                      {projectOpts}
                    </Select>
                  </td>
                  <td className="py-1.5 pl-2 pr-3">
                    <button type="button" aria-label="Hapus baris" onClick={() => setItems((xs) => (xs.length > 1 ? xs.filter((y) => y.key !== x.key) : [blankItem(Date.now())]))} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-signal-expired dark:hover:bg-slate-800">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <datalist id="pr-accounts">
            {options.accounts.filter((a) => a.isCost).map((a) => (
              <option key={a.code} value={a.code}>{a.code} {a.name}</option>
            ))}
          </datalist>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => setItems((xs) => [...xs, { ...blankItem(Date.now()), projectId: xs[xs.length - 1]?.projectId ?? "", accountCode: xs[xs.length - 1]?.accountCode ?? "" }])} className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent hover:underline">
            <Plus className="h-3.5 w-3.5" />
            Tambah barang
          </button>
          <p className="text-[13px] text-slate-600 dark:text-slate-300">
            Total {noPr ? "nilai PO" : "nilai PR"} <b className="text-ink dark:text-slate-100">{idr(total)}</b>
          </p>
        </div>
        <p className="text-[12px] text-slate-500">Project dan akun boleh diisi nanti lewat detail PR. Nomor PO, nilai PO, dan BPG diisi di detail PR setelah PR disimpan.</p>
        {duplicates.length > 0 && (
          <Notice tone="warning">
            <div>
              <p className="font-semibold">Biaya ini kemungkinan sudah tercatat di realisasi project:</p>
              <ul className="mt-1 list-disc pl-5">{duplicates.map((w) => <li key={w}>{w}</li>)}</ul>
            </div>
          </Notice>
        )}
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Batal</Button>
          {duplicates.length > 0 && <Button variant="outline" isLoading={busy} onClick={() => save(true)}>Tetap simpan</Button>}
          {!duplicates.length && <Button isLoading={busy} onClick={() => save()}>Simpan PR</Button>}
        </div>
      </div>
    </Modal>
  );
}

/** Pilihan bidang (sumber: KOMPAS bidSel): mempersempit daftar project ke bidang tersebut. */
export function DivisionPicker({ type, value, onChange }: { type: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[12.5px] font-semibold text-slate-600 dark:text-slate-300">Bidang</span>
      {divisionsFor(type).map((d) => (
        <button
          key={d.code}
          type="button"
          onClick={() => onChange(value === d.code ? "" : d.code)}
          className={cn("rounded-full border px-3 py-1 text-[12.5px] font-semibold", value === d.code ? "border-accent bg-accent text-white" : "border-line text-slate-600 hover:border-accent dark:border-slate-700 dark:text-slate-300")}
          aria-pressed={value === d.code}
        >
          {d.label}
        </button>
      ))}
      <span className="text-[12px] text-slate-500">{value ? `Project bidang ${divisionLabel(value)} ditampilkan lebih dulu.` : "Pilih bidang untuk mendahulukan project bidang tersebut."}</span>
    </div>
  );
}
