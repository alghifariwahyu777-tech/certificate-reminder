import { templateHandler } from "@/lib/import-route";
import { clientTemplateXlsx } from "@/lib/client-excel";

export const runtime = "nodejs";

export const GET = templateHandler({ area: "client", fileName: "Template_Impor_Klien.xlsx", build: clientTemplateXlsx });
