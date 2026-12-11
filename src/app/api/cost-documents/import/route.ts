import { importHandler } from "@/lib/import-route";
import { importCostDocsFromExcel } from "@/lib/cost-doc-excel";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = importHandler({ area: "projectCost", entityType: "ProjectMonitoring", noun: "dokumen biaya", run: importCostDocsFromExcel });
