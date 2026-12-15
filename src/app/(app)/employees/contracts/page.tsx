import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { PageBody } from "@/components/layout/PageBody";
import { can } from "@/lib/permissions";
import { getContractBoard } from "@/lib/hr-queries";
import { ContractBoard } from "@/components/hr/ContractBoard";
import { canSeeWage } from "@/lib/privacy";
import { PttPayrollPanel } from "@/components/hr/PttPayrollPanel";

export default async function ContractsPage() {
  const session = await getSession();
  const wage = canSeeWage(session?.role);
  const data = await getContractBoard(wage);
  return (
    <>
      <Navbar title="Kontrak Pegawai" subtitle="Kontrak PKWT, pengingat sebelum berakhir, dan resign / PHK" adminName={session?.name || "Admin"} role={session?.role || "ADMIN"} />
      <PageBody>
        <div className="space-y-5">
          <ContractBoard data={data} canManage={can(session?.role, "personnel")} showCompensation={wage} />
          {wage && <PttPayrollPanel />}
        </div>
      </PageBody>
    </>
  );
}
