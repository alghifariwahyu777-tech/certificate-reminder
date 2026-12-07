-- Integrasi KOMPAS (COA, RBO) dan modul HC Hub/SIMOB lanjutan (kompensasi, coaching, MCU, LMS, LNA)

ALTER TABLE "AppSettings" ADD COLUMN "umkMaxAmount" DECIMAL(65,30) NOT NULL DEFAULT 25000000,
ADD COLUMN "umkPerWeek" INTEGER NOT NULL DEFAULT 2;

CREATE TABLE "CoaAccount" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "sectionName" TEXT NOT NULL,
    "subCode" TEXT,
    "subName" TEXT,
    "isCost" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "CoaAccount_pkey" PRIMARY KEY ("code")
);

CREATE TABLE "CostCenterCode" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "CostCenterCode_pkey" PRIMARY KEY ("code")
);

CREATE TABLE "MasterPortfolio" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "abbr" TEXT,
    "parentId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "MasterPortfolio_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "MasterPortfolio_kind_idx" ON "MasterPortfolio"("kind");
CREATE INDEX "MasterPortfolio_parentId_idx" ON "MasterPortfolio"("parentId");
ALTER TABLE "MasterPortfolio" ADD CONSTRAINT "MasterPortfolio_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "MasterPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CostDocument" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "number" TEXT,
    "docDate" TIMESTAMP(3) NOT NULL,
    "period" TEXT NOT NULL,
    "vendor" TEXT,
    "amount" DECIMAL(65,30),
    "requester" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AKTIF',
    "settledAt" TIMESTAMP(3),
    "ruleOverride" BOOLEAN NOT NULL DEFAULT false,
    "cancelReason" TEXT,
    "notes" TEXT,
    "fileUrl" TEXT,
    "driveFileId" TEXT,
    "fileMimeType" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CostDocument_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CostDocument_type_idx" ON "CostDocument"("type");
CREATE INDEX "CostDocument_status_idx" ON "CostDocument"("status");
CREATE INDEX "CostDocument_docDate_idx" ON "CostDocument"("docDate");

CREATE TABLE "CostDocumentLine" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "projectId" TEXT,
    "costCenter" TEXT NOT NULL DEFAULT '06',
    "accountCode" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "description" TEXT,
    "employeeId" TEXT,
    CONSTRAINT "CostDocumentLine_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CostDocumentLine_documentId_idx" ON "CostDocumentLine"("documentId");
CREATE INDEX "CostDocumentLine_projectId_idx" ON "CostDocumentLine"("projectId");
ALTER TABLE "CostDocumentLine" ADD CONSTRAINT "CostDocumentLine_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "CostDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CostDocumentLine" ADD CONSTRAINT "CostDocumentLine_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CostDocumentLine" ADD CONSTRAINT "CostDocumentLine_accountCode_fkey" FOREIGN KEY ("accountCode") REFERENCES "CoaAccount"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CostDocumentLine" ADD CONSTRAINT "CostDocumentLine_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ProjectExpense" ADD COLUMN "costLineId" TEXT;
CREATE UNIQUE INDEX "ProjectExpense_costLineId_key" ON "ProjectExpense"("costLineId");
ALTER TABLE "ProjectExpense" ADD CONSTRAINT "ProjectExpense_costLineId_fkey" FOREIGN KEY ("costLineId") REFERENCES "CostDocumentLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "EmployeeCompensation" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "endWorkDate" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "wage" DECIMAL(65,30) NOT NULL,
    "serviceMonths" INTEGER NOT NULL,
    "serviceDays" INTEGER NOT NULL,
    "wageMonths" DECIMAL(65,30) NOT NULL,
    "wageDays" DECIMAL(65,30) NOT NULL,
    "total" DECIMAL(65,30) NOT NULL,
    "rounded" DECIMAL(65,30) NOT NULL,
    "bastNumber" TEXT,
    "bastDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'DIHITUNG',
    "paidDate" TIMESTAMP(3),
    "fileUrl" TEXT,
    "driveFileId" TEXT,
    "fileMimeType" TEXT,
    "notes" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EmployeeCompensation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EmployeeCompensation_contractId_key" ON "EmployeeCompensation"("contractId");
CREATE UNIQUE INDEX "EmployeeCompensation_bastNumber_key" ON "EmployeeCompensation"("bastNumber");
CREATE INDEX "EmployeeCompensation_employeeId_idx" ON "EmployeeCompensation"("employeeId");
CREATE INDEX "EmployeeCompensation_status_idx" ON "EmployeeCompensation"("status");
ALTER TABLE "EmployeeCompensation" ADD CONSTRAINT "EmployeeCompensation_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EmployeeCompensation" ADD CONSTRAINT "EmployeeCompensation_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "EmployeeContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "EmployeeCoaching" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "quarter" INTEGER NOT NULL,
    "coachingDate" TIMESTAMP(3) NOT NULL,
    "coach" TEXT,
    "topic" TEXT,
    "notes" TEXT,
    "fileUrl" TEXT,
    "driveFileId" TEXT,
    "fileMimeType" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmployeeCoaching_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EmployeeCoaching_employeeId_idx" ON "EmployeeCoaching"("employeeId");
CREATE INDEX "EmployeeCoaching_year_quarter_idx" ON "EmployeeCoaching"("year", "quarter");
ALTER TABLE "EmployeeCoaching" ADD CONSTRAINT "EmployeeCoaching_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "EmployeeMcu" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "mcuDate" TIMESTAMP(3),
    "packageName" TEXT,
    "result" TEXT,
    "paymentStatus" TEXT,
    "budgetSource" TEXT,
    "projectId" TEXT,
    "invoiceAmount" DECIMAL(65,30),
    "letterNumber" TEXT,
    "letterDate" TIMESTAMP(3),
    "fileUrl" TEXT,
    "driveFileId" TEXT,
    "fileMimeType" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmployeeMcu_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EmployeeMcu_employeeId_idx" ON "EmployeeMcu"("employeeId");
CREATE INDEX "EmployeeMcu_year_idx" ON "EmployeeMcu"("year");
ALTER TABLE "EmployeeMcu" ADD CONSTRAINT "EmployeeMcu_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TrainingBudget" (
    "year" INTEGER NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "targetBrevet" INTEGER,
    "targetTraining" INTEGER,
    "notes" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TrainingBudget_pkey" PRIMARY KEY ("year")
);

CREATE TABLE "TrainingRequest" (
    "id" TEXT NOT NULL,
    "requestType" TEXT NOT NULL DEFAULT 'BARU',
    "trainingName" TEXT NOT NULL,
    "trainingType" TEXT,
    "businessIssue" TEXT,
    "neededBy" TIMESTAMP(3),
    "quota" INTEGER,
    "estimatedCost" DECIMAL(65,30),
    "proposedVendor" TEXT,
    "projectId" TEXT,
    "portfolio" TEXT,
    "requiresAgreement" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'DIAJUKAN',
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "vendor" TEXT,
    "location" TEXT,
    "method" TEXT,
    "cost" DECIMAL(65,30),
    "invoiceNumber" TEXT,
    "validityMonths" INTEGER,
    "categoryId" TEXT,
    "hcNote" TEXT,
    "requestedById" TEXT,
    "requestedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TrainingRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TrainingRequest_status_idx" ON "TrainingRequest"("status");
ALTER TABLE "TrainingRequest" ADD CONSTRAINT "TrainingRequest_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "TrainingParticipant" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "result" TEXT NOT NULL DEFAULT 'BELUM',
    "agreementNumber" TEXT,
    "agreementFileUrl" TEXT,
    "agreementDriveFileId" TEXT,
    "certificateNumber" TEXT,
    "certFileUrl" TEXT,
    "certDriveFileId" TEXT,
    "certFileMimeType" TEXT,
    "certificationId" TEXT,
    CONSTRAINT "TrainingParticipant_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TrainingParticipant_certificationId_key" ON "TrainingParticipant"("certificationId");
CREATE UNIQUE INDEX "TrainingParticipant_requestId_employeeId_key" ON "TrainingParticipant"("requestId", "employeeId");
CREATE INDEX "TrainingParticipant_employeeId_idx" ON "TrainingParticipant"("employeeId");
ALTER TABLE "TrainingParticipant" ADD CONSTRAINT "TrainingParticipant_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "TrainingRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrainingParticipant" ADD CONSTRAINT "TrainingParticipant_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrainingParticipant" ADD CONSTRAINT "TrainingParticipant_certificationId_fkey" FOREIGN KEY ("certificationId") REFERENCES "PersonnelCertification"("id") ON DELETE SET NULL ON UPDATE CASCADE;
