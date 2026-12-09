import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { denyBranchUser } from "@/lib/branches";
import { logAudit } from "@/lib/audit";
import { runSampleDataStep, SAMPLE_TOTAL_STEPS, SAMPLE_COUNTS } from "@/lib/sample-data";
import { SAMPLE_CONFIRM_PHRASE as CONFIRM_PHRASE } from "@/lib/sample-data-shared";

export const runtime = "nodejs";
export const maxDuration = 60;


const schema = z.object({
  step: z.number().int().min(0).max(SAMPLE_TOTAL_STEPS - 1),
  password: z.string().optional(),
  confirm: z.string().optional(),
});

/**
 * Memuat data contoh realistis, satu langkah per permintaan (lihat lib/sample-data.ts).
 * Langkah 0 menghapus data operasional, jadi wajib konfirmasi dan hanya untuk admin pusat.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const centralOnly = await denyBranchUser(auth.session.userId);
  if (centralOnly) return centralOnly;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: "Data tidak valid." }, { status: 400 });
  const { step, password, confirm } = parsed.data;
  if (step === 0) {
    if (confirm?.trim().toUpperCase() !== CONFIRM_PHRASE) return NextResponse.json({ message: `Ketik "${CONFIRM_PHRASE}" untuk melanjutkan.` }, { status: 400 });
    if (!password || password.length < 8) return NextResponse.json({ message: "Kata sandi akun contoh minimal 8 karakter." }, { status: 400 });
  }
  try {
    const r = await runSampleDataStep(step, { actorId: auth.session.userId, actorName: auth.session.name, password: password || "" });
    if (r.next === null)
      await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "CREATE", entityType: "Settings", description: `Memuat data contoh (${SAMPLE_COUNTS.branches} cabang, ${SAMPLE_COUNTS.projects} project, ${SAMPLE_COUNTS.employees} pegawai).` });
    return NextResponse.json(r);
  } catch (e) {
    console.error("sample data step failed", step, e);
    const msg = e instanceof Error ? e.message.split("\n").filter(Boolean).slice(-1)[0] : String(e);
    return NextResponse.json({ message: `Langkah ${step + 1} gagal: ${msg?.slice(0, 240)}`, step }, { status: 500 });
  }
}
