import { NextRequest, NextResponse } from "next/server";
import { requireArea } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { importEmployeesFromExcel } from "@/lib/employee-excel";

export const runtime = "nodejs";
export const maxDuration = 60;

/** save=0: periksa dulu (tidak menyimpan); save=1: simpan. */
export async function POST(request: NextRequest) {
  const auth = await requireArea("personnel");
  if ("error" in auth) return auth.error;
  const form = await request.formData();
  const file = form.get("file") as File | null;
  const save = form.get("save") === "1";
  if (!file) return NextResponse.json({ message: "Pilih file Excel terlebih dahulu." }, { status: 400 });
  if (!file.name.toLowerCase().endsWith(".xlsx")) return NextResponse.json({ message: "Hanya file Excel (.xlsx) yang diterima." }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ message: "Ukuran file maksimum 5 MB." }, { status: 400 });
  try {
    const summary = await importEmployeesFromExcel(Buffer.from(await file.arrayBuffer()), { save, userName: auth.session.name });
    if (save) {
      await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "CREATE", entityType: "Employee", description: `Impor Excel pegawai: ${summary.created} baru, ${summary.updated} diperbarui, ${summary.contracts} kontrak, ${summary.errors} baris galat.` });
    }
    return NextResponse.json({ summary });
  } catch (e) {
    return NextResponse.json({ message: e instanceof Error ? e.message : "File tidak dapat dibaca." }, { status: 400 });
  }
}
