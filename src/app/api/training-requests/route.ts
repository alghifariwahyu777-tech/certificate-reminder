import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { canWriteAnything } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";

const schema = z.object({
  requestType: z.enum(["BARU", "PERPANJANGAN"]).default("BARU"),
  trainingName: z.string().trim().min(3, "Nama pelatihan wajib diisi").max(200),
  trainingType: z.string().max(80).optional().nullable(),
  businessIssue: z.string().max(1000).optional().nullable(),
  neededBy: z.string().optional().nullable(),
  quota: z.number().int().min(1).max(500).optional().nullable(),
  estimatedCost: z.number().min(0).optional().nullable(),
  proposedVendor: z.string().max(200).optional().nullable(),
  projectId: z.string().optional().nullable(),
  portfolio: z.string().max(80).optional().nullable(),
  employeeIds: z.array(z.string()).min(1, "Pilih minimal satu peserta").max(200),
});

/** Pengajuan kebutuhan pelatihan / LNA (sumber: SIMOB saveLNA). Semua peran yang dapat mengubah data boleh mengajukan. */
export async function POST(request: NextRequest) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;
  if (!canWriteAnything(auth.session.role)) return NextResponse.json({ message: "Akun Anda hanya dapat melihat data." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const d = parsed.data;
  const r = await prisma.trainingRequest.create({
    data: {
      requestType: d.requestType,
      trainingName: d.trainingName,
      trainingType: d.trainingType || null,
      businessIssue: d.businessIssue || null,
      neededBy: d.neededBy ? new Date(d.neededBy) : null,
      quota: d.quota ?? d.employeeIds.length,
      estimatedCost: d.estimatedCost ?? null,
      proposedVendor: d.proposedVendor || null,
      projectId: d.projectId || null,
      portfolio: d.portfolio || null,
      requestedById: auth.session.userId,
      requestedBy: auth.session.name,
      participants: { create: [...new Set(d.employeeIds)].map((employeeId) => ({ employeeId })) },
    },
  });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "CREATE", entityType: "PersonnelCertification", entityId: r.id, description: `Mengajukan pelatihan "${r.trainingName}" untuk ${d.employeeIds.length} peserta.` });
  return NextResponse.json({ request: r }, { status: 201 });
}
