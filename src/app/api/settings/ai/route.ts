import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { denyBranchUser } from "@/lib/branches";
import { logAudit } from "@/lib/audit";
import { ASSIGNABLE_ROLES, ROLE_LABEL, type Role } from "@/lib/permissions";

/** Asisten AI: hanya Administrator pusat yang dapat menyalakan atau mengubahnya. */
export async function PUT(req: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const centralOnly = await denyBranchUser(auth.session.userId);
  if (centralOnly) return centralOnly;
  const b = (await req.json().catch(() => null)) as {
    enabled?: boolean;
    roles?: string[];
    dailyLimit?: number;
    docRead?: boolean;
    summary?: boolean;
    chat?: boolean;
  } | null;
  if (!b) return NextResponse.json({ message: "Data tidak valid." }, { status: 400 });
  // Viewer tidak pernah diberi akses AI
  const roles = (b.roles ?? []).filter((r): r is Role => (ASSIGNABLE_ROLES as readonly string[]).includes(r) && r !== "VIEWER");
  const limit = Math.round(Number(b.dailyLimit));
  // 0 = tanpa batas harian
  if (!Number.isFinite(limit) || limit < 0 || limit > 1000) return NextResponse.json({ message: "Batas harian harus 0 (tanpa batas) sampai 1000." }, { status: 400 });
  if (b.enabled && roles.length === 0) return NextResponse.json({ message: "Pilih minimal satu peran yang boleh memakai AI." }, { status: 400 });

  const data = {
    aiEnabled: !!b.enabled,
    aiRoles: roles.join(","),
    aiDailyLimit: limit,
    aiDocReadEnabled: !!b.docRead,
    aiSummaryEnabled: !!b.summary,
    aiChatEnabled: !!b.chat,
  };
  await prisma.appSettings.upsert({ where: { id: "default" }, update: data, create: { id: "default", ...data } });
  await logAudit({
    userId: auth.session.userId,
    userName: auth.session.name,
    action: "UPDATE",
    entityType: "AI",
    description: `${data.aiEnabled ? "Mengaktifkan" : "Menonaktifkan"} Asisten AI. Peran: ${roles.map((r) => ROLE_LABEL[r]).join(", ") || "-"}; ${limit === 0 ? "tanpa batas harian" : `batas ${limit}/hari`}; fitur: ${[data.aiDocReadEnabled && "baca kontrak", data.aiSummaryEnabled && "ringkasan", data.aiChatEnabled && "tanya-jawab"].filter(Boolean).join(", ") || "-"}.`,
  });
  return NextResponse.json({ ok: true });
}
