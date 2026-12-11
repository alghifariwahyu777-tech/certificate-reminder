import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSession } from "@/lib/auth";
import { Sidebar } from "@/components/layout/Sidebar";
import { MobileTableLabels } from "@/components/layout/MobileTableLabels";
import { userBranchId } from "@/lib/branches";
import { getClientFeaturesEnabled } from "@/lib/features";
import { aiAvailability, getAiSettings } from "@/lib/ai/config";
import { AiFloatingChat } from "@/components/ai/AiFloatingChat";

export const metadata: Metadata = {
  title: "SIMPRO | PT Sucofindo (Persero)",
};

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const isBranchUser = !!(await userBranchId(session.userId));
  const clientFeatures = await getClientFeaturesEnabled();
  const ai = await aiAvailability(session);

  return (
    <div className="flex h-screen overflow-hidden bg-paper dark:bg-slate-950">
      <Sidebar role={session.role} isBranchUser={isBranchUser} clientFeatures={clientFeatures} aiChat={ai.CHAT} />
      <div className="flex-1 min-w-0 flex flex-col overflow-y-auto">
        <div className="flex-1">{children}</div>
        <MobileTableLabels />
        <AiFloatingChat userId={session.userId} dailyLimit={(await getAiSettings()).dailyLimit} aiEnabled={ai.CHAT} />
        <footer className="px-5 md:px-8 pt-3 pb-24 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
          PT Sucofindo (Persero), SIMPRO. Untuk penggunaan internal.
        </footer>
      </div>
    </div>
  );
}
