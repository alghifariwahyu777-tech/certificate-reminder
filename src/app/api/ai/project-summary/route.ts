import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkAiAccess, logAiUsage } from "@/lib/ai/config";
import { AiError, BASE_RULES, callAi, textOf } from "@/lib/ai/client";
import { runTool } from "@/lib/ai/tools";
import { redact } from "@/lib/ai/redact";
import { logAudit } from "@/lib/audit";

// Vercel Hobby dengan Fluid compute (bawaan) mengizinkan hingga 300 detik
export const maxDuration = 120;

const SYSTEM = `${BASE_RULES}

Tugas Anda: menulis ringkasan satu project untuk manajemen dari data yang diberikan.
Format:
- 1 kalimat kondisi umum (sesuai rencana, waspada, atau kritis, dan sebabnya).
- 2 sampai 4 butir hal penting (jadwal, keuangan, biaya/margin, kendala, alat atau tim) yang benar-benar ada di data.
- 1 sampai 3 butir saran tindak lanjut yang konkret, berdasarkan data.
Tanpa judul, tanpa basa-basi.`;

export async function POST(req: NextRequest) {
  const session = await getSession();
  const access = await checkAiAccess(session, "SUMMARY");
  if (!access.ok) return NextResponse.json({ message: access.message }, { status: access.status });
  const body = (await req.json().catch(() => null)) as { projectId?: string } | null;
  // pembatasan cabang berlaku: project cabang lain tidak ditemukan
  const project = await prisma.project.findFirst({ where: { id: body?.projectId ?? "", deletedAt: null }, select: { id: true, projectNumber: true, projectName: true } });
  if (!project) return NextResponse.json({ message: "Project tidak ditemukan." }, { status: 404 });

  const facts = redact(await runTool("detail_project", { nomor_atau_nama: project.projectNumber })).text;
  try {
    const res = await callAi({
      deadline: Date.now() + 105_000, system: SYSTEM, messages: [{ role: "user", content: `Data project:\n${facts}\n\nTulis ringkasannya.` }], maxTokens: 700 });
    const summary = textOf(res);
    await logAiUsage(session!.userId, "SUMMARY", { ok: true, inputChars: facts.length, outputChars: summary.length });
    await logAudit({ userId: session!.userId, userName: session!.name, action: "AI_USE", entityType: "AI", entityId: project.id, description: `Memakai Asisten AI: ringkasan project "${project.projectName}".` });
    return NextResponse.json({ summary });
  } catch (e) {
    await logAiUsage(session!.userId, "SUMMARY", { ok: false, inputChars: facts.length, note: (e as Error).message });
    return NextResponse.json({ message: e instanceof AiError ? e.message : "Ringkasan gagal dibuat. Coba lagi." }, { status: 502 });
  }
}
