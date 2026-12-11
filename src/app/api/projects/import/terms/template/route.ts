import { templateHandler } from "@/lib/import-route";
import { termTemplateXlsx } from "@/lib/term-excel";

export const runtime = "nodejs";

export const GET = templateHandler({ area: "projectBilling", fileName: "Template_Impor_Termin.xlsx", build: termTemplateXlsx });
