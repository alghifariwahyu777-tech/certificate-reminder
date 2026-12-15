-- v101: alur pengadaan PR > RAB > PO > BPG, bidang per dokumen dan project, payroll PTT per project

ALTER TABLE "CostDocument" ADD COLUMN "division" TEXT;
ALTER TABLE "CostDocument" ADD COLUMN "source" TEXT;
ALTER TABLE "CostDocument" ADD COLUMN "unitName" TEXT;

ALTER TABLE "Project" ADD COLUMN "division" TEXT;

ALTER TABLE "CostDocumentLine" ALTER COLUMN "accountCode" DROP NOT NULL;
ALTER TABLE "CostDocumentLine" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "CostDocumentLine" ADD COLUMN "itemCode" TEXT;
ALTER TABLE "CostDocumentLine" ADD COLUMN "itemCategory" TEXT;
ALTER TABLE "CostDocumentLine" ADD COLUMN "quantity" DECIMAL(65,30);
ALTER TABLE "CostDocumentLine" ADD COLUMN "uom" TEXT;
ALTER TABLE "CostDocumentLine" ADD COLUMN "unitPrice" DECIMAL(65,30);
ALTER TABLE "CostDocumentLine" ADD COLUMN "prAmount" DECIMAL(65,30);
ALTER TABLE "CostDocumentLine" ADD COLUMN "poNumber" TEXT;
ALTER TABLE "CostDocumentLine" ADD COLUMN "poDate" TIMESTAMP(3);
ALTER TABLE "CostDocumentLine" ADD COLUMN "poAmount" DECIMAL(65,30);
ALTER TABLE "CostDocumentLine" ADD COLUMN "vendor" TEXT;
ALTER TABLE "CostDocumentLine" ADD COLUMN "bpgNumber" TEXT;
ALTER TABLE "CostDocumentLine" ADD COLUMN "bpgDate" TIMESTAMP(3);
ALTER TABLE "CostDocumentLine" ADD COLUMN "importKey" TEXT;
CREATE INDEX "CostDocumentLine_importKey_idx" ON "CostDocumentLine"("importKey");

-- PR lama: nilai baris menjadi PR Amount item
UPDATE "CostDocumentLine" l SET "prAmount" = l."amount"
FROM "CostDocument" d WHERE d."id" = l."documentId" AND d."type" = 'PR' AND l."costCenter" <> '00';
UPDATE "CostDocument" SET "source" = 'MANUAL' WHERE "type" = 'PR';
