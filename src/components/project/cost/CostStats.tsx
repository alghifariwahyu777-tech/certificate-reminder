"use client";

import { Building2, CalendarRange, FileStack, HandCoins, Link2, Plane, Receipt, ShoppingCart, Timer, Truck, Users, Wallet } from "lucide-react";
import { StatCard, StatGrid } from "@/components/ui/Stat";
import { idr } from "@/components/hr/ui";
import { formatRupiah } from "@/lib/project-monitoring-shared";
import { procSummary } from "@/lib/rbo-shared";
import type { CostDoc, DocType } from "@/components/project/CostDocuments";
import { docTotal, procItems, TYPE_LABEL } from "@/components/project/cost/shared";

const rpShort = (n: number) => formatRupiah(n, true);
/** Bulan realisasi dokumen: periode untuk PTT/SPPD, tanggal perjab untuk UMK, tanggal dokumen untuk lainnya. */
export const docMonth = (d: CostDoc) => (d.type === "PTT" || d.type === "SPPD" ? d.period : (d.settledAt ?? d.docDate).slice(0, 7));

/** Ringkasan di atas daftar: isinya mengikuti jenis dokumen yang sedang dibuka (seperti dasbor RBO KOMPAS). */
export function CostStats({ view, docs: scoped, all }: { view: DocType | "SEMUA" | "BATAL"; docs: CostDoc[]; all: CostDoc[] }) {
  const docs = view === "SEMUA" || view === "BATAL" ? scoped : scoped.filter((d) => d.type === view);
  const now = new Date(Date.now() + 8 * 3600000);
  const month = now.toISOString().slice(0, 7);
  const year = month.slice(0, 4);
  const monthName = now.toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });
  const active = docs.filter((d) => d.status !== "BATAL");
  const counted = active.filter((d) => d.status !== "TERBUKA");
  const sum = (ds: CostDoc[]) => ds.reduce((s, d) => s + docTotal(d), 0);
  const inMonth = (ds: CostDoc[]) => ds.filter((d) => docMonth(d) === month);
  const inYear = (ds: CostDoc[]) => ds.filter((d) => docMonth(d).startsWith(year));

  if (view === "BATAL") {
    const cancelled = docs.filter((d) => d.status === "BATAL");
    return (
      <StatGrid cols={3}>
        <StatCard icon={FileStack} label="Dokumen dibatalkan" value={`${cancelled.length} dokumen`} sub="Tidak dihitung sebagai realisasi" />
        <StatCard icon={Wallet} label="Nilai yang dibatalkan" value={rpShort(cancelled.reduce((s, d) => s + (d.type === "PR" ? d.amount ?? 0 : d.type === "UMK" && !d.lines.length ? d.amount ?? 0 : docTotal(d)), 0))} sub="Nilai dokumen saat dibatalkan" />
        <StatCard icon={CalendarRange} label="Dibatalkan tahun ini" value={`${cancelled.filter((d) => d.docDate.startsWith(year)).length} dokumen`} sub="Bisa dipulihkan dari daftar" />
      </StatGrid>
    );
  }

  if (view === "UMK") {
    const open = active.filter((d) => d.status === "TERBUKA");
    const late = open.filter((d) => Date.parse(d.docDate) < Date.now() - 7 * 86400000);
    const settledMonth = inMonth(counted);
    return (
      <StatGrid cols={4}>
        <StatCard icon={HandCoins} label="UMK belum diperjab" tone={open.length ? "warn" : "good"} value={`${open.length} UMK`} sub={open.length ? `Nilai ${idr(open.reduce((s, d) => s + (d.amount || 0), 0))}` : "Semua UMK sudah diperjab"} />
        <StatCard icon={Timer} label="Lewat seminggu" tone={late.length ? "bad" : "good"} value={`${late.length} UMK`} sub="Menahan pengajuan UMK berikutnya" />
        <StatCard icon={Receipt} label="Diperjab bulan ini" value={rpShort(sum(settledMonth))} hint={idr(sum(settledMonth))} sub={`${settledMonth.length} perjab, ${monthName}`} />
        <StatCard icon={Wallet} label={`Realisasi UMK ${year}`} value={rpShort(sum(inYear(counted)))} hint={idr(sum(inYear(counted)))} sub={`${inYear(counted).length} perjab tahun ini`} />
      </StatGrid>
    );
  }

  if (view === "PR") {
    const groups = active.map((d) => ({ d, s: procSummary(procItems(d)) }));
    const needLink = groups.filter((g) => g.s.linked < g.s.items);
    const needBpg = groups.filter((g) => g.s.final < g.s.items);
    const recognizedLinked = active.reduce((s, d) => s + d.lines.filter((l) => l.projectId && l.accountCode).reduce((a, l) => a + l.amount, 0), 0);
    const withPo = groups.filter((g) => g.s.withPo > 0);
    return (
      <StatGrid cols={4}>
        <StatCard icon={ShoppingCart} label="Total nilai PR" value={rpShort(groups.reduce((s, g) => s + g.s.prTotal, 0))} hint={idr(groups.reduce((s, g) => s + g.s.prTotal, 0))} sub={`${groups.length} PR, ${groups.reduce((s, g) => s + g.s.items, 0)} item`} />
        <StatCard icon={Wallet} label="Biaya diakui di RAB" tone="accent" value={rpShort(recognizedLinked)} hint={idr(recognizedLinked)} sub="PR, lalu PO setelah BPG; item yang sudah ditautkan" />
        <StatCard icon={Link2} label="Perlu ditautkan ke RAB" tone={needLink.length ? "warn" : "good"} value={`${needLink.length} PR`} sub={`${needBpg.length} PR menunggu BPG`} />
        <StatCard icon={Receipt} label="Total nilai PO" value={rpShort(groups.reduce((s, g) => s + g.s.poTotal, 0))} hint={idr(groups.reduce((s, g) => s + g.s.poTotal, 0))} sub={`${withPo.length} PR sudah ada PO`} />
      </StatGrid>
    );
  }

  if (view === "VENDOR") {
    const yearDocs = inYear(counted);
    const byVendor = new Map<string, number>();
    yearDocs.forEach((d) => byVendor.set(d.vendor || "-", (byVendor.get(d.vendor || "-") ?? 0) + docTotal(d)));
    const top = Array.from(byVendor.entries()).sort((a, b) => b[1] - a[1])[0];
    return (
      <StatGrid cols={4}>
        <StatCard icon={Wallet} label="Tagihan bulan ini" value={rpShort(sum(inMonth(counted)))} hint={idr(sum(inMonth(counted)))} sub={`${inMonth(counted).length} tagihan, ${monthName}`} />
        <StatCard icon={CalendarRange} label={`Total tagihan ${year}`} value={rpShort(sum(yearDocs))} hint={idr(sum(yearDocs))} sub={`${yearDocs.length} tagihan`} />
        <StatCard icon={Truck} label="Vendor terbesar" value={<span className="block truncate text-[17px] leading-7">{top ? top[0] : "-"}</span>} sub={top ? `${idr(top[1])} tahun ini` : "Belum ada tagihan"} />
        <StatCard icon={Building2} label="Jumlah vendor" value={`${byVendor.size} vendor`} sub={`Rata-rata ${idr(yearDocs.length ? sum(yearDocs) / yearDocs.length : 0)} per tagihan`} />
      </StatGrid>
    );
  }

  if (view === "PTT") {
    const periods = Array.from(new Set(counted.map((d) => d.period))).sort();
    const last = periods[periods.length - 1];
    const lastDocs = counted.filter((d) => d.period === last);
    const lastTotal = sum(lastDocs);
    const projects = new Set(lastDocs.flatMap((d) => d.lines.filter((l) => l.projectId && l.costCenter !== "00").map((l) => l.projectId)));
    const label = last ? new Date(`${last}-01T00:00:00Z`).toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }) : "-";
    return (
      <StatGrid cols={4}>
        <StatCard icon={Wallet} label="Payroll PTT terakhir" value={rpShort(lastTotal)} hint={idr(lastTotal)} sub={last ? `Periode ${label}` : "Belum ada payroll"} />
        <StatCard icon={Building2} label="Project dibayar" value={`${projects.size} project`} sub={last ? `Periode ${label}` : "-"} />
        <StatCard icon={Users} label="Rata-rata per project" value={rpShort(projects.size ? lastTotal / projects.size : 0)} hint={idr(projects.size ? lastTotal / projects.size : 0)} sub="Total payroll dibagi jumlah project" />
        <StatCard icon={CalendarRange} label={`Payroll PTT ${year}`} value={rpShort(sum(inYear(counted)))} hint={idr(sum(inYear(counted)))} sub={`${new Set(inYear(counted).map((d) => d.period)).size} bulan tercatat`} />
      </StatGrid>
    );
  }

  if (view === "SPPD") {
    const yearDocs = inYear(counted);
    const people = new Set(yearDocs.flatMap((d) => d.lines.map((l) => l.employeeId).filter(Boolean)));
    return (
      <StatGrid cols={4}>
        <StatCard icon={Plane} label="SPPD bulan ini" value={rpShort(sum(inMonth(counted)))} hint={idr(sum(inMonth(counted)))} sub={monthName} />
        <StatCard icon={CalendarRange} label={`Total SPPD ${year}`} value={rpShort(sum(yearDocs))} hint={idr(sum(yearDocs))} sub={`${yearDocs.reduce((s, d) => s + d.lines.length, 0)} perjalanan`} />
        <StatCard icon={Users} label="Pegawai berangkat" value={`${people.size} pegawai`} sub={`Tahun ${year}`} />
        <StatCard icon={Wallet} label="Rata-rata per pegawai" value={rpShort(people.size ? sum(yearDocs) / people.size : 0)} hint={idr(people.size ? sum(yearDocs) / people.size : 0)} sub={`Tahun ${year}`} />
      </StatGrid>
    );
  }

  // Semua jenis
  const yearAll = inYear(counted);
  const byType = new Map<DocType, number>();
  yearAll.forEach((d) => byType.set(d.type, (byType.get(d.type) ?? 0) + docTotal(d)));
  const topType = Array.from(byType.entries()).sort((a, b) => b[1] - a[1])[0];
  const yearSum = sum(yearAll);
  const openUmk = all.filter((d) => d.type === "UMK" && d.status === "TERBUKA");
  const prToLink = all.filter((d) => d.type === "PR" && d.status !== "BATAL" && d.lines.some((l) => !l.projectId || !l.accountCode));
  return (
    <StatGrid cols={4}>
      <StatCard icon={Wallet} label="Realisasi bulan ini" value={rpShort(sum(inMonth(counted)))} hint={idr(sum(inMonth(counted)))} sub={`Semua jenis, ${monthName}`} />
      <StatCard icon={CalendarRange} label={`Realisasi ${year}`} value={rpShort(yearSum)} hint={idr(yearSum)} sub={`${yearAll.length} dokumen tahun ini`} />
      <StatCard icon={FileStack} label="Porsi terbesar" value={topType ? TYPE_LABEL[topType[0]] : "-"} sub={topType && yearSum ? `${Math.round((topType[1] / yearSum) * 100)}% dari realisasi ${year}` : "Belum ada realisasi"} />
      <StatCard icon={HandCoins} label="Perlu ditindaklanjuti" tone={openUmk.length || prToLink.length ? "warn" : "good"} value={`${openUmk.length + prToLink.length} dokumen`} sub={`${openUmk.length} UMK belum diperjab, ${prToLink.length} PR belum ditautkan`} />
    </StatGrid>
  );
}
