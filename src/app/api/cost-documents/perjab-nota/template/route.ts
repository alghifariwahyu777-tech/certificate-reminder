import { templateHandler } from "@/lib/import-route";
import { rekapNotaTemplateXlsx } from "@/lib/perjab-nota";

export const runtime = "nodejs";

export const GET = templateHandler({ area: "projectCost", fileName: "Template_Rekap_Nota_Perjab_UMK_KOMPAS.xlsx", build: rekapNotaTemplateXlsx });
