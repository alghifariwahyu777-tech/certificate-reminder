import { templateHandler } from "@/lib/import-route";
import { erpProcurementTemplateXlsx } from "@/lib/procurement-erp";

export const runtime = "nodejs";

export const GET = templateHandler({ area: "projectCost", fileName: "Template_Tarikan_ERP_Pengadaan.xlsx", build: erpProcurementTemplateXlsx });
