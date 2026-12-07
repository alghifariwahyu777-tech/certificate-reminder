import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

const schema = z
  .object({
    issueDate: z.string().min(1, "Tanggal ambil baru wajib diisi"),
    expiryDate: z.string().optional(),
    isLifetime: z.boolean().optional(),
    certificationNumber: z.string().max(100).optional(),
    issuingBody: z.string().max(200).optional(),
    cost: z.number().min(0).optional().nullable(),
    invoiceNumber: z.string().max(80).optional(),
    fileUrl: z.string().nullable().optional(),
    driveFileId: z.string().nullable().optional(),
    fileMimeType: z.string().nullable().optional(),
  })
  .refine((d) => d.isLifetime || !!d.expiryDate, { message: "Isi tanggal berakhir baru, atau centang berlaku selamanya", path: ["expiryDate"] })
  .refine((d) => d.isLifetime || !d.expiryDate || Date.parse(d.expiryDate) > Date.parse(d.issueDate), { message: "Tanggal berakhir harus setelah tanggal ambil", path: ["expiryDate"] });

/**
 * Proses perpanjangan (sumber: SIMOB _eksekusiPerpanjangan): data lama TIDAK dihapus — menjadi riwayat
 * berstatus Diperpanjang — dan data baru dibuat dengan tautan ke data lama.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const old = await prisma.personnelCertification.findFirst({ where: { id, deletedAt: null }, include: { employee: true, renewedTo: { select: { id: true } } } });
  if (!old) return NextResponse.json({ message: "Sertifikasi tidak ditemukan." }, { status: 404 });
  if (old.renewalStatus === "DIPERPANJANG" || old.renewedTo) return NextResponse.json({ message: "Sertifikasi ini sudah diperpanjang." }, { status: 409 });
  const d = parsed.data;
  const created = await prisma.$transaction(async (tx) => {
    const n = await tx.personnelCertification.create({
      data: {
        employeeId: old.employeeId,
        categoryId: old.categoryId,
        certificationName: old.certificationName,
        certificationNumber: d.certificationNumber?.trim() || null,
        issuingBody: d.issuingBody?.trim() || old.issuingBody,
        issueDate: new Date(d.issueDate),
        expiryDate: d.isLifetime ? null : new Date(d.expiryDate!),
        isLifetime: !!d.isLifetime,
        trainingType: old.trainingType,
        portfolio: old.portfolio,
        projectId: old.projectId,
        cost: d.cost ?? null,
        invoiceNumber: d.invoiceNumber?.trim() || null,
        ccEmail: old.ccEmail,
        fileUrl: d.fileUrl || null,
        driveFileId: d.driveFileId || null,
        fileMimeType: d.fileMimeType || null,
        renewedFromId: old.id,
      },
    });
    await tx.personnelCertification.update({ where: { id: old.id }, data: { renewalStatus: "DIPERPANJANG" } });
    return n;
  });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "RENEW", entityType: "PersonnelCertification", entityId: created.id, description: `Memperpanjang sertifikasi "${old.certificationName}" milik ${old.employee.name}.` });
  return NextResponse.json({ certification: created }, { status: 201 });
}
