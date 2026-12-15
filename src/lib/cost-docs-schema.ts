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
  division: z.string().max(10).optional().nullable(),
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
        accountCode: z.string(),
        amount: z.number(),
        description: z.string().max(300).optional().nullable(),
        employeeId: z.string().optional().nullable(),
        itemCode: z.string().max(60).optional().nullable(),
        itemCategory: z.string().max(120).optional().nullable(),
        quantity: z.number().optional().nullable(),
        uom: z.string().max(30).optional().nullable(),
        unitPrice: z.number().optional().nullable(),
        prAmount: z.number().optional().nullable(),
        poNumber: z.string().max(60).optional().nullable(),
        poDate: z.string().optional().nullable(),
        poAmount: z.number().optional().nullable(),
        vendor: z.string().max(150).optional().nullable(),
        bpgNumber: z.string().max(60).optional().nullable(),
        bpgDate: z.string().optional().nullable(),
        importKey: z.string().max(200).optional().nullable(),
      })
    )
    .max(300)
    .refine((ls) => ls.every((l) => l.accountCode || l.prAmount != null || l.poAmount != null), "Pilih akun"),
});


export const procPatchSchema = z.object({
  patches: z
    .array(
      z.object({
        id: z.string(),
        projectId: z.string().optional().nullable(),
        accountCode: z.string().max(4).optional().nullable(),
        poNumber: z.string().max(60).optional().nullable(),
        poDate: z.string().optional().nullable(),
        poAmount: z.number().min(0).optional().nullable(),
        vendor: z.string().max(150).optional().nullable(),
        bpgNumber: z.string().max(60).optional().nullable(),
        bpgDate: z.string().optional().nullable(),
      })
    )
    .min(1)
    .max(300),
});
