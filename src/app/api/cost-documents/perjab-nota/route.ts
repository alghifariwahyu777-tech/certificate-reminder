import { NextRequest, NextResponse } from "next/server";
import { requireArea } from "@/lib/auth";
import { getBranchContext } from "@/lib/branches";
import { parseRekapNota } from "@/lib/perjab-nota";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Baca rekap nota perjab UMK (belum menyimpan): usulan project dan akun per baris nota. */
export async function POST(request: NextRequest) {
  const auth = await requireArea("projectCost");
  if ("error" in auth) return auth.error;
  const ctx = await getBranchContext(auth.session.userId);
  if (ctx.isCentral && !ctx.active) return NextResponse.json({ message: "Pilih satu cabang terlebih dahulu di pemilih cabang (bagian atas layar), lalu impor lagi." }, { status: 400 });
  const form = await request.formData();
  const file = form.get("file") as File | null;
  if (!file) return NextResponse.json({ message: "Pilih file Excel terlebih dahulu." }, { status: 400 });
  if (!/\.xlsx$|\.xlsm$/i.test(file.name)) return NextResponse.json({ message: "Hanya file Excel (.xlsx) yang diterima." }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ message: "Ukuran file maksimum 5 MB." }, { status: 400 });
  try {
    const r = await parseRekapNota(Buffer.from(await file.arrayBuffer()));
    return NextResponse.json({ ...r, file: file.name, branch: ctx.active?.name ?? null });
  } catch (e) {
    return NextResponse.json({ message: e instanceof Error ? e.message : "File tidak dapat dibaca." }, { status: 400 });
  }
}
