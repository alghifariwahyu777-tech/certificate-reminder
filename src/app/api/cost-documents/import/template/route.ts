import { templateHandler } from "@/lib/import-route";
import { costDocTemplateXlsx } from "@/lib/cost-doc-excel";

export const runtime = "nodejs";

export const GET = templateHandler({ area: "projectCost", fileName: "Template_Impor_Dokumen_Biaya.xlsx", build: costDocTemplateXlsx });
