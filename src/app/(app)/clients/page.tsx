import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { ClientManager } from "@/components/client/ClientManager";
import { PageBody } from "@/components/layout/PageBody";
import { can } from "@/lib/permissions";
import { getClientFeaturesEnabled } from "@/lib/features";


export default async function ClientsPage() {
  const session = await getSession();
  const clientFeatures = await getClientFeaturesEnabled();
  const [clients, projects] = await Promise.all([
    prisma.client.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { certificates: true } }, branch: { select: { name: true } } } }),
    prisma.project.findMany({
      where: { deletedAt: null, status: { not: "CANCELLED" } },
      select: {
        clientId: true,
        projectName: true,
        status: true,
        contractValue: true,
        startDate: true,
        targetEndDate: true,
        createdAt: true,
        terms: { where: { status: "INVOICED" }, select: { amount: true, paidAmount: true } },
      },
    }),
  ]);
  // riwayat kerja sama dari project yang tertaut ke klien ini
  const byClient = new Map<string, typeof projects>();
  for (const p of projects) if (p.clientId) byClient.set(p.clientId, [...(byClient.get(p.clientId) ?? []), p]);

  return (
    <>
      <Navbar title="Daftar Klien" subtitle="Klien yang pernah dan sedang memakai jasa Sucofindo" adminName={session?.name || "Admin"} role={session?.role || "ADMIN"} />
      <PageBody>
        <ClientManager
          canManage={can(session?.role, "client")}
          showPortal={clientFeatures}
          initialClients={clients.map((c) => {
            const mine = (byClient.get(c.id) ?? []).sort((a, b) => (b.startDate ?? b.createdAt).getTime() - (a.startDate ?? a.createdAt).getTime());
            const years = mine.map((p) => (p.startDate ?? p.createdAt).getFullYear());
            return {
              id: c.id,
              name: c.name,
              contactPerson: c.contactPerson,
              email: c.email,
              phone: c.phone,
              address: c.address,
              certificateCount: c._count.certificates,
              branchName: c.branch?.name ?? "Pusat",
              projectCount: mine.length,
              ongoingCount: mine.filter((p) => p.status === "ONGOING").length,
              totalValue: mine.reduce((a, p) => a + Number(p.contractValue ?? 0), 0),
              since: years.length ? Math.min(...years) : null,
              lastProject: mine[0]?.projectName ?? null,
              receivable: mine.reduce((a, p) => a + p.terms.reduce((b, t) => b + Number(t.amount) - Number(t.paidAmount ?? 0), 0), 0),
            };
          })}
        />
      </PageBody>
    </>
  );
}
