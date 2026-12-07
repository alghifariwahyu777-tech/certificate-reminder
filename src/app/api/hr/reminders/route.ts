import { NextResponse } from "next/server";
import { requireArea } from "@/lib/auth";
import { applyDueTerminations, runHrReminders } from "@/lib/hr";

/** Jalankan pengingat SDM sekarang (biasanya otomatis lewat cron harian). */
export async function POST() {
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const applied = await applyDueTerminations();
  const r = await runHrReminders();
  return NextResponse.json({ applied, sent: r.items.length, status: r.status, error: r.error });
}
