-- Anggaran pelatihan dipisah per cabang. Anggaran yang sudah ada menjadi anggaran pusat (branchId kosong).
ALTER TABLE "TrainingBudget" ADD COLUMN "id" TEXT;
UPDATE "TrainingBudget" SET "id" = 'tb_' || "year"::text WHERE "id" IS NULL;
ALTER TABLE "TrainingBudget" ALTER COLUMN "id" SET NOT NULL;
ALTER TABLE "TrainingBudget" DROP CONSTRAINT "TrainingBudget_pkey";
ALTER TABLE "TrainingBudget" ADD CONSTRAINT "TrainingBudget_pkey" PRIMARY KEY ("id");
ALTER TABLE "TrainingBudget" ADD COLUMN "branchId" TEXT;
ALTER TABLE "TrainingBudget" ADD CONSTRAINT "TrainingBudget_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "TrainingBudget_year_branchId_key" ON "TrainingBudget"("year", "branchId");
