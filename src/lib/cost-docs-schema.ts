import { z } from "zod";
import { COST_DOC_TYPES } from "@/lib/cost-docs";

export const docSchema = z.object({
  type: z.enum(COST_DOC_TYPES),
  stage: z.enum(["OPEN", "SETTLE"]).optional(),
  number: z.string().max(80).optional().nullable(),
  docDate: z.string().min(1, "Tanggal wajib diisi"),
  period: z.string().optional().nullable(),
  vendor: z.string().max(200).optional().nullable(),
  amount: z.number().optional().nullable(),
  requester: z.string().max(120).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  override: z.boolean().optional(),
  /** pengguna sudah melihat peringatan biaya ganda dan tetap ingin menyimpan */
  confirmDuplicates: z.boolean().optional(),
  fileUrl: z.string().optional().nullable(),
  driveFileId: z.string().optional().nullable(),
  fileMimeType: z.string().optional().nullable(),
  lines: z
    .array(
      z.object({
        projectId: z.string().optional().nullable(),
        costCenter: z.string().max(4).optional(),
        accountCode: z.string().min(1, "Pilih akun"),
        amount: z.number(),
        description: z.string().max(300).optional().nullable(),
        employeeId: z.string().optional().nullable(),
      })
    )
    .max(200),
});

