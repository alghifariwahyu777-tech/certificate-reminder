import { prisma } from "@/lib/prisma";

export type TemplateKey = "rab";

export type TemplateMeta = { fileName: string; size: number; uploadedAt: string; uploadedBy: string | null } | null;

/** Info template tanpa isi berkasnya (ringan, aman dipanggil di halaman). */
export async function getTemplateMeta(key: TemplateKey): Promise<TemplateMeta> {
  const t = await prisma.fileTemplate.findUnique({ where: { key }, select: { fileName: true, size: true, uploadedAt: true, uploadedBy: true } });
  return t ? { fileName: t.fileName, size: t.size, uploadedAt: t.uploadedAt.toISOString(), uploadedBy: t.uploadedBy } : null;
}

export const XLSM_MIME = "application/vnd.ms-excel.sheet.macroEnabled.12";
export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
