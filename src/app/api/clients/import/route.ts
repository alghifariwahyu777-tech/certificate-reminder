import { importHandler } from "@/lib/import-route";
import { importClientsFromExcel } from "@/lib/client-excel";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = importHandler({ area: "client", entityType: "Client", noun: "klien", run: importClientsFromExcel });
