"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardList, Columns3, Plus, Send, Wrench } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { TabNav } from "@/components/ui/TabNav";
import { Modal } from "@/components/ui/Modal";
import { Input, Label, Select, Textarea } from "@/components/ui/Input";
import { SearchPopoverButton } from "@/components/ui/SearchPopoverButton";
import { EMPTY_FILE, FileUploadField, FormError, SubTabs, fmtDate, todayInput, useMonitoringApi, type FileValue } from "@/components/project/monitoring/shared";
import { Pill } from "@/components/hr/ui";
import { BOARD_COLUMNS, CAL_LABEL, CAL_NEXT, CAL_OPEN, CAL_TONE, boardColumn, type BoardKey, type CalLogEntry, type CalStatus } from "@/lib/calibration-shared";
import { cn } from "@/lib/utils";

export type CalEquipment = { id: string; name: string; assetNumber: string | null; ownerUnit: string | null; categoryName: string; picName: string; nextCalibrationDate: string; days: number; processed: boolean };
export type CalRequest = {
  id: string;
  equipmentId: string;
  equipmentName: string;
  assetNumber: string | null;
  ownerUnit: string | null;
  status: CalStatus;
  reason: string;
  requestedDate: string | null;
  requestedBy: string;
  handledBy: string | null;
  expiryAtRequest: string | null;
  createdAt: string;
  log: CalLogEntry[];
};

type Tab = "daftar" | "papan" | "pengajuan";

/** Kalibrasi alat: daftar alat, papan tahap kalibrasi, dan pengajuan kalibrasi (alur Inventra). */
export function CalibrationHub({
  initialTab,
  list,
  equipment,
  requests,
  canManage,
  canRequest,
}: {
  initialTab: Tab;
  list: React.ReactNode;
  equipment: CalEquipment[];
  requests: CalRequest[];
  canManage: boolean;
  canRequest: boolean;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [requestFor, setRequestFor] = useState<string | null>(null);
  const [followUp, setFollowUp] = useState<CalRequest | null>(null);
  const openReq = requests.filter((r) => CAL_OPEN.includes(r.status));
  const latestByEq = new Map<string, CalRequest>();
  for (const r of openReq) latestByEq.set(r.equipmentId, r);

  const cards = useMemo(() => {
    const out: { key: BoardKey; eq: CalEquipment; req: CalRequest | null }[] = [];
    for (const e of equipment) {
      const req = latestByEq.get(e.id) ?? null;
      if (!req && e.days > 90) continue;
      const col = boardColumn(req?.status ?? null);
      if (col) out.push({ key: col, eq: e, req });
    }
    return out.sort((a, b) => a.eq.days - b.eq.days);
  }, [equipment, requests]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <TabNav
          className="flex-1"
          label="Bagian kalibrasi"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "daftar", label: "Daftar alat", icon: Wrench },
            { key: "papan", label: "Papan kalibrasi", icon: Columns3, badge: cards.filter((c) => c.key === "SEGERA" && c.eq.days < 0).length || undefined },
            { key: "pengajuan", label: "Pengajuan", icon: ClipboardList, badge: openReq.filter((r) => r.status === "DIAJUKAN").length || undefined },
          ]}
        />
        {canRequest && tab !== "daftar" && (
          <Button size="sm" onClick={() => setRequestFor("")} className="shrink-0">
            <Plus className="h-4 w-4" />
            Ajukan kalibrasi
          </Button>
        )}
      </div>

      {tab === "daftar" && list}

      {tab === "papan" && (
        <>
          <p className="text-[13px] text-slate-500">Alat yang masa berlakunya habis dalam 90 hari atau sedang dalam proses kalibrasi. Kartu berpindah kolom mengikuti tindak lanjut pengajuan.</p>
          <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
            {BOARD_COLUMNS.map((col) => {
              const items = cards.filter((c) => c.key === col.key);
              return (
                <div key={col.key} className="rounded-xl border border-line bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/40">
                  <div className="mb-2 px-1">
                    <p className="flex items-center justify-between text-[13px] font-semibold text-ink dark:text-slate-100">
                      {col.label}
                      <span className="rounded-full bg-white px-2 text-[11px] text-slate-500 dark:bg-slate-800">{items.length}</span>
                    </p>
                    <p className="text-[11.5px] text-slate-500">{col.hint}</p>
                  </div>
                  <div className="space-y-2">
                    {items.length === 0 && <p className="px-1 py-4 text-center text-[12px] text-slate-400">Kosong</p>}
                    {items.map(({ eq, req }) => (
                      <div key={eq.id} className="rounded-lg border border-line bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                        <Link href={`/equipment/${eq.id}`} className="text-[13px] font-semibold text-ink hover:text-accent hover:underline dark:text-slate-100">
                          {eq.name}
                        </Link>
                        <p className="text-[11.5px] text-slate-500">{[eq.assetNumber, eq.ownerUnit].filter(Boolean).join(", ") || eq.categoryName}</p>
                        <p className={cn("mt-1 text-[12px] font-medium", eq.days < 0 ? "text-signal-expired" : eq.days <= 30 ? "text-signal-soon" : "text-slate-600 dark:text-slate-300")}>
                          {eq.days < 0 ? `Habis ${-eq.days} hari lalu` : `Habis ${eq.days} hari lagi`}, {fmtDate(eq.nextCalibrationDate)}
                        </p>
                        {req && <p className="mt-1 text-[11.5px] text-slate-500">{CAL_LABEL[req.status]} oleh {req.handledBy || req.requestedBy}</p>}
                        <div className="mt-2">
                          {!req && canRequest && (
                            <Button size="sm" variant="outline" onClick={() => setRequestFor(eq.id)}>
                              <Send className="h-3.5 w-3.5" />
                              Ajukan
                            </Button>
                          )}
                          {req && canManage && (
                            <Button size="sm" variant="outline" onClick={() => setFollowUp(req)}>
                              Tindak lanjut
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {tab === "pengajuan" && <RequestList requests={requests} canManage={canManage} onFollowUp={setFollowUp} />}

      {requestFor !== null && <RequestForm equipment={equipment.filter((e) => !latestByEq.has(e.id))} initialId={requestFor} onClose={() => setRequestFor(null)} />}
      {followUp && <FollowUpForm req={followUp} onClose={() => setFollowUp(null)} />}
    </div>
  );
}

function RequestList({ requests, canManage, onFollowUp }: { requests: CalRequest[]; canManage: boolean; onFollowUp: (r: CalRequest) => void }) {
  const [view, setView] = useState<"aktif" | "selesai">("aktif");
  const [q, setQ] = useState("");
  const rows = requests.filter((r) => (view === "aktif" ? CAL_OPEN.includes(r.status) : !CAL_OPEN.includes(r.status)) && (!q || `${r.equipmentName} ${r.assetNumber || ""} ${r.requestedBy}`.toLowerCase().includes(q.toLowerCase())));
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 dark:border-slate-800">
        <SubTabs
          items={[
            { key: "aktif" as const, label: `Berjalan ${requests.filter((r) => CAL_OPEN.includes(r.status)).length}` },
            { key: "selesai" as const, label: `Selesai / ditolak ${requests.filter((r) => !CAL_OPEN.includes(r.status)).length}` },
          ]}
          value={view}
          onChange={setView}
        />
        <div className="w-full sm:w-60">
          <SearchPopoverButton value={q} onChange={setQ} label="Cari pengajuan" placeholder="Nama alat, kode, pengaju" />
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-slate-500">{view === "aktif" ? "Tidak ada pengajuan kalibrasi yang sedang berjalan." : "Belum ada pengajuan yang selesai."}</p>
      ) : (
        <ul className="divide-y divide-line dark:divide-slate-800">
          {rows.map((r) => (
            <li key={r.id} className="px-5 py-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/equipment/${r.equipmentId}`} className="font-semibold text-ink hover:text-accent hover:underline dark:text-slate-100">
                    {r.equipmentName}
                  </Link>
                  <p className="text-[12.5px] text-slate-500">
                    {[r.assetNumber, r.ownerUnit].filter(Boolean).join(", ")}
                    {r.assetNumber || r.ownerUnit ? ", " : ""}diajukan {r.requestedBy} pada {fmtDate(r.createdAt)}
                    {r.requestedDate ? `, diminta ${fmtDate(r.requestedDate)}` : ""}
                  </p>
                  <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-300">{r.reason}</p>
                  <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} className="mt-1 text-[12px] font-semibold text-accent hover:underline">
                    {open === r.id ? "Sembunyikan riwayat" : `Riwayat (${r.log.length})`}
                  </button>
                  {open === r.id && (
                    <ol className="mt-2 space-y-1 border-l-2 border-line pl-3 dark:border-slate-700">
                      {r.log.map((l, i) => (
                        <li key={i} className="text-[12.5px]">
                          <b className="text-ink dark:text-slate-100">{CAL_LABEL[l.status]}</b>
                          <span className="text-slate-500">
                            , {new Date(l.at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" })}, {l.by}
                          </span>
                          <p className="text-slate-600 dark:text-slate-300">{l.note}</p>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
                <div className="flex w-full flex-col items-start gap-2 sm:w-auto sm:shrink-0 sm:items-end">
                  <Pill tone={CAL_TONE[r.status]}>{CAL_LABEL[r.status]}</Pill>
                  {canManage && CAL_OPEN.includes(r.status) && (
                    <Button size="sm" variant="outline" onClick={() => onFollowUp(r)}>
                      Tindak lanjut
                    </Button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function RequestForm({ equipment, initialId, onClose }: { equipment: CalEquipment[]; initialId: string; onClose: () => void }) {
  const { send, busy } = useMonitoringApi();
  const [equipmentId, setEq] = useState(initialId);
  const [reason, setReason] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const eq = equipment.find((e) => e.id === equipmentId);
  async function save() {
    if (!equipmentId) return setError("Pilih alat.");
    const err = await send("POST", "/api/calibration-requests", { equipmentId, reason, requestedDate: date || null }, "Pengajuan kalibrasi terkirim ke pengelola alat.");
    if (err) setError(err);
    else onClose();
  }
  return (
    <Modal isOpen onClose={onClose} title="Ajukan kalibrasi" maxWidth="max-w-lg">
      <div className="space-y-4">
        <div>
          <Label htmlFor="cr-eq">Alat</Label>
          <Select id="cr-eq" value={equipmentId} onChange={(e) => setEq(e.target.value)}>
            <option value="">Pilih alat</option>
            {equipment
              .slice()
              .sort((a, b) => a.days - b.days)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                  {e.assetNumber ? ` (${e.assetNumber})` : ""}, habis {fmtDate(e.nextCalibrationDate)}
                </option>
              ))}
          </Select>
          {eq && <p className="mt-1 text-[12px] text-slate-500">PIC {eq.picName}. Masa berlaku {eq.days < 0 ? `sudah habis ${-eq.days} hari` : `${eq.days} hari lagi`}.</p>}
        </div>
        <div>
          <Label htmlFor="cr-reason">Alasan atau kebutuhan</Label>
          <Textarea id="cr-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: masa berlaku habis bulan depan, alat dipakai untuk project X" />
        </div>
        <div className="max-w-[14rem]">
          <Label htmlFor="cr-date">Tanggal dibutuhkan (opsional)</Label>
          <Input id="cr-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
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

function FollowUpForm({ req, onClose }: { req: CalRequest; onClose: () => void }) {
  const { send, busy } = useMonitoringApi();
  const options = CAL_NEXT[req.status];
  const [status, setStatus] = useState<CalStatus>(options[0]);
  const [note, setNote] = useState("");
  const [last, setLast] = useState(todayInput());
  const [next, setNext] = useState("");
  const [number, setNumber] = useState("");
  const [by, setBy] = useState("");
  const [file, setFile] = useState<FileValue>(EMPTY_FILE);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setError(null);
    if (!note.trim()) return setError("Catatan tindak lanjut wajib diisi.");
    if (status === "SELESAI" && !next) return setError("Isi masa berlaku baru alat.");
    const err = await send(
      "PATCH",
      `/api/calibration-requests/${req.id}`,
      { status, note, ...(status === "SELESAI" ? { lastCalibrationDate: last, nextCalibrationDate: next, calibrationNumber: number || null, calibratedBy: by || null, ...file } : {}) },
      `Pengajuan diperbarui: ${CAL_LABEL[status]}.`
    );
    if (err) setError(err);
    else onClose();
  }
  return (
    <Modal isOpen onClose={onClose} title={`Tindak lanjut: ${req.equipmentName}`} maxWidth="max-w-lg">
      <div className="space-y-4">
        <p className="text-[13px] text-slate-500">
          Status sekarang <b className="text-ink dark:text-slate-100">{CAL_LABEL[req.status]}</b>. Tahap diikuti berurutan dan pengaju menerima email setiap perubahan.
        </p>
        <div>
          <Label htmlFor="fu-status">Tahap berikutnya</Label>
          <Select id="fu-status" value={status} onChange={(e) => setStatus(e.target.value as CalStatus)}>
            {options.map((s) => (
              <option key={s} value={s}>
                {CAL_LABEL[s]}
              </option>
            ))}
          </Select>
          {status === "DIPROSES" && <p className="mt-1 text-[12px] text-slate-500">Email pengingat untuk masa berlaku ini berhenti.</p>}
        </div>
        <div>
          <Label htmlFor="fu-note">Catatan</Label>
          <Textarea id="fu-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: dijadwalkan ke vendor X tanggal 12 Des" />
        </div>
        {status === "SELESAI" && (
          <div className="space-y-3 rounded-lg border border-line p-3 dark:border-slate-800">
            <p className="text-[13px] font-semibold text-ink dark:text-slate-100">Hasil kalibrasi (memperbarui data alat)</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="fu-last">Tanggal kalibrasi</Label>
                <Input id="fu-last" type="date" value={last} onChange={(e) => setLast(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="fu-next">Berlaku sampai</Label>
                <Input id="fu-next" type="date" value={next} onChange={(e) => setNext(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="fu-no">Nomor sertifikat</Label>
                <Input id="fu-no" value={number} onChange={(e) => setNumber(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="fu-by">Lembaga kalibrasi</Label>
                <Input id="fu-by" value={by} onChange={(e) => setBy(e.target.value)} />
              </div>
            </div>
            <FileUploadField value={file} onChange={setFile} label="Sertifikat kalibrasi" folder="equipment" />
          </div>
        )}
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
