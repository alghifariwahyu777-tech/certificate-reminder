import Link from "next/link";
import { ArrowRight, CheckCircle2, ListChecks } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { OWNER_LABEL, OWNER_ORDER, type TaskOwner } from "@/lib/project-tasks";
import type { Task } from "@/lib/tasks";
import { cn } from "@/lib/utils";

/**
 * Hal pertama di Dasbor: pekerjaan bagian pengguna sendiri (sumber yang sama dengan Tugas Saya),
 * plus jumlah tugas bagian lain agar semua tahu apa yang sedang ditunggu.
 */
export function MyTasksCard({ tasks, mine, myProjectIds }: { tasks: Task[]; mine: TaskOwner | null; myProjectIds?: string[] }) {
  // PIC yang tertaut ke project: tugas project hanya dari project yang ia pegang
  const mySet = myProjectIds && myProjectIds.length ? new Set(myProjectIds) : null;
  const own = (mine ? tasks.filter((t) => t.owner === mine) : tasks).filter((t) => !mySet || !t.projectId || mySet.has(t.projectId));
  const sorted = [...own].sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "bad" ? -1 : 1));
  const urgent = own.filter((t) => t.tone === "bad").length;
  const others = OWNER_ORDER.filter((o) => o !== mine)
    .map((o) => ({ o, n: tasks.filter((t) => t.owner === o).length }))
    .filter((x) => x.n > 0);
  const title = mySet ? "Tugas Anda" : mine ? `Tugas ${OWNER_LABEL[mine]}` : "Tugas semua bagian";

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg bg-accent/10 text-accent">
            <ListChecks className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold text-ink dark:text-slate-100">{title}</h2>
            <p className="text-[12.5px] text-slate-500">
              {own.length === 0 ? "Tidak ada yang perlu dikerjakan saat ini." : `${own.length} tugas${urgent ? `, ${urgent} mendesak` : ""}${mySet ? ` dari ${mySet.size} project yang Anda pegang` : ""}. Tugas hilang sendiri setelah datanya diperbarui.`}
            </p>
          </div>
        </div>
        <Link href={mine ? `/tasks#${mine}` : "/tasks"} className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent hover:underline">
          Lihat semua tugas
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      {own.length === 0 ? (
        <p className="flex items-center gap-2 px-5 pb-4 pt-3 text-sm text-slate-500">
          <CheckCircle2 className="h-4 w-4 text-signal-active" />
          Semua beres untuk bagian Anda.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-line px-5 dark:divide-slate-800">
          {sorted.slice(0, 5).map((t) => (
            <li key={t.key}>
              <Link href={t.href} className="group flex items-start gap-2.5 py-2.5">
                <span className={cn("mt-[7px] h-2 w-2 shrink-0 rounded-full", t.tone === "bad" ? "bg-signal-expiredBar" : "bg-signal-soonBar")} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium text-ink group-hover:text-accent dark:text-slate-100">{t.subject}</span>
                  <span className="block text-[12.5px] text-slate-500">{t.title}</span>
                </span>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-slate-300 group-hover:text-accent" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {(own.length > 5 || others.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3 text-[12.5px] text-slate-500 dark:border-slate-800">
          {own.length > 5 && <span>{own.length - 5} tugas lain di halaman Tugas Saya.</span>}
          {others.length > 0 && (
            <>
              <span>Bagian lain:</span>
              {others.map(({ o, n }) => (
                <Link key={o} href={`/tasks#${o}`} className="rounded-full border border-line px-2.5 py-0.5 font-medium text-slate-600 hover:border-accent hover:text-accent dark:border-slate-700 dark:text-slate-300">
                  {OWNER_LABEL[o]} {n}
                </Link>
              ))}
            </>
          )}
        </div>
      )}
    </Card>
  );
}
