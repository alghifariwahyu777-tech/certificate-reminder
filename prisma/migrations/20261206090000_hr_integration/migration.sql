-- Integrasi HC Hub, SIMOB, Inventra (Fase 1 dan 2)

-- Employee: data kepegawaian lengkap
ALTER TABLE "Employee" ADD COLUMN "employeeType" TEXT NOT NULL DEFAULT 'PT',
ADD COLUMN "nik" TEXT, ADD COLUMN "birthPlace" TEXT, ADD COLUMN "birthDate" TIMESTAMP(3),
ADD COLUMN "gender" TEXT, ADD COLUMN "religion" TEXT, ADD COLUMN "maritalStatus" TEXT,
ADD COLUMN "childrenCount" INTEGER, ADD COLUMN "education" TEXT, ADD COLUMN "major" TEXT,
ADD COLUMN "npwp" TEXT, ADD COLUMN "phone" TEXT, ADD COLUMN "address" TEXT,
ADD COLUMN "bankName" TEXT, ADD COLUMN "bankAccount" TEXT, ADD COLUMN "jobLevel" TEXT,
ADD COLUMN "field" TEXT, ADD COLUMN "portfolio" TEXT, ADD COLUMN "workUnit" TEXT,
ADD COLUMN "workLocation" TEXT, ADD COLUMN "structuralRole" TEXT, ADD COLUMN "lsCompany" TEXT,
ADD COLUMN "projectId" TEXT, ADD COLUMN "joinDate" TIMESTAMP(3), ADD COLUMN "exitDate" TIMESTAMP(3),
ADD COLUMN "notes" TEXT;
CREATE INDEX "Employee_employeeType_idx" ON "Employee"("employeeType");
CREATE INDEX "Employee_projectId_idx" ON "Employee"("projectId");
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Kontrak pegawai (PKWT)
CREATE TABLE "EmployeeContract" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "contractType" TEXT NOT NULL,
    "parentId" TEXT,
    "amendmentNo" INTEGER,
    "contractNumber" TEXT NOT NULL,
    "issueDate" TIMESTAMP(3) NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT,
    "position" TEXT,
    "basicWage" DECIMAL(65,30),
    "attendanceAllowance" DECIMAL(65,30),
    "absenceDeduction" DECIMAL(65,30),
    "otherAllowances" TEXT,
    "notes" TEXT,
    "fileUrl" TEXT,
    "driveFileId" TEXT,
    "fileMimeType" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EmployeeContract_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EmployeeContract_contractNumber_key" ON "EmployeeContract"("contractNumber");
CREATE INDEX "EmployeeContract_employeeId_idx" ON "EmployeeContract"("employeeId");
CREATE INDEX "EmployeeContract_endDate_idx" ON "EmployeeContract"("endDate");
CREATE INDEX "EmployeeContract_parentId_idx" ON "EmployeeContract"("parentId");
CREATE INDEX "EmployeeContract_projectId_idx" ON "EmployeeContract"("projectId");
ALTER TABLE "EmployeeContract" ADD CONSTRAINT "EmployeeContract_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EmployeeContract" ADD CONSTRAINT "EmployeeContract_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "EmployeeContract"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EmployeeContract" ADD CONSTRAINT "EmployeeContract_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Resign / PHK
CREATE TABLE "EmployeeTermination" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "submittedDate" TIMESTAMP(3) NOT NULL,
    "effectiveDate" TIMESTAMP(3) NOT NULL,
    "reason" TEXT,
    "letterComplete" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'DIJADWALKAN',
    "appliedAt" TIMESTAMP(3),
    "fileUrl" TEXT,
    "driveFileId" TEXT,
    "fileMimeType" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EmployeeTermination_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EmployeeTermination_employeeId_idx" ON "EmployeeTermination"("employeeId");
CREATE INDEX "EmployeeTermination_status_idx" ON "EmployeeTermination"("status");
ALTER TABLE "EmployeeTermination" ADD CONSTRAINT "EmployeeTermination_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Asesmen psikologi
CREATE TABLE "EmployeeAssessment" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "assessmentDate" TIMESTAMP(3) NOT NULL,
    "expiryDate" TIMESTAMP(3) NOT NULL,
    "result" TEXT,
    "institution" TEXT,
    "notes" TEXT,
    "fileUrl" TEXT,
    "driveFileId" TEXT,
    "fileMimeType" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmployeeAssessment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EmployeeAssessment_employeeId_idx" ON "EmployeeAssessment"("employeeId");
CREATE INDEX "EmployeeAssessment_expiryDate_idx" ON "EmployeeAssessment"("expiryDate");
ALTER TABLE "EmployeeAssessment" ADD CONSTRAINT "EmployeeAssessment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Log pengingat SDM
CREATE TABLE "HrReminderLog" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HrReminderLog_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "HrReminderLog_key_key" ON "HrReminderLog"("key");
CREATE INDEX "HrReminderLog_kind_idx" ON "HrReminderLog"("kind");

-- Pengaturan SDM
ALTER TABLE "AppSettings" ADD COLUMN "branchCode" TEXT NOT NULL DEFAULT 'CAB',
ADD COLUMN "hrReminderRecipients" TEXT,
ADD COLUMN "contractWarningDays" INTEGER NOT NULL DEFAULT 60;

-- Sertifikasi personil setara brevet SIMOB
ALTER TABLE "PersonnelCertification" ALTER COLUMN "expiryDate" DROP NOT NULL;
ALTER TABLE "PersonnelCertification" ADD COLUMN "isLifetime" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "passStatus" TEXT NOT NULL DEFAULT 'LULUS',
ADD COLUMN "renewalStatus" TEXT, ADD COLUMN "renewalNote" TEXT,
ADD COLUMN "renewedFromId" TEXT, ADD COLUMN "trainingType" TEXT,
ADD COLUMN "cost" DECIMAL(65,30), ADD COLUMN "invoiceNumber" TEXT,
ADD COLUMN "projectId" TEXT, ADD COLUMN "portfolio" TEXT;
CREATE UNIQUE INDEX "PersonnelCertification_renewedFromId_key" ON "PersonnelCertification"("renewedFromId");
CREATE INDEX "PersonnelCertification_projectId_idx" ON "PersonnelCertification"("projectId");
ALTER TABLE "PersonnelCertification" ADD CONSTRAINT "PersonnelCertification_renewedFromId_fkey" FOREIGN KEY ("renewedFromId") REFERENCES "PersonnelCertification"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PersonnelCertification" ADD CONSTRAINT "PersonnelCertification_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Kalibrasi (Inventra)
ALTER TABLE "Equipment" ADD COLUMN "reminderProcessedAt" TIMESTAMP(3),
ADD COLUMN "reminderProcessedFor" TIMESTAMP(3),
ADD COLUMN "reminderProcessedBy" TEXT;

CREATE TABLE "CalibrationRequest" (
    "id" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "expiryAtRequest" TIMESTAMP(3),
    "reason" TEXT NOT NULL,
    "requestedDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'DIAJUKAN',
    "log" TEXT,
    "requestedById" TEXT,
    "requestedBy" TEXT NOT NULL,
    "requesterEmail" TEXT,
    "handledBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CalibrationRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CalibrationRequest_equipmentId_idx" ON "CalibrationRequest"("equipmentId");
CREATE INDEX "CalibrationRequest_status_idx" ON "CalibrationRequest"("status");
ALTER TABLE "CalibrationRequest" ADD CONSTRAINT "CalibrationRequest_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
