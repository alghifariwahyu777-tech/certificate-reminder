-- Satu instalasi pusat, data dipisah per cabang

CREATE TABLE "Branch" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "hrReminderRecipients" TEXT,
    "weeklyReportRecipients" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Branch_code_key" ON "Branch"("code");

ALTER TABLE "User" ADD COLUMN "branchId" TEXT;
ALTER TABLE "User" ADD CONSTRAINT "User_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Employee" ADD COLUMN "branchId" TEXT;
CREATE INDEX "Employee_branchId_idx" ON "Employee"("branchId");
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Project" ADD COLUMN "branchId" TEXT;
CREATE INDEX "Project_branchId_idx" ON "Project"("branchId");
ALTER TABLE "Project" ADD CONSTRAINT "Project_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Equipment" ADD COLUMN "branchId" TEXT;
CREATE INDEX "Equipment_branchId_idx" ON "Equipment"("branchId");
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Certificate" ADD COLUMN "branchId" TEXT;
CREATE INDEX "Certificate_branchId_idx" ON "Certificate"("branchId");
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CostDocument" ADD COLUMN "branchId" TEXT;
CREATE INDEX "CostDocument_branchId_idx" ON "CostDocument"("branchId");
ALTER TABLE "CostDocument" ADD CONSTRAINT "CostDocument_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TrainingRequest" ADD COLUMN "branchId" TEXT;
CREATE INDEX "TrainingRequest_branchId_idx" ON "TrainingRequest"("branchId");
ALTER TABLE "TrainingRequest" ADD CONSTRAINT "TrainingRequest_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Data yang sudah ada menjadi milik cabang pertama (kode dari Pengaturan); pengguna lama tetap pengguna pusat.
INSERT INTO "Branch" ("id", "code", "name", "hrReminderRecipients")
SELECT 'branch_default', COALESCE((SELECT "branchCode" FROM "AppSettings" WHERE "id" = 'default'), 'CAB'), 'Cabang Utama',
       (SELECT "hrReminderRecipients" FROM "AppSettings" WHERE "id" = 'default');
UPDATE "Employee" SET "branchId" = 'branch_default';
UPDATE "Project" SET "branchId" = 'branch_default';
UPDATE "Equipment" SET "branchId" = 'branch_default';
UPDATE "Certificate" SET "branchId" = 'branch_default';
UPDATE "CostDocument" SET "branchId" = 'branch_default';
UPDATE "TrainingRequest" SET "branchId" = 'branch_default';
