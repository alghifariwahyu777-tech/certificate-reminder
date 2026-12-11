import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { addDataSheet, addGuideSheet, isoToDate, loadSheet, parseAmount, projectLookup, readRows, toIsoDate, type Column, type SimpleImportSummary } from "@/lib/excel-import-shared";
import { getJakartaToday } from "@/lib/status";

const COLUMNS: Column[] = [
  { key: "projectNumber", header: "Nomor Project", width: 22, required: true, note: "Sama persis dengan nomor project di SIMPRO. Project sederhana tidak memakai kegiatan." },
  { key: "name", header: "Kegiatan", width: 36, required: true, note: "Kegiatan dengan nama sama di project yang sama akan diperbarui." },
  { key: "weight", header: "Bobot (%)", width: 11, note: "Bobot terhadap seluruh pekerjaan; total idealnya 100. Boleh kosong (semua kegiatan dianggap sama)." },
  { key: "plannedStartDate", header: "Rencana Mulai", width: 15, date: true },
  { key: "plannedDate", header: "Rencana Selesai", width: 15, date: true, required: true },
  { key: "percent", header: "Realisasi (%)", width: 13, note: "Opsional: realisasi kumulatif kegiatan ini. 100 = selesai." },
  { key: "percentDate", header: "Tanggal Realisasi", width: 16, date: true, note: "Tanggal realisasi di atas. Bila kosong dianggap hari ini." },
  { key: "package", header: "Paket Pekerjaan", width: 22, note: "Wajib untuk project yang memakai paket pekerjaan; isi nama paket." },
  { key: "description", header: "Uraian", width: 36 },
];

export async function activityTemplateXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  addDataSheet(wb, "Kegiatan", COLUMNS, {
    projectNumber: "CONTOH-001", name: "Mobilisasi tim dan alat", weight: 10,
    plannedStartDate: new Date(Date.UTC(2026, 11, 1)), plannedDate: new Date(Date.UTC(2026, 11, 7)), percent: 100, percentDate: new Date(Date.UTC(2026, 11, 7)),
  });
  const projects = await prisma.project.findMany({ where: { deletedAt: null, simpleTracking: false }, orderBy: { projectNumber: "asc" }, select: { projectNumber: true, projectName: true } });
  const list = wb.addWorksheet("Daftar Project");
  list.columns = [{ header: "Nomor Project", width: 24 }, { header: "Nama Project", width: 60 }];
  list.getRow(1).font = { bold: true };
  projects.forEach((p) => list.addRow([p.projectNumber, p.projectName]));
  addGuideSheet(wb, [
    "Petunjuk impor kegiatan (Gantt)",
    "1. Satu baris untuk satu kegiatan, urut sesuai jadwal. Hapus baris contoh (CONTOH-001) sebelum mengimpor.",
    "2. Nomor Project harus sama dengan nomor di SIMPRO (sheet Daftar Project). Project sederhana tidak memakai kegiatan.",
    "3. Rencana Selesai wajib. Rencana Mulai boleh kosong; bila diisi tidak boleh setelah Rencana Selesai.",
    "4. Realisasi (%) opsional. Bila diisi, tercatat pada Tanggal Realisasi (atau hari ini) dan status kegiatan ikut berubah.",
    "5. Kegiatan dengan nama sama di project yang sama diperbarui; sel kosong tidak menghapus data lama.",
  ], COLUMNS);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function importActivitiesFromExcel(buffer: Buffer, opts: { save: boolean; user: { name: string } }): Promise<SimpleImportSummary> {
  const ws = await loadSheet(buffer, "Kegiatan");
  const rows = readRows(ws, COLUMNS).filter((r) => r.data.projectNumber !== "CONTOH-001");
  const summary: SimpleImportSummary = { totalRows: rows.length, created: 0, updated: 0, errors: 0, saved: opts.save, rows: [] };
  const findProject = await projectLookup();
  const today = getJakartaToday();
  const seen = new Set<string>();
  const nextSeq = new Map<string, number>();

  for (const { row, data: d } of rows) {
    const label = `${d.projectNumber || "-"} · ${d.name || "-"}`;
    const fail = (message: string) => {
      summary.errors++;
      summary.rows.push({ row, name: label, action: "GALAT", message });
    };
    if (!d.projectNumber) { fail("Nomor Project wajib diisi."); continue; }
    const p = findProject(d.projectNumber);
    if (!p) { fail(`Project "${d.projectNumber}" tidak ditemukan di cabang ini.`); continue; }
    if (p.simpleTracking && !p.usePackages) { fail("Project ini sederhana (tanpa Gantt). Ubah cara pemantauannya ke Lengkap bila ingin memakai kegiatan."); continue; }
    const name = (d.name || "").trim();
    if (!name) { fail("Nama kegiatan wajib diisi."); continue; }
    if (name.length > 200) { fail("Nama kegiatan maksimal 200 karakter."); continue; }
    const weight = d.weight ? parseAmount(d.weight) : null;
    if (d.weight && (weight === null || weight < 0 || weight > 100)) { fail("Bobot harus 0 sampai 100."); continue; }
    const start = d.plannedStartDate ? toIsoDate(d.plannedStartDate) : null;
    const end = d.plannedDate ? toIsoDate(d.plannedDate) : null;
    if (d.plannedStartDate && !start) { fail("Rencana Mulai tidak terbaca sebagai tanggal."); continue; }
    if (!end) { fail(d.plannedDate ? "Rencana Selesai tidak terbaca sebagai tanggal." : "Rencana Selesai wajib diisi."); continue; }
    if (start && start > end) { fail("Rencana Mulai setelah Rencana Selesai."); continue; }
    const pct = d.percent ? parseAmount(d.percent) : null;
    if (d.percent && (pct === null || pct < 0 || pct > 100)) { fail("Realisasi harus 0 sampai 100."); continue; }
    const pctDateIso = d.percentDate ? toIsoDate(d.percentDate) : null;
    if (d.percentDate && !pctDateIso) { fail("Tanggal Realisasi tidak terbaca sebagai tanggal."); continue; }
    const pctDate = pctDateIso ? isoToDate(pctDateIso) : today;
    if (pctDate.getTime() > today.getTime()) { fail("Tanggal Realisasi tidak boleh di masa depan."); continue; }
    let packageId: string | null = null;
    if (p.usePackages) {
      const pk = p.packages.find((x) => x.name.trim().toLowerCase() === (d.package || "").trim().toLowerCase());
      if (!pk) { fail(d.package ? `Paket "${d.package}" tidak ada di project ini.` : "Project ini memakai paket pekerjaan; isi kolom Paket Pekerjaan."); continue; }
      packageId = pk.id;
    }
    const key = `${p.id}|${name.toLowerCase()}`;
    if (seen.has(key)) { fail("Kegiatan yang sama muncul lebih dari sekali di file."); continue; }
    seen.add(key);

    const fields = {
      packageId,
      plannedDate: isoToDate(end),
      ...(start ? { plannedStartDate: isoToDate(start) } : {}),
      ...(weight !== null ? { weight } : {}),
      ...(d.description ? { description: d.description.trim().slice(0, 1000) } : {}),
    };
    const existing = await prisma.projectMilestone.findFirst({ where: { projectId: p.id, name: { equals: name, mode: "insensitive" } }, select: { id: true, status: true, actualStartDate: true } });
    summary.rows.push({ row, name: label, action: existing ? "DIPERBARUI" : "BARU" });
    if (existing) summary.updated++;
    else summary.created++;
    if (!opts.save) continue;

    let id = existing?.id;
    if (existing) await prisma.projectMilestone.update({ where: { id: existing.id }, data: fields });
    else {
      if (!nextSeq.has(p.id)) {
        const last = await prisma.projectMilestone.aggregate({ where: { projectId: p.id }, _max: { sequence: true } });
        nextSeq.set(p.id, (last._max.sequence ?? 0) + 1);
      }
      const seq = nextSeq.get(p.id)!;
      nextSeq.set(p.id, seq + 1);
      id = (await prisma.projectMilestone.create({ data: { projectId: p.id, name, sequence: seq, ...fields } })).id;
    }
    if (pct !== null && id) {
      // satu nilai per kegiatan per hari, seperti "Perbarui realisasi"; status mengikuti angka
      await prisma.projectMilestoneProgress.upsert({
        where: { milestoneId_date: { milestoneId: id, date: pctDate } },
        create: { milestoneId: id, projectId: p.id, date: pctDate, percent: pct, createdBy: opts.user.name },
        update: { percent: pct, createdBy: opts.user.name },
      });
      const status = pct >= 100 ? "DONE" : pct > 0 ? "IN_PROGRESS" : existing?.status === "DONE" ? "IN_PROGRESS" : existing?.status ?? "PENDING";
      await prisma.projectMilestone.update({
        where: { id },
        data: { status, actualDate: pct >= 100 ? pctDate : null, ...(pct > 0 && !existing?.actualStartDate ? { actualStartDate: start && isoToDate(start) < pctDate ? isoToDate(start) : pctDate } : {}) },
      });
    }
  }
  return summary;
}
