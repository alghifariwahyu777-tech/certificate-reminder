"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input, Label, Select } from "@/components/ui/Input";
import { SearchPopoverButton } from "@/components/ui/SearchPopoverButton";
import { FormError, SubTabs, useMonitoringApi } from "@/components/project/monitoring/shared";
import { Pill } from "@/components/hr/ui";

type Account = { code: string; name: string; section: string; sectionName: string; subName: string | null; isCost: boolean; active: boolean; used: number };
type Center = { code: string; name: string; active: boolean };
type Porto = { id: string; kind: string; code: string; name: string; abbr: string | null; parentId: string | null };
type Tab = "akun" | "segmen" | "portofolio";

/** Master COA korporat: diubah di sini, bukan di kode (sumber: KOMPAS Master.gs, saveMaster_impl). */
export function CoaMaster({ accounts, centers, portfolios, canManage }: { accounts: Account[]; centers: Center[]; portfolios: Porto[]; canManage: boolean }) {
  const [tab, setTab] = useState<Tab>("akun");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<{ kind: "ACCOUNT" | "CENTER"; code: string; name: string; section: string; active: boolean; create: boolean } | null>(null);
  const t = q.trim().toLowerCase();
  const sections = useMemo(() => {
    const m = new Map<string, Account[]>();
    for (const a of accounts.filter((a) => !t || `${a.code} ${a.name} ${a.subName || ""}`.toLowerCase().includes(t))) {
      const k = `${a.section}|${a.sectionName}`;
      m.set(k, [...(m.get(k) ?? []), a]);
    }
    return [...m.entries()];
  }, [accounts, t]);
  const kids = (id: string | null) => portfolios.filter((p) => p.parentId === id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SubTabs<Tab>
          items={[
            { key: "akun", label: `Akun ${accounts.length}` },
            { key: "segmen", label: `Segmen 4 ${centers.length}` },
            { key: "portofolio", label: `Portofolio dan jasa ${portfolios.filter((p) => p.kind === "JASA").length}` },
          ]}
          value={tab}
          onChange={setTab}
        />
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-60">
            <SearchPopoverButton value={q} onChange={setQ} label="Cari" placeholder="Kode atau nama" />
          </div>
          {canManage && tab !== "portofolio" && (
            <Button size="sm" onClick={() => setEdit({ kind: tab === "akun" ? "ACCOUNT" : "CENTER", code: "", name: "", section: "IV", active: true, create: true })}>
              <Plus className="h-4 w-4" />
              Tambah
            </Button>
          )}
        </div>
      </div>
      <p className="text-[13px] text-slate-500">Akun dan segmen 4 dipakai untuk memeriksa setiap baris realisasi biaya. Akun yang sudah dipakai cukup dinonaktifkan; data lama tetap utuh.</p>

      {tab === "akun" &&
        sections.map(([k, list]) => {
          const [sec, name] = k.split("|");
          return (
            <Card key={k}>
              <div className="border-b border-line px-5 py-2.5 text-[13px] font-semibold text-ink dark:border-slate-800 dark:text-slate-100">
                {sec === "NER" ? "Akun non-biaya (kas, bank, penyesuaian)" : `${sec}. ${name}`} <span className="font-normal text-slate-500">{list.length} akun</span>
              </div>
              <ul className="divide-y divide-line dark:divide-slate-800">
                {list.slice(0, sec === "NER" && !t ? 25 : 500).map((a) => (
                  <li key={a.code} className="flex items-center justify-between gap-3 px-5 py-2 text-[13px]">
                    <span className="min-w-0">
                      <b className="mr-2 font-mono text-ink dark:text-slate-100">{a.code}</b>
                      {a.name}
                      {a.subName && <span className="text-slate-400">, {a.subName}</span>}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {a.used > 0 && <span className="text-[11.5px] text-slate-400">{a.used} baris</span>}
                      {!a.active && <Pill tone="muted">Nonaktif</Pill>}
                      {canManage && (
                        <button type="button" aria-label="Ubah akun" onClick={() => setEdit({ kind: "ACCOUNT", code: a.code, name: a.name, section: a.section, active: a.active, create: false })} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-accent dark:hover:bg-slate-800">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </span>
                  </li>
                ))}
                {sec === "NER" && !t && list.length > 25 && <li className="px-5 py-2 text-[12px] text-slate-400">Gunakan pencarian untuk melihat {list.length - 25} akun lainnya.</li>}
              </ul>
            </Card>
          );
        })}

      {tab === "segmen" && (
        <Card>
          <ul className="divide-y divide-line dark:divide-slate-800">
            {centers.filter((c) => !t || `${c.code} ${c.name}`.toLowerCase().includes(t)).map((c) => (
              <li key={c.code} className="flex items-center justify-between gap-3 px-5 py-2 text-[13px]">
                <span>
                  <b className="mr-2 font-mono text-ink dark:text-slate-100">{c.code}</b>
                  {c.name}
                  {c.code === "00" && <span className="text-slate-400">, untuk pengembalian dana dan penyesuaian (tanpa project)</span>}
                </span>
                <span className="flex items-center gap-2">
                  {!c.active && <Pill tone="muted">Nonaktif</Pill>}
                  {canManage && (
                    <button type="button" aria-label="Ubah segmen" onClick={() => setEdit({ kind: "CENTER", code: c.code, name: c.name, section: "", active: c.active, create: false })} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-accent dark:hover:bg-slate-800">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {tab === "portofolio" && (
        <div className="grid gap-3 lg:grid-cols-2">
          {kids(null).map((p) => (
            <Card key={p.id} className="p-4">
              <p className="text-[14px] font-semibold text-ink dark:text-slate-100">
                {p.name} <span className="font-normal text-slate-500">({p.abbr}, segmen 7: {p.code})</span>
              </p>
              <ul className="mt-2 space-y-2">
                {kids(p.id).map((s) => (
                  <li key={s.id}>
                    <p className="text-[13px] font-medium text-ink dark:text-slate-200">{s.name} <span className="text-slate-400">({s.code})</span></p>
                    <ul className="ml-4 list-disc text-[12.5px] text-slate-600 dark:text-slate-400">
                      {kids(s.id).filter((j) => !t || `${j.code} ${j.name}`.toLowerCase().includes(t)).map((j) => (
                        <li key={j.id}>
                          <span className="font-mono text-[11.5px]">{j.code}</span> {j.name}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}

      {edit && <EditForm value={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function EditForm({ value, onClose }: { value: { kind: "ACCOUNT" | "CENTER"; code: string; name: string; section: string; active: boolean; create: boolean }; onClose: () => void }) {
  const { send, busy } = useMonitoringApi();
  const [v, setV] = useState(value);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    const err = await send("POST", "/api/coa", v, "Master diperbarui.");
    if (err) setError(err);
    else onClose();
  }
  return (
    <Modal isOpen onClose={onClose} title={`${v.create ? "Tambah" : "Ubah"} ${v.kind === "ACCOUNT" ? "akun" : "segmen 4"}`} maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="m-code">Kode</Label>
            <Input id="m-code" value={v.code} disabled={!v.create} onChange={(e) => setV({ ...v, code: e.target.value.replace(/\D/g, "").slice(0, v.kind === "ACCOUNT" ? 4 : 2) })} />
          </div>
          <div className="col-span-2">
            <Label htmlFor="m-name">Nama</Label>
            <Input id="m-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
          </div>
          {v.kind === "ACCOUNT" && v.create && (
            <div className="col-span-3">
              <Label htmlFor="m-sec">Seksi</Label>
              <Select id="m-sec" value={v.section} onChange={(e) => setV({ ...v, section: e.target.value })}>
                {["I", "II", "III", "IV", "V", "VI", "VII", "IX", "X", "NER"].map((s) => (
                  <option key={s} value={s}>
                    {s === "NER" ? "Non biaya" : `Seksi ${s}`}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" className="rounded border-slate-300" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />
          Aktif (bisa dipilih saat mencatat biaya)
        </label>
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
