import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { UserManager } from "@/components/user/UserManager";
import { PageBody } from "@/components/layout/PageBody";
import { can } from "@/lib/permissions";
import { userBranchId, viewedBranchId } from "@/lib/branches";

export default async function UsersPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!can(session.role, "system")) redirect("/dashboard");

  const mine = await userBranchId(session.userId);
  const viewing = await viewedBranchId(session.userId); // pengguna pusat: ikut pemilih cabang
  const [users, branches] = await Promise.all([
    prisma.user.findMany({
      where: viewing ? { branchId: viewing } : undefined,
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true, branchId: true },
    }),
    prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
  ]);

  return (
    <>
      <Navbar title="Pengguna" subtitle="Akun pengguna dan hak aksesnya" adminName={session.name} role={session.role} />
      <PageBody>
        <UserManager
          currentUserId={session.userId}
          initialUsers={users.map((u) => ({ ...u, createdAt: u.createdAt.toISOString() }))}
          branches={branches}
          isCentral={!mine}
        />
      </PageBody>
    </>
  );
}
