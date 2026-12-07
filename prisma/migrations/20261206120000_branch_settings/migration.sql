-- Atasan dan klien per cabang

ALTER TABLE "Supervisor" ADD COLUMN "branchId" TEXT;
CREATE INDEX "Supervisor_branchId_idx" ON "Supervisor"("branchId");
ALTER TABLE "Supervisor" ADD CONSTRAINT "Supervisor_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Client" ADD COLUMN "branchId" TEXT;
DROP INDEX IF EXISTS "Client_name_key";
CREATE UNIQUE INDEX "Client_branchId_name_key" ON "Client"("branchId", "name");
CREATE INDEX "Client_branchId_idx" ON "Client"("branchId");
ALTER TABLE "Client" ADD CONSTRAINT "Client_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Data lama ikut cabang pertama (dibuat oleh migrasi multi_branch)
UPDATE "Supervisor" SET "branchId" = 'branch_default' WHERE EXISTS (SELECT 1 FROM "Branch" WHERE "id" = 'branch_default');
UPDATE "Client" SET "branchId" = 'branch_default' WHERE EXISTS (SELECT 1 FROM "Branch" WHERE "id" = 'branch_default');
