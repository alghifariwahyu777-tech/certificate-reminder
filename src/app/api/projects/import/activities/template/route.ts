import { templateHandler } from "@/lib/import-route";
import { activityTemplateXlsx } from "@/lib/activity-excel";

export const runtime = "nodejs";

export const GET = templateHandler({ area: "project", fileName: "Template_Impor_Kegiatan.xlsx", build: activityTemplateXlsx });
