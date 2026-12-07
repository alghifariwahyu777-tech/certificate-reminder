import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { SupervisorManager } from "@/components/SupervisorManager";
import { PageBody } from "@/components/layout/PageBody";
import { can } from "@/lib/permissions";
import { userBranchId } from "@/lib/branches";

export default async function SupervisorsPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const mine = await userBranchId(session.userId);
  const [supervisors, branches] = await Promise.all([
    prisma.supervisor.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }] }),
    mine ? Promise.resolve([]) : prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, select: { id: true, name: true } }),
  ]);

  return (
    <>
      <Navbar
        title="Atasan (Supervisor)"
        subtitle={mine ? "Atasan yang menerima tembusan email pengingat cabang ini" : "Atasan yang menerima tembusan email pengingat"}
        adminName={session.name}
        role={session.role}
      />
      <PageBody>
        <SupervisorManager
          canManage={can(session.role, "system")}
          branches={branches}
          initialSupervisors={supervisors.map((s) => ({
            id: s.id,
            name: s.name,
            email: s.email,
            position: s.position,
            isActive: s.isActive,
            branchId: s.branchId,
          }))}
        />
      </PageBody>
    </>
  );
}
