import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { PageBody } from "@/components/layout/PageBody";
import { BranchManager } from "@/components/branch/BranchManager";
import { can } from "@/lib/permissions";
import { userBranchId } from "@/lib/branches";
import { withoutBranchScope } from "@/lib/branch-scope";

export default async function BranchesPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!can(session.role, "system")) redirect("/dashboard");
  const isCentral = !(await userBranchId(session.userId));

  const [branches, users, employees, projects, equipment] = await withoutBranchScope(() =>
    Promise.all([
      prisma.branch.findMany({ orderBy: { code: "asc" } }),
      prisma.user.groupBy({ by: ["branchId"], _count: { _all: true } }),
      prisma.employee.groupBy({ by: ["branchId"], where: { isActive: true }, _count: { _all: true } }),
      prisma.project.groupBy({ by: ["branchId"], _count: { _all: true } }),
      prisma.equipment.groupBy({ by: ["branchId"], _count: { _all: true } }),
    ])
  );
  const n = (rows: { branchId: string | null; _count: { _all: number } }[], id: string | null) => rows.find((r) => r.branchId === id)?._count._all ?? 0;

  return (
    <>
      <Navbar title="Cabang" subtitle="Satu sistem untuk semua cabang, data tiap cabang terpisah" adminName={session.name} role={session.role} />
      <PageBody>
        <BranchManager
          canManage={isCentral}
          centralUsers={n(users, null)}
          unassigned={{ employees: n(employees, null), projects: n(projects, null), equipment: n(equipment, null) }}
          initial={branches.map((b) => ({
            id: b.id,
            code: b.code,
            name: b.name,
            address: b.address || "",
            hrReminderRecipients: (b.hrReminderRecipients || "").split(", ").filter(Boolean).join("\n"),
            weeklyReportRecipients: (b.weeklyReportRecipients || "").split(", ").filter(Boolean).join("\n"),
            isActive: b.isActive,
            users: n(users, b.id),
            employees: n(employees, b.id),
            projects: n(projects, b.id),
            equipment: n(equipment, b.id),
          }))}
        />
      </PageBody>
    </>
  );
}
