import { importHandler } from "@/lib/import-route";
import { importTermsFromExcel } from "@/lib/term-excel";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = importHandler({ area: "projectBilling", entityType: "ProjectMonitoring", noun: "termin dan invoice", run: importTermsFromExcel });
