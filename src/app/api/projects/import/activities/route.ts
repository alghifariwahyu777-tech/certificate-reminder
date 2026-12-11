import { importHandler } from "@/lib/import-route";
import { importActivitiesFromExcel } from "@/lib/activity-excel";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = importHandler({ area: "project", entityType: "ProjectMonitoring", noun: "kegiatan Gantt", run: importActivitiesFromExcel });
