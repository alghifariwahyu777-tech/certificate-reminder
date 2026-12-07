import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { nextContractNumber } from "@/lib/hr";
import { COMP_REASONS, computeCompensation } from "@/lib/hr-shared";
import { wageForContract } from "@/lib/compensation";

const schema = z.object({
  contractId: z.string().min(1),
  endWorkDate: z.string().min(1, "Tanggal akhir kerja wajib diisi"),
  reason: z.enum(COMP_REASONS),
  wage: z.number().positive().optional(),
  bastDate: z.string().min(1, "Tanggal BAST wajib diisi"),
  notes: z.string().max(500).optional().nullable(),
});

/**
 * Hitung kompensasi dan buat BAST (sumber: HC Hub, Kompensasi.gs). Dasar perhitungan = kontrak periode
 * (bukan amandemen); satu kontrak paling banyak satu kompensasi; nomor BAST memakai urutan nomor kontrak.
 */
export async function POST(request: NextRequest) {
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 });
  const d = parsed.data;
  const k = await prisma.employeeContract.findUnique({ where: { id: d.contractId }, include: { employee: true, compensation: true } });
  if (!k) return NextResponse.json({ message: "Kontrak tidak ditemukan." }, { status: 404 });
  if (k.contractType === "AMANDEMEN") return NextResponse.json({ message: "Kompensasi dihitung dari kontrak periode, bukan amandemen." }, { status: 400 });
  if (k.compensation) return NextResponse.json({ message: "Kontrak ini sudah punya kompensasi." }, { status: 409 });
  if (k.employee.employeeType !== "PTT Reguler" && k.employee.employeeType !== "PTT Proyek") return NextResponse.json({ message: "Kompensasi hanya untuk PTT Reguler dan PTT Proyek." }, { status: 400 });
  const wage = d.wage ?? (await wageForContract(k.id));
  let c;
  try {
    c = computeCompensation(k.startDate.toISOString().slice(0, 10), d.endWorkDate, wage);
  } catch (e) {
    return NextResponse.json({ message: (e as Error).message }, { status: 400 });
  }
  if (!c.eligible) return NextResponse.json({ message: "Masa kerja belum lebih dari satu bulan; kompensasi proporsional tidak berlaku." }, { status: 400 });
  const bastDate = new Date(d.bastDate);
  const comp = await prisma.employeeCompensation.create({
    data: {
      employeeId: k.employeeId,
      contractId: k.id,
      endWorkDate: new Date(d.endWorkDate),
      reason: d.reason,
      wage,
      serviceMonths: c.months,
      serviceDays: c.days,
      wageMonths: c.wageMonths,
      wageDays: c.wageDays,
      total: c.total,
      rounded: c.rounded,
      bastNumber: await nextContractNumber(bastDate, k.employeeId),
      bastDate,
      status: "BAST_DIBUAT",
      notes: d.notes || null,
      createdBy: auth.session.name,
    },
  });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "CREATE", entityType: "Employee", entityId: k.employeeId, description: `Membuat kompensasi dan BAST ${comp.bastNumber} untuk "${k.employee.name}" sebesar Rp ${c.rounded.toLocaleString("id-ID")}.` });
  return NextResponse.json({ compensation: comp }, { status: 201 });
}
