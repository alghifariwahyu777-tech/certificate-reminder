import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { PageBody } from "@/components/layout/PageBody";
import { aiAvailability, getAiSettings } from "@/lib/ai/config";
import { AiChat } from "@/components/ai/AiChat";

export default async function AiPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const ai = await aiAvailability(session);
  if (!ai.CHAT) redirect("/dashboard");
  const settings = await getAiSettings();
  return (
    <>
      <Navbar title="Asisten AI" subtitle="Tanya data project, tugas, sertifikasi, dan kalibrasi alat" adminName={session.name} role={session.role} />
      <PageBody width="form">
        <AiChat userId={session.userId} dailyLimit={settings.dailyLimit} />
      </PageBody>
    </>
  );
}
