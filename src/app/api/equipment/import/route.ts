import { importHandler } from "@/lib/import-route";
import { importEquipmentFromExcel } from "@/lib/equipment-excel";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = importHandler({ area: "equipment", entityType: "Equipment", noun: "alat kalibrasi", run: importEquipmentFromExcel });
