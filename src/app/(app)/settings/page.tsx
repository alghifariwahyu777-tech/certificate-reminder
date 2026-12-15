import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { ProjectMonitoringSettingsForm } from "@/components/settings/ProjectMonitoringSettingsForm";
import { getMonitoringThresholds } from "@/lib/project-monitoring";
import { WeeklyReportSettingsForm } from "@/components/settings/WeeklyReportSettingsForm";
import { HrSettingsForm } from "@/components/settings/HrSettingsForm";
import { PageBody } from "@/components/layout/PageBody";
import { can, type Role } from "@/lib/permissions";
import { Notice } from "@/components/ui/Notice";
import { MyBranchSettings } from "@/components/settings/MyBranchSettings";
import { ClientFeaturesForm } from "@/components/settings/ClientFeaturesForm";
import { SampleDataPanel } from "@/components/settings/SampleDataPanel";
import { RabTemplateForm } from "@/components/settings/RabTemplateForm";
import { AiSettingsForm } from "@/components/settings/AiSettingsForm";
import { getAiSettings } from "@/lib/ai/config";
import { getTemplateMeta } from "@/lib/file-templates";
import { getClientFeaturesEnabled } from "@/lib/features";
import { SETTINGS_SECTIONS, visibleGroups } from "@/lib/nav";
import { SAMPLE_ACCOUNTS, SAMPLE_COUNTS } from "@/lib/sample-data";

/**
 * Satu tempat untuk semua yang bukan pekerjaan sehari-hari: pengguna, cabang,
 * kategori, template email, data master, riwayat, lalu pengaturan umum.
 */
export default async function SettingsPage() {
  const session = await getSession();
  const role = (session?.role || "VIEWER") as Role;
  const settings = await prisma.appSettings.findUnique({ where: { id: "default" } });
  const thresholds = await getMonitoringThresholds();
  const clientFeatures = await getClientFeaturesEnabled();
  const rabTemplate = await getTemplateMeta("rab");
  const ai = await getAiSettings();
  const since30 = new Date(Date.now() - 30 * 86_400_000);
  const [aiTotal, aiFailed, aiUsers] = await Promise.all([
    prisma.aiUsageLog.count({ where: { createdAt: { gte: since30 } } }),
    prisma.aiUsageLog.count({ where: { createdAt: { gte: since30 }, ok: false } }),
    prisma.aiUsageLog.groupBy({ by: ["userId"], where: { createdAt: { gte: since30 } } }).then((g) => g.length),
  ]);
  // Pengaturan umum berlaku untuk semua cabang: hanya pengguna pusat yang dapat mengubahnya.
  const me = session ? await prisma.user.findUnique({ where: { id: session.userId }, select: { branch: true } }) : null;
  const myBranch = me?.branch ?? null;
  const isAdmin = can(role, "system");
  const central = !myBranch && isAdmin;
  const list = (v: string | null) => (v || "").split(", ").filter(Boolean).join("\n");
  const sections = visibleGroups(SETTINGS_SECTIONS, { role, isBranchUser: !!myBranch, clientFeatures });

  return (
    <>
      <Navbar title="Pengaturan" subtitle="Pengguna, kategori, template email, data master, dan pengaturan sistem" adminName={session?.name || "Admin"} role={role} />
      <PageBody>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 xl:grid-cols-3">
          {sections.map((group) => (
            <section key={group.label} aria-label={group.label ?? undefined} className="min-w-0 space-y-2">
              <h2 className="text-[13px] font-semibold text-slate-500">{group.label}</h2>
              <div className="overflow-hidden rounded-xl border border-line bg-white dark:border-slate-700 dark:bg-slate-900">
                {group.items.map((item, i) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800 ${i ? "border-t border-line dark:border-slate-700" : ""}`}
                  >
                    <item.icon className="h-4 w-4 shrink-0 text-brand-blue dark:text-sky-300" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-ink dark:text-slate-100">{item.label}</span>
                      {item.description && <span className="block truncate text-xs text-slate-500">{item.description}</span>}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                  </Link>
                ))}
              </div>
            </section>
          ))}
          <section aria-label="Akun saya" className="min-w-0 space-y-2">
            <h2 className="text-[13px] font-semibold text-slate-500">Akun saya</h2>
            <Link href="/profile" className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink dark:text-slate-100">Profil dan kata sandi</span>
                <span className="block text-xs text-slate-500">Ubah nama atau ganti kata sandi</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
            </Link>
          </section>
        </div>

        {isAdmin && (
          <div className="max-w-4xl space-y-6 border-t border-line pt-6 dark:border-slate-700">
            <h2 className="text-base font-semibold text-ink dark:text-slate-100">Pengaturan umum</h2>
            {myBranch && (
              <>
                <MyBranchSettings
                  branchName={myBranch.name}
                  canManage={isAdmin}
                  initial={{ hrReminderRecipients: list(myBranch.hrReminderRecipients), weeklyReportRecipients: list(myBranch.weeklyReportRecipients) }}
                />
                <Notice tone="info">Pengaturan di bawah ini berlaku untuk semua cabang dan diubah oleh pusat.</Notice>
              </>
            )}
            <HrSettingsForm
              canManage={central}
              initial={{ branchCode: settings?.branchCode || "CAB", hrReminderRecipients: (settings?.hrReminderRecipients || "").split(", ").filter(Boolean).join("\n"), contractWarningDays: settings?.contractWarningDays ?? 60, umkMaxAmount: Number(settings?.umkMaxAmount ?? 25000000), umkPerWeek: settings?.umkPerWeek ?? 2 }}
            />
            <ProjectMonitoringSettingsForm canManage={central} initial={thresholds} />
            <WeeklyReportSettingsForm
              canManage={central}
              initial={{
                weeklyReportEnabled: settings?.weeklyReportEnabled ?? false,
                weeklyReportRecipients: (settings?.weeklyReportRecipients || "").split(", ").filter(Boolean).join("\n"),
                weeklyReportDay: settings?.weeklyReportDay ?? 1,
                picUpdateRequestEnabled: settings?.picUpdateRequestEnabled ?? true,
                picUpdateRequestDay: settings?.picUpdateRequestDay ?? 1,
              }}
            />
            {isAdmin && <RabTemplateForm initial={rabTemplate} canManage={central} />}
            {isAdmin && <AiSettingsForm canManage={central} initial={{ ...ai, usage30: { total: aiTotal, failed: aiFailed, users: aiUsers } }} />}
            {isAdmin && <ClientFeaturesForm initial={clientFeatures} canManage={central} />}
            {clientFeatures && <SettingsForm canManage={central} initialWhatsappNumber={settings?.adminWhatsappNumber || ""} />}
            {central && <SampleDataPanel loadedAt={settings?.sampleDataLoadedAt?.toISOString() ?? null} accounts={SAMPLE_ACCOUNTS} counts={SAMPLE_COUNTS} />}
          </div>
        )}
      </PageBody>
    </>
  );
}
