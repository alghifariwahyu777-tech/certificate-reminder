import { NextRequest, NextResponse } from "next/server";
import { denyBranchUser } from "@/lib/branches";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { getPersonnelEmailTemplate } from "@/lib/email-template-db";
import { personnelEmailTemplateSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";

export async function GET() {
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;

  const template = await getPersonnelEmailTemplate();
  return NextResponse.json({ template });
}

export async function PUT(request: NextRequest) {
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const centralOnly = await denyBranchUser(auth.session.userId);
  if (centralOnly) return centralOnly;

  const body = await request.json().catch(() => null);
  const parsed = personnelEmailTemplateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { message: parsed.error.errors[0]?.message || "Data tidak valid." },
      { status: 400 }
    );
  }

  const data =
    parsed.data.mode === "SIMPLE"
      ? {
          mode: "SIMPLE" as const,
          subject: parsed.data.subject,
          companyName: parsed.data.companyName,
          systemName: parsed.data.systemName,
          greeting: parsed.data.greeting,
          introText: parsed.data.introText,
          closingText: parsed.data.closingText,
          footerText: parsed.data.footerText,
        }
      : {
          mode: "ADVANCED" as const,
          subject: parsed.data.subject,
          bodyHtml: parsed.data.bodyHtml,
        };

  const template = await prisma.emailTemplate.upsert({
    where: { id: "personnel" },
    update: { ...data, updatedBy: auth.session.name },
    create: { id: "personnel", ...data, updatedBy: auth.session.name },
  });

  await logAudit({
    userId: auth.session.userId,
    userName: auth.session.name,
    action: "UPDATE",
    entityType: "PersonnelCertification",
    description: `Mengubah template email pengingat personil (mode ${parsed.data.mode === "SIMPLE" ? "Sederhana" : "Lanjutan"}).`,
  });

  return NextResponse.json({ template });
}
