import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { PageBody } from "@/components/layout/PageBody";
import { can } from "@/lib/permissions";
import { ensureCoaMaster } from "@/lib/coa";
import { CoaMaster } from "@/components/project/CoaMaster";

export default async function AccountsPage() {
  const session = await getSession();
  await ensureCoaMaster();
  const [accounts, centers, portfolios, usage] = await Promise.all([
    prisma.coaAccount.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.costCenterCode.findMany({ orderBy: { code: "asc" } }),
    prisma.masterPortfolio.findMany({ orderBy: [{ kind: "asc" }, { code: "asc" }] }),
    prisma.costDocumentLine.groupBy({ by: ["accountCode"], _count: { _all: true } }),
  ]);
  const used = Object.fromEntries(usage.map((u) => [u.accountCode, u._count._all]));
  return (
    <>
      <Navbar title="Master Akun" subtitle="Bagan akun (COA), segmen 4, serta portofolio dan jenis jasa korporat" adminName={session?.name || "Admin"} role={session?.role || "ADMIN"} />
      <PageBody>
        <CoaMaster
          canManage={can(session?.role, "system")}
          accounts={accounts.map((a) => ({ code: a.code, name: a.name, section: a.section, sectionName: a.sectionName, subName: a.subName, isCost: a.isCost, active: a.active, used: used[a.code] ?? 0 }))}
          centers={centers}
          portfolios={portfolios.map((p) => ({ id: p.id, kind: p.kind, code: p.code, name: p.name, abbr: p.abbr, parentId: p.parentId }))}
        />
      </PageBody>
    </>
  );
}
