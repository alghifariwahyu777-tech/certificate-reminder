import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

const opt = z.string().optional().nullable();
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("SCHEDULE"),
    startDate: z.string().min(1, "Tanggal mulai wajib diisi"),
    endDate: z.string().min(1, "Tanggal selesai wajib diisi"),
    vendor: z.string().trim().min(1, "Penyelenggara wajib diisi").max(200),
    location: opt,
    method: opt,
    cost: z.number().min(0).optional().nullable(),
    invoiceNumber: opt,
    validityMonths: z.number().int().min(1).max(600).optional().nullable(),
    categoryId: z.string().min(1, "Pilih kategori sertifikasi hasil"),
    requiresAgreement: z.boolean().optional(),
    hcNote: opt,
    employeeIds: z.array(z.string()).min(1).max(200),
  }),
  z.object({
    action: z.literal("RESULTS"),
    participants: z.array(z.object({ id: z.string(), result: z.enum(["BELUM", "LULUS", "TIDAK_LULUS"]), certificateNumber: opt, certFileUrl: opt, certDriveFileId: opt, certFileMimeType: opt, agreementNumber: opt, agreementFileUrl: opt, agreementDriveFileId: opt })),
  }),
  z.object({ action: z.literal("CONVERT") }),
  z.object({ action: z.literal("CANCEL"), reason: z.string().trim().min(3, "Alasan wajib diisi").max(500) }),
]);

/**
 * Tindak lanjut HC (sumber: SIMOB hcFeedbackLNA, updateStatusPelaksanaan, convertLNAToRealisasiWithUrl, tutupLNASetelahPerjanjian):
 * jadwalkan → isi hasil per peserta (Lulus hanya diputuskan HC) → konversi menjadi sertifikasi personil.
 * Bila perlu perjanjian pelatihan, peserta Lulus wajib punya scan perjanjian bertanda tangan sebelum dikonversi.
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const r = await prisma.trainingRequest.findUnique({ where: { id }, include: { participants: { include: { employee: true } } } });
  if (!r) return NextResponse.json({ message: "Pengajuan tidak ditemukan." }, { status: 404 });
  if (r.status === "SELESAI" || r.status === "DIBATALKAN") return NextResponse.json({ message: "Pengajuan ini sudah ditutup." }, { status: 409 });
  const d = parsed.data;
  const bad = (m: string) => NextResponse.json({ message: m }, { status: 400 });

  if (d.action === "SCHEDULE") {
    if (Date.parse(d.endDate) < Date.parse(d.startDate)) return bad("Tanggal selesai tidak boleh sebelum tanggal mulai.");
    const keep = new Set(d.employeeIds);
    await prisma.$transaction([
      prisma.trainingParticipant.deleteMany({ where: { requestId: id, employeeId: { notIn: [...keep] } } }),
      ...[...keep].filter((e) => !r.participants.some((p) => p.employeeId === e)).map((employeeId) => prisma.trainingParticipant.create({ data: { requestId: id, employeeId } })),
      prisma.trainingRequest.update({
        where: { id },
        data: { status: "TERJADWAL", startDate: new Date(d.startDate), endDate: new Date(d.endDate), vendor: d.vendor, location: d.location || null, method: d.method || null, cost: d.cost ?? null, invoiceNumber: d.invoiceNumber || null, validityMonths: d.validityMonths ?? null, categoryId: d.categoryId, requiresAgreement: !!d.requiresAgreement, hcNote: d.hcNote || null },
      }),
    ]);
  } else if (d.action === "RESULTS") {
    if (r.status !== "TERJADWAL") return bad("Jadwalkan pelatihan dulu sebelum mengisi hasil.");
    for (const p of d.participants) {
      if (!r.participants.some((x) => x.id === p.id)) continue;
      await prisma.trainingParticipant.update({
        where: { id: p.id },
        data: { result: p.result, certificateNumber: p.certificateNumber || null, certFileUrl: p.certFileUrl || null, certDriveFileId: p.certDriveFileId || null, certFileMimeType: p.certFileMimeType || null, agreementNumber: p.agreementNumber || null, agreementFileUrl: p.agreementFileUrl || null, agreementDriveFileId: p.agreementDriveFileId || null },
      });
    }
  } else if (d.action === "CONVERT") {
    if (r.status !== "TERJADWAL" || !r.categoryId || !r.endDate) return bad("Jadwalkan pelatihan dan pilih kategori dulu.");
    const pending = r.participants.filter((p) => p.result === "BELUM");
    if (pending.length) return bad(`Hasil belum diisi untuk: ${pending.map((p) => p.employee.name).join(", ")}.`);
    if (r.requiresAgreement) {
      const missing = r.participants.filter((p) => p.result === "LULUS" && !p.agreementFileUrl);
      if (missing.length) return bad(`Perjanjian pelatihan bertanda tangan belum diunggah untuk: ${missing.map((p) => p.employee.name).join(", ")}.`);
    }
    const perHead = r.cost ? Number(r.cost) / r.participants.length : null;
    const expiry = r.validityMonths ? new Date(Date.UTC(r.endDate.getUTCFullYear(), r.endDate.getUTCMonth() + r.validityMonths, r.endDate.getUTCDate())) : null;
    await prisma.$transaction(async (tx) => {
      for (const p of r.participants) {
        if (p.certificationId) continue;
        const lulus = p.result === "LULUS";
        const c = await tx.personnelCertification.create({
          data: {
            employeeId: p.employeeId,
            categoryId: r.categoryId!,
            certificationName: r.trainingName,
            certificationNumber: p.certificateNumber || null,
            issuingBody: r.vendor,
            issueDate: r.endDate,
            expiryDate: lulus ? expiry : null,
            isLifetime: lulus && !expiry,
            passStatus: lulus ? "LULUS" : "TIDAK_LULUS",
            trainingType: r.trainingType,
            cost: perHead,
            invoiceNumber: r.invoiceNumber,
            projectId: r.projectId,
            portfolio: r.portfolio,
            fileUrl: p.certFileUrl,
            driveFileId: p.certDriveFileId,
            fileMimeType: p.certFileMimeType,
            notes: `Hasil pelatihan (pengajuan oleh ${r.requestedBy}).`,
          },
        });
        await tx.trainingParticipant.update({ where: { id: p.id }, data: { certificationId: c.id } });
      }
      await tx.trainingRequest.update({ where: { id }, data: { status: "SELESAI" } });
    });
  } else {
    await prisma.trainingRequest.update({ where: { id }, data: { status: "DIBATALKAN", hcNote: [r.hcNote, `Dibatalkan: ${d.reason}`].filter(Boolean).join("\n") } });
  }
  const what = { SCHEDULE: "menjadwalkan", RESULTS: "mengisi hasil", CONVERT: "mengonversi ke sertifikasi", CANCEL: "membatalkan" }[d.action];
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "PersonnelCertification", entityId: id, description: `Pelatihan "${r.trainingName}": ${what}.` });
  return NextResponse.json({ success: true });
}
