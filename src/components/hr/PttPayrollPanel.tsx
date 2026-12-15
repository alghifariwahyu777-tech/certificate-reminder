import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Card, CardHead } from "@/components/ui/Card";

const idr = (n: number) => `Rp ${Math.round(n).toLocaleString("id-ID")}`;
const monthName = (p: string) => new Date(`${p}-01T00:00:00Z`).toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });

/**
 * Payroll PTT proyek untuk HC: total per project per bulan, diambil dari Realisasi Biaya (dokumen Payroll PTT).
 * Hanya untuk peran yang boleh melihat upah (Admin, HC, Keuangan).
 */
export async function PttPayrollPanel() {
  const lines = await prisma.costDocumentLine.findMany({
    where: { costCenter: { not: "00" }, document: { type: "PTT", status: { not: "BATAL" } } },
    select: { amount: true, projectId: true, project: { select: { projectNumber: true, projectName: true } }, document: { select: { period: true } } },
    orderBy: { document: { period: "desc" } },
    take: 3000,
  });
  const periods = Array.from(new Set(lines.map((l) => l.document.period))).sort().reverse().slice(0, 6);
  if (!periods.length) {
    return (
      <Card>
        <CardHead title="Payroll PTT proyek" description="Total payroll PTT per project per bulan dari menu Realisasi Biaya." />
        <p className="px-5 pb-5 pt-2 text-sm text-slate-500">Belum ada payroll PTT proyek yang dicatat. Keuangan mencatatnya di Realisasi Biaya, tab Payroll PTT.</p>
      </Card>
    );
  }
  const last = periods[0];
  const byProject = new Map<string, { name: string; amount: number }>();
  for (const l of lines.filter((x) => x.document.period === last && x.projectId)) {
    const k = l.projectId!;
    const cur = byProject.get(k) ?? { name: `${l.project?.projectNumber ?? ""} ${l.project?.projectName ?? ""}`.trim(), amount: 0 };
    cur.amount += Number(l.amount);
    byProject.set(k, cur);
  }
  const rows = Array.from(byProject.values()).sort((a, b) => b.amount - a.amount);
  const totals = periods.map((p) => {
    const ls = lines.filter((l) => l.document.period === p);
    return { p, amount: ls.reduce((s, l) => s + Number(l.amount), 0), projects: new Set(ls.map((l) => l.projectId).filter(Boolean)).size };
  });
  return (
    <Card>
      <CardHead
        title="Payroll PTT proyek"
        description="Total payroll PTT per project per bulan, dari dokumen Payroll PTT di Realisasi Biaya."
        action={<Link href="/projects/costs" className="text-[13px] font-semibold text-accent hover:underline">Buka Realisasi Biaya</Link>}
      />
      <div className="grid gap-5 px-5 pb-5 pt-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-slate-500">
                <th className="py-1.5 pr-3 font-medium">Periode</th>
                <th className="px-3 py-1.5 text-right font-medium">Project</th>
                <th className="py-1.5 pl-3 text-right font-medium">Total payroll</th>
              </tr>
            </thead>
            <tbody>
              {totals.map((t) => (
                <tr key={t.p} className="border-t border-line/70 dark:border-slate-800/60">
                  <td className="py-1.5 pr-3">{monthName(t.p)}</td>
                  <td className="px-3 py-1.5 text-right">{t.projects}</td>
                  <td className="whitespace-nowrap py-1.5 pl-3 text-right font-semibold">{idr(t.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="overflow-x-auto">
          <p className="mb-1 text-[12px] font-medium text-slate-500">Rincian {monthName(last)}</p>
          <table className="w-full text-[13px]">
            <tbody>
              {rows.map((r) => (
                <tr key={r.name} className="border-t border-line/70 first:border-t-0 dark:border-slate-800/60">
                  <td className="py-1.5 pr-3">{r.name}</td>
                  <td className="whitespace-nowrap py-1.5 pl-3 text-right">{idr(r.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Card>
  );
}
