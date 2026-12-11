import { NextRequest, NextResponse } from "next/server";
import { requireArea } from "@/lib/auth";
import { logAudit, type AuditEntityType } from "@/lib/audit";
import { getBranchContext } from "@/lib/branches";
import type { SimpleImportSummary } from "@/lib/excel-import-shared";
import type { Area } from "@/lib/permissions";

/**
 * Rute impor Excel bersama: save=0 periksa dulu (tidak menyimpan), save=1 simpan.
 * Pengguna pusat wajib memilih satu cabang, agar data baru tidak tercatat tanpa cabang.
 */
export function importHandler(opts: { area: Area; entityType: AuditEntityType; noun: string; run: (buf: Buffer, o: { save: boolean; user: { name: string; role: string } }) => Promise<SimpleImportSummary> }) {
  return async function POST(request: NextRequest) {
    const auth = await requireArea(opts.area);
    if ("error" in auth) return auth.error;
    const ctx = await getBranchContext(auth.session.userId);
    if (ctx.isCentral && !ctx.active) return NextResponse.json({ message: "Pilih satu cabang terlebih dahulu di pemilih cabang (bagian atas layar), lalu impor lagi. Data hasil impor akan masuk ke cabang tersebut." }, { status: 400 });
    const form = await request.formData();
    const file = form.get("file") as File | null;
    const save = form.get("save") === "1";
    if (!file) return NextResponse.json({ message: "Pilih file Excel terlebih dahulu." }, { status: 400 });
    if (!file.name.toLowerCase().endsWith(".xlsx")) return NextResponse.json({ message: "Hanya file Excel (.xlsx) yang diterima." }, { status: 400 });
    if (file.size > 5 * 1024 * 1024) return NextResponse.json({ message: "Ukuran file maksimum 5 MB." }, { status: 400 });
    try {
      const summary = await opts.run(Buffer.from(await file.arrayBuffer()), { save, user: { name: auth.session.name, role: auth.session.role } });
      if (save) {
        await logAudit({ userId: auth.session.userId, userName: auth.session.name, action: "CREATE", entityType: opts.entityType, description: `Impor Excel ${opts.noun} (${ctx.active?.name ?? "cabang"}): ${summary.created} baru, ${summary.updated} diperbarui, ${summary.errors} baris galat.` });
      }
      return NextResponse.json({ summary, branch: ctx.active?.name ?? null });
    } catch (e) {
      return NextResponse.json({ message: e instanceof Error ? e.message : "File tidak dapat dibaca." }, { status: 400 });
    }
  };
}

export function templateHandler(opts: { area: Area; fileName: string; build: () => Promise<Buffer> }) {
  return async function GET() {
    const auth = await requireArea(opts.area);
    if ("error" in auth) return auth.error;
    const buf = await opts.build();
    return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${opts.fileName}"`, "Cache-Control": "private, no-store" } });
  };
}
