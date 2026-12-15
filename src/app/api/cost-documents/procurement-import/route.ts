import { importHandler } from "@/lib/import-route";
import { importErpProcurement } from "@/lib/procurement-erp";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = importHandler({ area: "projectCost", entityType: "ProjectMonitoring", noun: "pengadaan (tarikan ERP)", run: importErpProcurement });
