"use client";

import { Fragment, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input, Select } from "@/components/ui/Input";
import { Notice } from "@/components/ui/Notice";
import { useToast } from "@/components/ui/Toast";
import { FormError, fmtDate } from "@/components/project/monitoring/shared";
import { Pill, idr } from "@/components/hr/ui";
import { cn } from "@/lib/utils";
import { divisionLabel } from "@/lib/rbo-shared";

type Line = { row: number; code: string; account: string; accountGuessed: boolean; description: string; client: string; onBehalf: string; projectNo: string; start: string; end: string; amount: number; projectId: string | null; how: string; candidates: string[] };
type Doc = { sheet: string; number: string; umkNumber: string; date: string; umkAmount: number; total: number; division: string | null; lines: Line[]; existing: { id: string; status: string; amount: number; requester: string | null } | null; problems: string[] };
type Parsed = { docs: Doc[]; skipped: string[]; projects: { id: string; number: string; name: string; client: string }[]; accounts: { code: string; name: string; isCost: boolean }[]; file: string; branch: string | null };
type Result = { number: string; ok: boolean; message?: string; warnings?: string[] };

const GROUPS = [
  { code: "BIP", label: "BIP" },
  { code: "BITU", label: "BITU" },
  { code: "MRW", label: "UP Morowali" },
];
const normKey = (s: string) => s.toUpperCase().replace(/\b(PT|CV|UD|TBK)\b\.?/g, " ").replace(/[^A-Z0-9]+/g, " ").trim();
const HOW: Record<string, string> = { rab: "No RAB", client: "klien", "client-period": "klien dan periode", many: "beberapa kandidat", none: "tidak ketemu" };

/** Impor rekap nota perjab UMK (sumber: KOMPAS 12_nota.js): satu sheet = satu perjab. */
export function PerjabNotaImport({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { showToast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [group, setGroup] = useState("");
  const [data, setData] = useState<Parsed | null>(null);
  const [docs, setDocs] = useState<(Doc & { include: boolean })[]>([]);
  const [overwrite, setOverwrite] = useState(false);
  const [openClient, setOpenClient] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);
  const [dupMode, setDupMode] = useState(false);

  async function load(file: File) {
    setError(null);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/cost-documents/perjab-nota", { method: "POST", body: fd });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) return setError(b.message || "File tidak dapat dibaca.");
      setData(b);
      setDocs((b as Parsed).docs.map((d) => ({ ...d, division: d.division ?? group, include: !d.problems.length && d.existing?.status !== "DIPERJAB" })));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const acc = useMemo(() => new Map((data?.accounts ?? []).map((a) => [a.code, a])), [data]);
  const projName = (id: string | null) => {
    const p = data?.projects.find((x) => x.id === id);
    return p ? `${p.number} ${p.name}` : "";
  };
  const isCostLine = (l: Line) => !!acc.get(l.account)?.isCost;
  const sel = docs.filter((d) => d.include && !d.problems.length);
  const selLines = sel.flatMap((d) => d.lines);
  const noAcc = selLines.filter((l) => !acc.get(l.account)).length;
  const noProj = selLines.filter((l) => isCostLine(l) && !l.projectId).length;
  const clients = useMemo(() => {
    const m = new Map<string, { key: string; show: string; lines: { d: number; i: number }[]; total: number }>();
    docs.forEach((d, di) =>
      d.lines.forEach((l, i) => {
        if (!acc.get(l.account)?.isCost) return;
        const k = normKey(l.client) || "-";
        const c = m.get(k) ?? { key: k, show: l.client || "(tanpa client)", lines: [], total: 0 };
        c.lines.push({ d: di, i });
        c.total += l.amount;
        m.set(k, c);
      })
    );
    return Array.from(m.values()).sort((a, b) => b.lines.length - a.lines.length);
  }, [docs, acc]);
  const checkAcc = useMemo(() => docs.flatMap((d, di) => d.lines.map((l, i) => ({ d: di, i, l })).filter((x) => x.l.accountGuessed || !acc.get(x.l.account))), [docs, acc]);

  const setLine = (d: number, i: number, p: Partial<Line>) => setDocs((ds) => ds.map((x, j) => (j !== d ? x : { ...x, lines: x.lines.map((l, k) => (k === i ? { ...l, ...p } : l)) })));
  const setClient = (key: string, projectId: string) =>
    setDocs((ds) => ds.map((x) => ({ ...x, lines: x.lines.map((l) => ((normKey(l.client) || "-") === key && acc.get(l.account)?.isCost ? { ...l, projectId: projectId || null, how: projectId ? "manual" : "none" } : l)) })));
  const setDescAcc = (desc: string, code: string) => setDocs((ds) => ds.map((x) => ({ ...x, lines: x.lines.map((l) => (l.description === desc && (l.accountGuessed || !acc.get(l.account)) ? { ...l, account: code } : l)) })));

  async function commit(confirmDuplicates = false) {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/cost-documents/perjab-nota/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          overwrite,
          confirmDuplicates,
          docs: sel.map((d) => ({
            umkNumber: d.umkNumber,
            date: d.date,
            umkAmount: d.umkAmount,
            division: d.division || null,
            lines: d.lines.map((l) => ({ projectId: l.projectId, accountCode: l.account, amount: l.amount, description: [l.code, l.description, l.client, l.onBehalf && `a.n ${l.onBehalf}`, l.start && `(${fmtDate(l.start)}${l.end && l.end !== l.start ? ` s/d ${fmtDate(l.end)}` : ""})`].filter(Boolean).join(" ").slice(0, 300) })),
          })),
        }),
      });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) return setError(b.message || "Gagal mengimpor.");
      setResults(b.results);
      setDupMode((b.results as Result[]).some((r) => !r.ok && r.message?.startsWith("Biaya kemungkinan")));
      const ok = (b.results as Result[]).filter((r) => r.ok).length;
      if (ok) {
        showToast(`${ok} perjab tersimpan; biaya masuk ke realisasi project.`);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  if (results) {
    const ok = results.filter((r) => r.ok);
    const bad = results.filter((r) => !r.ok);
    return (
      <Modal isOpen onClose={onClose} title="Hasil impor rekap nota" maxWidth="max-w-2xl">
        <div className="space-y-3">
          <Notice tone={bad.length ? "warning" : "success"}>
            {ok.length} perjab tersimpan{bad.length ? `, ${bad.length} dilewati atau gagal` : ""}.
          </Notice>
          <ul className="space-y-1.5 text-[13px]">
            {results.map((r) => (
              <li key={r.number} className="rounded border border-line px-3 py-2 dark:border-slate-800">
                <b className="font-mono">P{r.number}</b> {r.ok ? <Pill tone="good">Tersimpan</Pill> : <Pill tone="bad">Dilewati</Pill>}
                {r.message && <p className="mt-0.5 text-slate-600 dark:text-slate-300">{r.message}</p>}
                {r.warnings?.map((w) => <p key={w} className="mt-0.5 text-signal-soon">{w}</p>)}
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            {dupMode && (
              <Button
                variant="outline"
                isLoading={busy}
                onClick={() => {
                  const failed = new Set(bad.map((r) => r.number));
                  setDocs((ds) => ds.map((d) => ({ ...d, include: failed.has(d.umkNumber) })));
                  setResults(null);
                  setTimeout(() => commit(true), 0);
                }}
              >
                Tetap simpan yang ditolak karena biaya ganda
              </Button>
            )}
            <Button onClick={onClose}>Selesai</Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal isOpen onClose={onClose} title="Impor rekap nota perjab UMK" maxWidth="max-w-6xl">
      <div className="space-y-4">
        {!data && (
          <>
            <p className="text-[13px] text-slate-600 dark:text-slate-300">
              Rekap nota memakai template Rekapitulasi Nota Realisasi UMK. Satu sheet dibaca sebagai satu perjab; UMK yang masih terbuka diperjab, UMK yang belum tercatat dibuka lalu langsung diperjab. Format lama tanpa kolom NO AKUN tetap bisa dibaca.
            </p>
            <a href="/api/cost-documents/perjab-nota/template" className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-accent hover:underline">
              <Download className="h-4 w-4" />
              Unduh template rekap nota
            </a>
            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-ink dark:text-slate-100">1. Rekap nota milik</p>
              <div className="flex flex-wrap gap-2">
                {GROUPS.map((g) => (
                  <button key={g.code} type="button" onClick={() => setGroup(g.code)} aria-pressed={group === g.code} className={cn("rounded-full border px-3.5 py-1.5 text-[13px] font-semibold", group === g.code ? "border-accent bg-accent text-white" : "border-line text-slate-600 hover:border-accent dark:border-slate-700 dark:text-slate-300")}>
                    {g.label}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[12px] text-slate-500">Menentukan bidang bawaan bila nomor perjab tidak menyebut bidangnya.</p>
            </div>
            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-ink dark:text-slate-100">2. Berkas Excel rekap nota</p>
              <input ref={fileRef} type="file" accept=".xlsx,.xlsm" disabled={!group || busy} onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white disabled:opacity-50" />
              {!group && <p className="mt-1 text-[12px] text-slate-500">Pilih dulu rekap ini milik bidang mana.</p>}
              {busy && <p className="mt-1 text-[12px] text-slate-500">Membaca berkas...</p>}
            </div>
          </>
        )}

        {data && (
          <>
            <Notice tone="success">
              <span>
                <b>{data.docs.length} sheet</b> terbaca dari <b>{data.file}</b>: {data.docs.reduce((s, d) => s + d.lines.length, 0)} baris nota{data.branch ? `, cabang ${data.branch}` : ""}.
                {data.skipped.length ? ` ${data.skipped.length} sheet dilewati (bukan rekap nota).` : ""}
              </span>
            </Notice>

            <section>
              <h4 className="mb-1.5 text-[13.5px] font-semibold text-ink dark:text-slate-100">1. Perjab yang akan diimpor</h4>
              <div className="overflow-x-auto rounded-lg border border-line dark:border-slate-800">
                <table className="w-full min-w-[820px] text-[13px]">
                  <thead>
                    <tr className="th-row text-left">
                      <th className="w-8 py-2 pl-3" />
                      <th className="px-2 py-2 font-semibold">Nomor perjab</th>
                      <th className="px-2 py-2 font-semibold">Tanggal</th>
                      <th className="px-2 py-2 text-right font-semibold">Nilai UMK</th>
                      <th className="px-2 py-2 text-right font-semibold">Nota</th>
                      <th className="px-2 py-2 text-right font-semibold">Total nota</th>
                      <th className="px-2 py-2 text-right font-semibold">Pengembalian</th>
                      <th className="px-2 py-2 font-semibold">Bidang</th>
                      <th className="py-2 pl-2 pr-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {docs.map((d, i) => (
                      <tr key={d.sheet} className={cn("border-t border-line/70 dark:border-slate-800/60", !d.include && "opacity-60")}>
                        <td className="py-1.5 pl-3"><input type="checkbox" aria-label="Sertakan" checked={d.include && !d.problems.length} disabled={!!d.problems.length} onChange={(e) => setDocs((ds) => ds.map((x, j) => (j === i ? { ...x, include: e.target.checked } : x)))} /></td>
                        <td className="px-2 py-1.5"><p className="font-mono font-semibold">{d.number || "-"}</p><p className="text-[11.5px] text-slate-500">sheet {d.sheet}</p></td>
                        <td className="px-2 py-1.5">{d.date ? fmtDate(d.date) : "-"}</td>
                        <td className="px-2 py-1.5 text-right">{idr(d.umkAmount)}</td>
                        <td className="px-2 py-1.5 text-right">{d.lines.length}</td>
                        <td className="px-2 py-1.5 text-right">{idr(d.total)}</td>
                        <td className={cn("px-2 py-1.5 text-right", d.total > d.umkAmount && "text-signal-expired")}>{idr(d.umkAmount - d.total)}</td>
                        <td className="px-2 py-1.5">
                          <Select aria-label="Bidang" value={d.division ?? ""} onChange={(e) => setDocs((ds) => ds.map((x, j) => (j === i ? { ...x, division: e.target.value || null } : x)))}>
                            <option value="">-</option>
                            {[...GROUPS, { code: "KACAB", label: "Kacab" }].map((g) => <option key={g.code} value={g.code}>{g.label}</option>)}
                          </Select>
                        </td>
                        <td className="py-1.5 pl-2 pr-3">
                          {d.problems.length ? <Pill tone="bad">{d.problems.join(", ")}</Pill> : d.existing ? d.existing.status === "DIPERJAB" ? <Pill tone="warn">Sudah diperjab</Pill> : <Pill tone="good">UMK terbuka</Pill> : <Pill tone="accent">UMK baru</Pill>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {docs.some((d) => d.existing?.status === "DIPERJAB") && (
                <label className="mt-2 flex items-center gap-2 text-[13px] text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={overwrite}
                    onChange={(e) => {
                      setOverwrite(e.target.checked);
                      setDocs((ds) => ds.map((x) => (x.existing?.status === "DIPERJAB" ? { ...x, include: e.target.checked } : x)));
                    }}
                  />
                  Timpa perjab yang sudah ada (isi lamanya diganti)
                </label>
              )}
            </section>

            <section>
              <h4 className="mb-1 text-[13.5px] font-semibold text-ink dark:text-slate-100">2. Client ke project (RAB)</h4>
              <p className="mb-1.5 text-[12.5px] text-slate-500">Project diusulkan dari kolom NO RAB, atau dari nama client dan tanggal nota. Pilih project untuk client yang belum pasti; klik nama client untuk memilih per baris.</p>
              <div className="overflow-x-auto rounded-lg border border-line dark:border-slate-800">
                <table className="w-full min-w-[760px] text-[13px]">
                  <thead>
                    <tr className="th-row text-left">
                      <th className="py-2 pl-3 pr-2 font-semibold">Client pada nota</th>
                      <th className="px-2 py-2 text-right font-semibold">Nota</th>
                      <th className="px-2 py-2 text-right font-semibold">Jumlah</th>
                      <th className="py-2 pl-2 pr-3 font-semibold">Project</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clients.map((c) => {
                      const ids = Array.from(new Set(c.lines.map((x) => docs[x.d].lines[x.i].projectId ?? "")));
                      const value = ids.length === 1 ? ids[0] : "__mixed";
                      const missing = c.lines.filter((x) => !docs[x.d].lines[x.i].projectId).length;
                      const open = openClient === c.key;
                      return (
                        <Fragment key={c.key}>
                          <tr className="border-t border-line/70 dark:border-slate-800/60">
                            <td className="py-1.5 pl-3 pr-2">
                              <button type="button" onClick={() => setOpenClient(open ? null : c.key)} className="inline-flex items-center gap-1 text-left font-semibold text-ink hover:text-accent dark:text-slate-100">
                                {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                {c.show}
                              </button>
                              {missing > 0 && <span className="ml-2"><Pill tone="warn">{missing} belum ada project</Pill></span>}
                            </td>
                            <td className="px-2 py-1.5 text-right">{c.lines.length}</td>
                            <td className="whitespace-nowrap px-2 py-1.5 text-right">{idr(c.total)}</td>
                            <td className="py-1.5 pl-2 pr-3">
                              <Select aria-label={`Project untuk ${c.show}`} value={value} onChange={(e) => e.target.value !== "__mixed" && setClient(c.key, e.target.value)}>
                                {value === "__mixed" && <option value="__mixed">Beragam, dipilih per baris</option>}
                                <option value="">Belum dipilih</option>
                                {data.projects.map((p) => <option key={p.id} value={p.id}>{p.number} {p.name} ({p.client})</option>)}
                              </Select>
                            </td>
                          </tr>
                          {open &&
                            c.lines.map(({ d, i }) => {
                              const l = docs[d].lines[i];
                              return (
                                <tr key={`${c.key}-${d}-${i}`} className="bg-slate-50/70 text-[12.5px] dark:bg-slate-900/40">
                                  <td className="py-1 pl-8 pr-2">
                                    <span className="font-mono text-slate-500">{l.code || docs[d].number.split("/")[0]}</span> {l.description}
                                    <span className="block text-[11.5px] text-slate-500">{l.start ? fmtDate(l.start) : `${fmtDate(docs[d].date)} (tanggal perjab)`}{l.how && HOW[l.how] ? `, cocok menurut ${HOW[l.how]}` : ""}</span>
                                  </td>
                                  <td />
                                  <td className="px-2 py-1 text-right">{idr(l.amount)}</td>
                                  <td className="py-1 pl-2 pr-3">
                                    <Select aria-label="Project baris" value={l.projectId ?? ""} onChange={(e) => setLine(d, i, { projectId: e.target.value || null, how: "manual" })}>
                                      <option value="">Belum dipilih</option>
                                      {l.candidates.length > 0 && <optgroup label="Kandidat">{l.candidates.map((id) => <option key={id} value={id}>{projName(id)}</option>)}</optgroup>}
                                      <optgroup label="Semua project">{data.projects.filter((p) => !l.candidates.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.number} {p.name}</option>)}</optgroup>
                                    </Select>
                                  </td>
                                </tr>
                              );
                            })}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {checkAcc.length > 0 && (
              <section>
                <h4 className="mb-1 text-[13.5px] font-semibold text-ink dark:text-slate-100">3. Periksa akun</h4>
                <p className="mb-1.5 text-[12.5px] text-slate-500">Nota tanpa NO AKUN: akun ditebak dari jenis biaya. Periksa, lalu ganti bila perlu; akun yang sama dipakai untuk deskripsi yang sama.</p>
                <div className="max-h-72 overflow-auto rounded-lg border border-line dark:border-slate-800">
                  <table className="w-full min-w-[640px] text-[13px]">
                    <thead>
                      <tr className="th-row text-left">
                        <th className="py-2 pl-3 pr-2 font-semibold">Deskripsi pada nota</th>
                        <th className="px-2 py-2 text-right font-semibold">Jumlah</th>
                        <th className="py-2 pl-2 pr-3 font-semibold">Akun</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from(new Map(checkAcc.map((x) => [x.l.description, x])).values()).map(({ l }) => {
                        const a = acc.get(l.account);
                        return (
                          <tr key={l.description} className="border-t border-line/70 dark:border-slate-800/60">
                            <td className="py-1.5 pl-3 pr-2">{l.description}</td>
                            <td className="whitespace-nowrap px-2 py-1.5 text-right">{idr(checkAcc.filter((x) => x.l.description === l.description).reduce((s, x) => s + x.l.amount, 0))}</td>
                            <td className="flex items-center gap-2 py-1.5 pl-2 pr-3">
                              <div className="w-24 shrink-0"><Input aria-label="Akun" list="pn-accounts" className={cn("font-mono", !a && "border-signal-expired")} maxLength={4} value={l.account} onChange={(e) => setDescAcc(l.description, e.target.value.replace(/\D/g, "").slice(0, 4))} /></div>
                              <span className="text-[12px] text-slate-500">{a ? `${a.name}${a.isCost ? "" : " (non biaya, segmen 4 = 00)"}` : "Isi akun"}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <datalist id="pn-accounts">{data.accounts.map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}</option>)}</datalist>
                </div>
              </section>
            )}

            <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-[13px] dark:bg-slate-900/50">
              <b>{sel.length} perjab</b> dipilih, {selLines.length} baris nota, total {idr(selLines.reduce((s, l) => s + l.amount, 0))}.
              {noProj > 0 && <span className="text-signal-soon"> {noProj} baris biaya belum punya project.</span>}
              {noAcc > 0 && <span className="text-signal-expired"> {noAcc} baris belum punya akun yang valid.</span>}
              {sel.some((d) => d.division) && <span className="text-slate-500"> Bidang: {Array.from(new Set(sel.map((d) => divisionLabel(d.division)).filter(Boolean))).join(", ")}.</span>}
            </div>
          </>
        )}
        <FormError message={error} />
        <div className="flex flex-wrap justify-end gap-2">
          {data && <Button variant="outline" onClick={() => { setData(null); setDocs([]); }}><FileSpreadsheet className="h-4 w-4" />Ganti berkas</Button>}
          <Button variant="outline" onClick={onClose}>Tutup</Button>
          {data && <Button isLoading={busy} disabled={!sel.length || noAcc > 0 || noProj > 0} onClick={() => commit()}>Impor {sel.length} perjab</Button>}
        </div>
      </div>
    </Modal>
  );
}
