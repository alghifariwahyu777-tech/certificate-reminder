import { redirect } from "next/navigation";
import { getClientFeaturesEnabled } from "@/lib/features";

/** Bagian dari fitur layanan klien: tertutup selama fitur itu dimatikan di Pengaturan. */
export default async function ClientFeatureLayout({ children }: { children: React.ReactNode }) {
  if (!(await getClientFeaturesEnabled())) redirect("/dashboard");
  return <>{children}</>;
}
