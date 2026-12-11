"use client";

import { useState } from "react";
import Link from "next/link";
import { Calculator, Download, FileText, Upload, Wallet } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input, Label, Select } from "@/components/ui/Input";
import { DeleteButton, EMPTY_FILE, FileLink, FileUploadField, FormError, fmtDate, todayInput, useMonitoringApi, type FileValue } from "@/components/project/monitoring/shared";
import { Pill, idr } from "@/components/hr/ui";
import { COMP_REASONS, COMP_STATUS_LABEL, computeCompensation } from "@/lib/hr-shared";
import type { CompCandidate } from "@/lib/compensation";

export type CompRow = { id: string; employeeId: string; name: string; contractNumber: string; endWorkDate: string; reason: string; months: number; days: number; wage: number; rounded: number; bastNumber: string | null; bastDate: string; status: string; paidDate: string; fileUrl: string | null };

/** Kompensasi akhir kontrak PTT dan BAST (alur HC Hub): hitung → BAST dibuat → BAST bertanda tangan → dibayar. */
export function CompensationPanel({ candidates, rows, canManage, canPay = canManage }: { candidates: CompCandidate[]; rows: CompRow[]; canManage: boolean; canPay?: boolean }) {
  const [calc, setCalc] = useState<CompCandidate | null>(null);
  const [signed, setSigned] = useState<CompRow | null>(null);
  const [paid, setPaid] = useState<CompRow | null>(null);
  const { send } = useMonitoringApi();
  const unpaid = rows.filter((r) => r.status !== "DIBAYAR");
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 dark:border-slate-800">
          <div>
            <p className="text-[14px] font-semibold text-ink dark:text-slate-100">Perlu dihitung</p>
            <p className="text-[12.5px] text-slate-500">PTT yang kontraknya berakhir dalam 30 hari, sudah berakhir, atau mengundurkan diri, dan belum punya kompensasi.</p>
          </div>
        </div>
        {candidates.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500">Tidak ada kompensasi yang perlu dihitung.</p>
        ) : (
          <ul className="divide-y divide-line dark:divide-slate-800">
            {candidates.map((c) => (
              <li key={c.contractId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div>
                  <Link href={`/employees/${c.employeeId}`} className="font-semibold text-ink hover:text-accent hover:underline dark:text-slate-100">
                    {c.name}
                  </Link>
                  <p className="text-[12.5px] text-slate-500">
                    {c.employeeType}, {c.contractNumber}, {c.why}
                  </p>
                </div>
                {canManage && (
                  <Button size="sm" onClick={() => setCalc(c)}>
                    <Calculator className="h-4 w-4" />
                    Hitung dan buat BAST
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 dark:border-slate-800">
          <div>
            <p className="text-[14px] font-semibold text-ink dark:text-slate-100">Kompensasi dan BAST</p>
            <p className="text-[12.5px] text-slate-500">
              {unpaid.length} belum dibayar, total {idr(unpaid.reduce((s, r) => s + r.rounded, 0))}
            </p>
          </div>
          {rows.length > 0 && (
            <a href="/api/employee-compensations/export">
              <Button size="sm" variant="outline">
                <Download className="h-4 w-4" />
                Rekap Excel (format pusat)
              </Button>
            </a>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500">Belum ada kompensasi.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="m-cards w-full text-sm">
              <thead>
                <tr className="th-row">
                  <th className="py-2.5 pl-5 pr-3 font-semibold">Pegawai</th>
                  <th className="px-3 py-2.5 font-semibold">Masa kerja</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Kompensasi</th>
                  <th className="px-3 py-2.5 font-semibold">BAST</th>
                  <th className="py-2.5 pl-3 pr-5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-line/70 align-top last:border-0 dark:border-slate-800/60">
                    <td className="py-3 pl-5 pr-3">
                      <Link href={`/employees/${r.employeeId}`} className="font-semibold text-ink hover:text-accent hover:underline dark:text-slate-100">
                        {r.name}
                      </Link>
                      <p className="text-[12.5px] text-slate-500">
                        {r.contractNumber}, akhir kerja {fmtDate(r.endWorkDate)}, {r.reason.toLowerCase()}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-[13px]">
                      {r.months} bulan {r.days} hari
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right text-[13px] font-semibold text-ink dark:text-slate-100">{idr(r.rounded)}</td>
                    <td className="px-3 py-3 text-[13px]">
                      <p>{r.bastNumber}</p>
                      <Pill tone={r.status === "DIBAYAR" ? "good" : r.status === "BAST_TTD" ? "accent" : "warn"} className="mt-1">
                        {COMP_STATUS_LABEL[r.status]}
                        {r.status === "DIBAYAR" && r.paidDate ? `, ${fmtDate(r.paidDate)}` : ""}
                      </Pill>
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <a href={`/api/employee-compensations/${r.id}/bast`} target="_blank" rel="noreferrer">
                          <Button size="sm" variant="outline">
                            <FileText className="h-4 w-4" />
                            BAST
                          </Button>
                        </a>
                        <FileLink url={r.fileUrl} label="Bertanda tangan" />
                        {canManage && r.status === "BAST_DIBUAT" && (
                          <Button size="sm" variant="outline" onClick={() => setSigned(r)}>
                            <Upload className="h-4 w-4" />
                            Unggah TTD
                          </Button>
                        )}
                        {canPay && r.status === "BAST_TTD" && (
                          <Button size="sm" onClick={() => setPaid(r)}>
                            <Wallet className="h-4 w-4" />
                            Sudah dibayar
                          </Button>
                        )}
                        {canManage && r.status !== "DIBAYAR" && <DeleteButton what="kompensasi" onConfirm={() => send("DELETE", `/api/employee-compensations/${r.id}`, undefined, "Kompensasi dihapus.")} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {calc && <CalcForm c={calc} onClose={() => setCalc(null)} />}
      {signed && <SignedForm row={signed} onClose={() => setSigned(null)} />}
      {paid && <PaidForm row={paid} onClose={() => setPaid(null)} />}
    </div>
  );
}

function CalcForm({ c, onClose }: { c: CompCandidate; onClose: () => void }) {
  const { send, busy } = useMonitoringApi();
  const [endWork, setEnd] = useState(c.endWorkDate);
  const [reason, setReason] = useState(c.reason);
  const [wage, setWage] = useState(c.wage ? String(c.wage) : "");
  const [bastDate, setBastDate] = useState(todayInput());
  const [error, setError] = useState<string | null>(null);
  let preview: ReturnType<typeof computeCompensation> | null = null;
  let previewErr: string | null = null;
  try {
    preview = computeCompensation(c.startDate, endWork, Number(wage));
  } catch (e) {
    previewErr = (e as Error).message;
  }
  async function save() {
    const err = await send("POST", "/api/employee-compensations", { contractId: c.contractId, endWorkDate: endWork, reason, wage: Number(wage), bastDate }, "Kompensasi dihitung dan BAST dibuat.");
    if (err) setError(err);
    else onClose();
  }
  return (
    <Modal isOpen onClose={onClose} title={`Kompensasi ${c.name}`} maxWidth="max-w-lg">
      <div className="space-y-4">
        <p className="text-[13px] text-slate-500">
          Kontrak {c.contractNumber}, mulai {fmtDate(c.startDate)}. Rumus mengikuti Excel pusat; pembulatan ke atas ke kelipatan Rp 100.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="k-end">Tanggal akhir kerja</Label>
            <Input id="k-end" type="date" value={endWork} onChange={(e) => setEnd(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="k-reason">Alasan berhenti</Label>
            <Select id="k-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
              {COMP_REASONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="k-wage">Upah dasar (Rp)</Label>
            <Input id="k-wage" inputMode="numeric" value={wage} onChange={(e) => setWage(e.target.value.replace(/\D/g, ""))} />
            <p className="mt-1 text-[11.5px] text-slate-500">Dari kontrak, atau amandemen terbaru dalam periode.</p>
          </div>
          <div>
            <Label htmlFor="k-bast">Tanggal BAST</Label>
            <Input id="k-bast" type="date" value={bastDate} onChange={(e) => setBastDate(e.target.value)} />
          </div>
        </div>
        <div className="rounded-lg border border-line bg-slate-50 p-3 text-[13px] dark:border-slate-800 dark:bg-slate-900/40">
          {preview ? (
            <dl className="grid grid-cols-2 gap-y-1">
              <dt className="text-slate-500">Masa kerja</dt>
              <dd className="text-right">
                {preview.months} bulan {preview.days} hari
              </dd>
              <dt className="text-slate-500">Kompensasi bulan</dt>
              <dd className="text-right">{idr(preview.wageMonths)}</dd>
              <dt className="text-slate-500">Kompensasi hari</dt>
              <dd className="text-right">{idr(preview.wageDays)}</dd>
              <dt className="font-semibold text-ink dark:text-slate-100">Dibayarkan</dt>
              <dd className="text-right font-semibold text-ink dark:text-slate-100">{idr(preview.rounded)}</dd>
              {!preview.eligible && <dd className="col-span-2 text-signal-soon">Masa kerja belum lebih dari satu bulan; kompensasi tidak berlaku.</dd>}
            </dl>
          ) : (
            <p className="text-slate-500">{previewErr}</p>
          )}
        </div>
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button isLoading={busy} disabled={!preview?.eligible} onClick={save}>
            Simpan dan buat BAST
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function SignedForm({ row, onClose }: { row: CompRow; onClose: () => void }) {
  const { send, busy } = useMonitoringApi();
  const [file, setFile] = useState<FileValue>(EMPTY_FILE);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal isOpen onClose={onClose} title="Unggah BAST bertanda tangan" maxWidth="max-w-md">
      <div className="space-y-4">
        <p className="text-[13px] text-slate-500">
          {row.name}, {row.bastNumber}.
        </p>
        <FileUploadField value={file} onChange={setFile} label="Scan BAST bertanda tangan" folder="personnel" />
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            isLoading={busy}
            disabled={!file.fileUrl}
            onClick={async () => {
              const e = await send("PATCH", `/api/employee-compensations/${row.id}`, { action: "SIGNED", ...file }, "BAST bertanda tangan tersimpan.");
              if (e) setError(e);
              else onClose();
            }}
          >
            Simpan
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function PaidForm({ row, onClose }: { row: CompRow; onClose: () => void }) {
  const { send, busy } = useMonitoringApi();
  const [date, setDate] = useState(todayInput());
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal isOpen onClose={onClose} title="Tandai sudah dibayar" maxWidth="max-w-sm">
      <div className="space-y-4">
        <p className="text-[13px] text-slate-500">
          {row.name}, {idr(row.rounded)}.
        </p>
        <div>
          <Label htmlFor="k-paid">Tanggal bayar</Label>
          <Input id="k-paid" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            isLoading={busy}
            onClick={async () => {
              const e = await send("PATCH", `/api/employee-compensations/${row.id}`, { action: "PAID", paidDate: date }, "Ditandai sudah dibayar.");
              if (e) setError(e);
              else onClose();
            }}
          >
            Simpan
          </Button>
        </div>
      </div>
    </Modal>
  );
}
