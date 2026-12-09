import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { requireCentralAdmin } from "@/lib/branches";
import { logAudit } from "@/lib/audit";
import { isSucofindoRab } from "@/lib/project-rab-import";
import { getTemplateMeta, XLSM_MIME, XLSX_MIME } from "@/lib/file-templates";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX = 15 * 1024 * 1024;

/** GET: unduh template RAB (semua pengguna yang sudah masuk). ?meta=1 hanya info berkas. */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (request.nextUrl.searchParams.get("meta") === "1") return NextResponse.json({ template: await getTemplateMeta("rab") });
  const t = await prisma.fileTemplate.findUnique({ where: { key: "rab" } });
  if (!t) return NextResponse.json({ message: "Template RAB belum disediakan. Minta Administrator pusat mengunggahnya di Pengaturan." }, { status: 404 });
  const safe = `Template_RAB_Sucofindo.${t.mimeType === XLSM_MIME ? "xlsm" : "xlsx"}`;
  return new NextResponse(new Uint8Array(t.data), {
    headers: { "Content-Type": t.mimeType, "Content-Disposition": `attachment; filename="${safe}"`, "Cache-Control": "private, no-store" },
  });
}

/** PUT: Admin pusat mengunggah atau mengganti template RAB. */
export async function PUT(request: NextRequest) {
  const auth = await requireCentralAdmin();
  if ("error" in auth) return auth.error;
  const form = await request.formData();
  const file = form.get("file") as File | null;
  if (!file) return NextResponse.json({ message: "Pilih berkas template RAB terlebih dahulu." }, { status: 400 });
  const lower = file.name.toLowerCase();
  if (!lower.endsWith(".xlsx") && !lower.endsWith(".xlsm")) return NextResponse.json({ message: "Template harus berupa berkas Excel (.xlsx atau .xlsm)." }, { status: 400 });
  if (file.size > MAX) return NextResponse.json({ message: "Ukuran template maksimum 15 MB." }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());
  // berkas Excel modern adalah arsip zip ("PK")
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) return NextResponse.json({ message: "Isi berkas bukan Excel yang valid." }, { status: 400 });
  let ok = false;
  try {
    ok = await isSucofindoRab(buf);
  } catch {
    ok = false;
  }
  if (!ok) return NextResponse.json({ message: 'Berkas ini bukan template RAB Sucofindo: sheet "RAB" berjudul "Rencana Anggaran dan Biaya Proyek" tidak ditemukan.' }, { status: 400 });
  const data = { fileName: file.name.replace(/[^\w.\- ]/g, "_").slice(0, 120), mimeType: lower.endsWith(".xlsm") ? XLSM_MIME : XLSX_MIME, size: buf.length, data: buf, uploadedAt: new Date(), uploadedBy: auth.session.name };
  await prisma.fileTemplate.upsert({ where: { key: "rab" }, create: { key: "rab", ...data }, update: data });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "UPDATE", entityType: "FileTemplate", entityId: "rab", description: `Mengunggah template RAB "${data.fileName}".` });
  return NextResponse.json({ template: await getTemplateMeta("rab") });
}

/** DELETE: Admin pusat menghapus template RAB. */
export async function DELETE() {
  const auth = await requireCentralAdmin();
  if ("error" in auth) return auth.error;
  await prisma.fileTemplate.deleteMany({ where: { key: "rab" } });
  await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "DELETE", entityType: "FileTemplate", entityId: "rab", description: "Menghapus template RAB." });
  return NextResponse.json({ ok: true });
}
