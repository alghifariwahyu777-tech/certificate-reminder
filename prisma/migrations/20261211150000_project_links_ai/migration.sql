-- v87: tautan project ke Daftar Klien dan akun PIC, alat per project, Asisten AI (opsional)

ALTER TABLE "Project" ADD COLUMN "clientId" TEXT;
ALTER TABLE "Project" ADD COLUMN "picUserId" TEXT;
ALTER TABLE "Project" ADD CONSTRAINT "Project_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Project" ADD CONSTRAINT "Project_picUserId_fkey" FOREIGN KEY ("picUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Project_clientId_idx" ON "Project"("clientId");
CREATE INDEX "Project_picUserId_idx" ON "Project"("picUserId");

-- 1) Klien yang belum ada di Daftar Klien dibuat dari nama klien project (per cabang).
INSERT INTO "Client" ("id", "name", "branchId", "createdAt")
SELECT 'cl' || replace(gen_random_uuid()::text, '-', ''), x.name, x."branchId", NOW()
FROM (
  SELECT DISTINCT ON (p."branchId", lower(btrim(p."clientName"))) btrim(p."clientName") AS name, p."branchId"
  FROM "Project" p
  WHERE btrim(coalesce(p."clientName", '')) <> ''
  ORDER BY p."branchId", lower(btrim(p."clientName")), p."createdAt"
) x
WHERE NOT EXISTS (
  SELECT 1 FROM "Client" c
  WHERE lower(btrim(c."name")) = lower(x.name) AND c."branchId" IS NOT DISTINCT FROM x."branchId"
);

-- 2) Tautkan project ke klien dengan nama yang sama di cabang yang sama.
UPDATE "Project" p SET "clientId" = c."id"
FROM "Client" c
WHERE p."clientId" IS NULL
  AND lower(btrim(c."name")) = lower(btrim(p."clientName"))
  AND c."branchId" IS NOT DISTINCT FROM p."branchId";

-- 3) Tautkan PIC ke akun pengguna lewat email PIC.
UPDATE "Project" p SET "picUserId" = u."id"
FROM "User" u
WHERE p."picUserId" IS NULL AND p."picEmail" IS NOT NULL
  AND lower(btrim(u."email")) = lower(btrim(p."picEmail"));

-- 4) Alat per project
CREATE TABLE "ProjectEquipment" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "equipmentId" TEXT NOT NULL,
  "startDate" TIMESTAMP(3),
  "endDate" TIMESTAMP(3),
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" TEXT,
  CONSTRAINT "ProjectEquipment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProjectEquipment_projectId_equipmentId_key" ON "ProjectEquipment"("projectId", "equipmentId");
CREATE INDEX "ProjectEquipment_equipmentId_idx" ON "ProjectEquipment"("equipmentId");
ALTER TABLE "ProjectEquipment" ADD CONSTRAINT "ProjectEquipment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectEquipment" ADD CONSTRAINT "ProjectEquipment_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 5) Asisten AI (mati secara bawaan)
ALTER TABLE "AppSettings" ADD COLUMN "aiEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AppSettings" ADD COLUMN "aiRoles" TEXT NOT NULL DEFAULT 'ADMIN,MANAGEMENT,PM';
ALTER TABLE "AppSettings" ADD COLUMN "aiDailyLimit" INTEGER NOT NULL DEFAULT 20;
ALTER TABLE "AppSettings" ADD COLUMN "aiDocReadEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AppSettings" ADD COLUMN "aiSummaryEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AppSettings" ADD COLUMN "aiChatEnabled" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "AiUsageLog" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "feature" TEXT NOT NULL,
  "ok" BOOLEAN NOT NULL DEFAULT true,
  "inputChars" INTEGER NOT NULL DEFAULT 0,
  "outputChars" INTEGER NOT NULL DEFAULT 0,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiUsageLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AiUsageLog_userId_createdAt_idx" ON "AiUsageLog"("userId", "createdAt");
ALTER TABLE "AiUsageLog" ADD CONSTRAINT "AiUsageLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
