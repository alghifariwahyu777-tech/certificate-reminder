import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { EmployeeManager } from "@/components/personnel/EmployeeManager";
import { PageBody } from "@/components/layout/PageBody";
import { can } from "@/lib/permissions";
import { getEmployeeOptions, getEmployeeRows } from "@/lib/hr-queries";

export default async function EmployeesPage() {
  const session = await getSession();
  const [rows, options] = await Promise.all([getEmployeeRows(), getEmployeeOptions()]);
  return (
    <>
      <Navbar title="Karyawan" subtitle="Database pegawai: PT, PTT Reguler, PTT Proyek, dan Labour Supply" adminName={session?.name || "Admin"} role={session?.role || "ADMIN"} />
      <PageBody>
        <EmployeeManager rows={rows} options={options} canManage={can(session?.role, "personnel")} />
      </PageBody>
    </>
  );
}
