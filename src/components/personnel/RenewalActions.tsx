"use client";

import { useState } from "react";
import { Ban, RefreshCcw, RotateCcw, Hourglass } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { EMPTY_FILE, FileUploadField, FormError, todayInput, useMonitoringApi, type FileValue } from "@/components/project/monitoring/shared";

type Cert = { id: string; certificationName: string; employeeName: string; renewalStatus: string | null; issuingBody?: string | null };

/**
 * Keputusan dan proses perpanjangan sertifikasi (sumber: SIMOB, disederhanakan):
 * Perpanjang = langsung catat sertifikat baru; Tandai perlu = antre, pengingat berhenti; Tidak perlu = keluar dari pengingat.
 */
export function RenewalActions({ cert, compact = false }: { cert: Cert; compact?: boolean }) {
  const { send, busy } = useMonitoringApi();
  const [renew, setRenew] = useState(false);
  const [skip, setSkip] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function decide(action: "PERLU" | "TIDAK_PERLU" | "BATAL") {
    setError(null);
    const msg = action === "PERLU" ? "Ditandai perlu diperpanjang." : action === "TIDAK_PERLU" ? "Ditandai tidak perlu diperpanjang." : "Keputusan dibatalkan.";
    const err = await send("POST", `/api/personnel-certifications/${cert.id}/renewal`, { action, note }, msg);
    if (err) setError(err);
    else setSkip(false);
  }

  if (cert.renewalStatus === "DIPERPANJANG") return null;
  const size = compact ? "sm" : "sm";
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {cert.renewalStatus === "TIDAK_PERLU" ? (
        <Button size={size} variant="outline" isLoading={busy} onClick={() => decide("BATAL")}>
          <RotateCcw className="h-4 w-4" />
          Batalkan keputusan
        </Button>
      ) : (
        <>
          <Button size={size} onClick={() => setRenew(true)}>
            <RefreshCcw className="h-4 w-4" />
            Perpanjang
          </Button>
          {cert.renewalStatus === "MENUNGGU" ? (
            <Button size={size} variant="outline" isLoading={busy} onClick={() => decide("BATAL")}>
              <RotateCcw className="h-4 w-4" />
              Batal antre
            </Button>
          ) : (
            <Button size={size} variant="outline" isLoading={busy} onClick={() => decide("PERLU")} title="Pengingat berhenti; sertifikat baru dicatat setelah terbit">
              <Hourglass className="h-4 w-4" />
              Tandai perlu
            </Button>
          )}
          <Button size={size} variant="outline" onClick={() => setSkip(true)}>
            <Ban className="h-4 w-4" />
            Tidak perlu
          </Button>
        </>
      )}
      {error && !skip && <p className="w-full text-right text-[12px] text-signal-expired">{error}</p>}

      {skip && (
        <Modal isOpen onClose={() => setSkip(false)} title="Tidak perlu diperpanjang?" maxWidth="max-w-md">
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {cert.certificationName} milik {cert.employeeName} keluar dari daftar perpanjangan dan tidak diingatkan lagi.
            </p>
            <div>
              <Label htmlFor="rn-note">Alasan (opsional)</Label>
              <Input id="rn-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: kompetensi tidak dipakai lagi" />
            </div>
            <FormError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSkip(false)}>
                Batal
              </Button>
              <Button isLoading={busy} onClick={() => decide("TIDAK_PERLU")}>
                Ya, tidak perlu
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {renew && <RenewForm cert={cert} onClose={() => setRenew(false)} />}
    </div>
  );
}

function RenewForm({ cert, onClose }: { cert: Cert; onClose: () => void }) {
  const { send, busy } = useMonitoringApi();
  const [issueDate, setIssue] = useState(todayInput());
  const [expiryDate, setExpiry] = useState("");
  const [lifetime, setLifetime] = useState(false);
  const [number, setNumber] = useState("");
  const [issuer, setIssuer] = useState(cert.issuingBody || "");
  const [cost, setCost] = useState("");
  const [invoice, setInvoice] = useState("");
  const [file, setFile] = useState<FileValue>(EMPTY_FILE);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setError(null);
    if (!lifetime && !expiryDate) return setError("Isi tanggal berakhir baru, atau centang berlaku selamanya.");
    const err = await send(
      "POST",
      `/api/personnel-certifications/${cert.id}/renew`,
      { issueDate, expiryDate: lifetime ? undefined : expiryDate, isLifetime: lifetime, certificationNumber: number, issuingBody: issuer, cost: cost ? Number(cost.replace(/\./g, "")) : null, invoiceNumber: invoice, ...file },
      "Sertifikasi berhasil diperpanjang."
    );
    if (err) setError(err);
    else onClose();
  }
  return (
    <Modal isOpen onClose={onClose} title="Perpanjang sertifikasi" maxWidth="max-w-lg">
      <div className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          <b className="text-ink dark:text-slate-100">{cert.certificationName}</b>, {cert.employeeName}. Data lama tetap tersimpan sebagai riwayat.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="rw-issue">Tanggal terbit baru</Label>
            <Input id="rw-issue" type="date" value={issueDate} onChange={(e) => setIssue(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="rw-exp">Berlaku sampai</Label>
            <Input id="rw-exp" type="date" disabled={lifetime} value={expiryDate} onChange={(e) => setExpiry(e.target.value)} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" className="rounded border-slate-300" checked={lifetime} onChange={(e) => setLifetime(e.target.checked)} />
          Berlaku selamanya
        </label>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="rw-no">Nomor sertifikat baru</Label>
            <Input id="rw-no" value={number} onChange={(e) => setNumber(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="rw-iss">Penyelenggara</Label>
            <Input id="rw-iss" value={issuer} onChange={(e) => setIssuer(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="rw-cost">Biaya (Rp)</Label>
            <Input id="rw-cost" inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="rw-inv">Nomor invoice</Label>
            <Input id="rw-inv" value={invoice} onChange={(e) => setInvoice(e.target.value)} />
          </div>
        </div>
        <FileUploadField value={file} onChange={setFile} label="Sertifikat baru" folder="personnel" />
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button isLoading={busy} onClick={save}>
            Simpan perpanjangan
          </Button>
        </div>
      </div>
    </Modal>
  );
}
