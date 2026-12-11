import { MobileNav } from "./MobileNav";
import { ROLE_LABEL, type Role } from "@/lib/permissions";
import { NotificationBell } from "./NotificationBell";
import { ThemeToggle } from "@/components/ThemeToggle";
import { PageIcon } from "./PageIcon";
import { BranchSwitcher } from "@/components/branch/BranchSwitcher";
import { getSession } from "@/lib/auth";
import { getBranchContext } from "@/lib/branches";
import { getClientFeaturesEnabled } from "@/lib/features";
import { aiAvailability } from "@/lib/ai/config";
import Link from "next/link";
import { GlobalSearch } from "./GlobalSearch";

export async function Navbar({
  title,
  subtitle,
  adminName,
  role = "ADMIN",
}: {
  title: string;
  subtitle?: string;
  adminName: string;
  role?: Role;
}) {
  const session = await getSession();
  const branch = session ? await getBranchContext(session.userId).catch(() => null) : null;
  const clientFeatures = await getClientFeaturesEnabled();
  const ai = await aiAvailability(session);
  const initials = adminName
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b sm:gap-4 border-slate-200 dark:border-slate-800 bg-paper/95 dark:bg-slate-950/95 backdrop-blur px-4 py-3 sm:px-5 sm:py-4 md:px-8">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <MobileNav role={role} isBranchUser={!!branch && !branch.isCentral} clientFeatures={clientFeatures} aiChat={ai.CHAT} />
        <PageIcon />
        <div className="min-w-0">
          <h1 className="truncate text-base font-bold leading-tight text-ink dark:text-slate-100 sm:text-lg" title={typeof title === "string" ? title : undefined}>{title}</h1>
          {subtitle && <p className="mt-0.5 hidden truncate text-xs text-slate-500 sm:block dark:text-slate-400">{subtitle}</p>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
        <GlobalSearch />
        {branch && <BranchSwitcher isCentral={branch.isCentral} activeId={branch.active?.id || null} branches={branch.branches} />}
        <ThemeToggle />
        <NotificationBell />
        <Link href="/profile" title="Profil dan ganti kata sandi" className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 hover:bg-slate-100 dark:hover:bg-slate-800">
          <div className="hidden sm:block text-right">
            <p className="text-sm font-medium text-ink dark:text-slate-100 leading-tight">{adminName}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
              {ROLE_LABEL[role] ?? role}
            </p>
          </div>
          <div className="h-9 w-9 rounded-full bg-brand-blueDark text-white flex items-center justify-center text-xs font-semibold">
            {initials || "AD"}
          </div>
        </Link>
      </div>
    </header>
  );
}
