import { NextRequest, NextResponse } from "next/server";
import { denyBranchUser } from "@/lib/branches";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import {
  DEFAULT_EQUIPMENT_SUBJECT,
  DEFAULT_EQUIPMENT_BODY_HTML,
  DEFAULT_EQUIPMENT_SIMPLE_FIELDS,
} from "@/lib/equipment-email-template";
import { logAudit } from "@/lib/audit";

export async function POST(request: NextRequest) {
  const auth = await requireArea("equipment");
  if ("error" in auth) return auth.error;
  const centralOnly = await denyBranchUser(auth.session.userId);
  if (centralOnly) return centralOnly;

  const body = await request.json().catch(() => ({}));
  const mode = body?.mode === "ADVANCED" ? "ADVANCED" : "SIMPLE";

  const data =
    mode === "ADVANCED"
      ? { mode: "ADVANCED" as const, subject: DEFAULT_EQUIPMENT_SUBJECT, bodyHtml: DEFAULT_EQUIPMENT_BODY_HTML }
      : { mode: "SIMPLE" as const, subject: DEFAULT_EQUIPMENT_SUBJECT, ...DEFAULT_EQUIPMENT_SIMPLE_FIELDS };

  const template = await prisma.emailTemplate.upsert({
    where: { id: "equipment" },
    update: { ...data, updatedBy: auth.session.name },
    create: { id: "equipment", ...data, updatedBy: auth.session.name },
  });

  await logAudit({
    userId: auth.session.userId,
    userName: auth.session.name,
    action: "UPDATE",
    entityType: "Equipment",
    description: `Mengembalikan template email pengingat alat (mode ${mode === "SIMPLE" ? "Sederhana" : "Lanjutan"}) ke bawaan.`,
  });

  return NextResponse.json({ template });
}
