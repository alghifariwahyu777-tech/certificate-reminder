import { templateHandler } from "@/lib/import-route";
import { equipmentTemplateXlsx } from "@/lib/equipment-excel";

export const runtime = "nodejs";

export const GET = templateHandler({ area: "equipment", fileName: "Template_Impor_Alat_Kalibrasi.xlsx", build: equipmentTemplateXlsx });
