import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().min(1, "Email wajib diisi").email("Format email tidak valid"),
  password: z.string().min(1, "Password wajib diisi"),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const categorySchema = z.object({
  name: z.string().min(1, "Nama kategori wajib diisi").max(50, "Maksimal 50 karakter"),
});
export type CategoryInput = z.infer<typeof categorySchema>;

export const certificateSchema = z
  .object({
    certificateNumber: z.string().min(1, "Nomor sertifikat wajib diisi"),
    certificateName: z.string().min(1, "Nama sertifikat wajib diisi"),
    categoryId: z.string().min(1, "Kategori wajib dipilih"),
    clientId: z.string().min(1, "Klien wajib dipilih"),
    departmentId: z.string().optional(),
    issuingBody: z.string().optional(),
    issueDate: z.string().min(1, "Tanggal terbit wajib diisi"),
    validFrom: z.string().optional(),
    expiryDate: z.string().min(1, "Tanggal expired wajib diisi"),
    storageLocation: z.string().optional(),
    pic: z.string().min(1, "PIC wajib diisi"),
    picEmail: z.string().email("Format email tidak valid").optional().or(z.literal("")),
    ccEmail: z.string().email("Format email CC tidak valid").optional().or(z.literal("")),
    description: z.string().optional(),
    notes: z.string().optional(),
    fileUrl: z.string().optional(),
    driveFileId: z.string().optional(),
    fileMimeType: z.string().optional(),
  })
  .refine((data) => new Date(data.expiryDate) > new Date(data.issueDate), {
    message: "Tanggal expired harus lebih besar dari tanggal terbit",
    path: ["expiryDate"],
  });
export type CertificateInput = z.infer<typeof certificateSchema>;

const emailList = z
  .string()
  .max(2000)
  .optional()
  .nullable()
  .refine((v) => (v || "").split(/[\s,;]+/).filter(Boolean).every((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)), "Ada alamat email yang tidak valid");

/** Cabang (satu instalasi pusat, data dipisah per cabang). */
export const branchSchema = z.object({
  code: z.string().trim().min(2, "Kode cabang minimal 2 huruf").max(10, "Kode cabang maksimal 10 huruf").regex(/^[A-Za-z0-9]+$/, "Kode cabang hanya huruf dan angka"),
  name: z.string().trim().min(1, "Nama cabang wajib diisi").max(120),
  address: z.string().max(500).optional().nullable(),
  hrReminderRecipients: emailList,
  weeklyReportRecipients: emailList,
  isActive: z.boolean().default(true),
});
export type BranchInput = z.infer<typeof branchSchema>;

export const departmentSchema = z.object({
  name: z.string().min(1, "Nama divisi wajib diisi").max(80, "Maksimal 80 karakter"),
});
export type DepartmentInput = z.infer<typeof departmentSchema>;

export const renewalSchema = z
  .object({
    renewalDate: z.string().min(1, "Tanggal renewal wajib diisi"),
    newCertificateNumber: z.string().min(1, "Nomor sertifikat baru wajib diisi"),
    newValidFrom: z.string().optional(),
    newExpiryDate: z.string().min(1, "Tanggal berakhir baru wajib diisi"),
    notes: z.string().optional(),
    fileUrl: z.string().optional(),
    driveFileId: z.string().optional(),
    fileMimeType: z.string().optional(),
  })
  .refine((data) => new Date(data.newExpiryDate) > new Date(data.renewalDate), {
    message: "Tanggal berakhir baru harus lebih besar dari tanggal renewal",
    path: ["newExpiryDate"],
  });
export type RenewalInput = z.infer<typeof renewalSchema>;

export const clientSchema = z.object({
  name: z.string().min(1, "Nama perusahaan wajib diisi").max(120, "Maksimal 120 karakter"),
  contactPerson: z.string().optional(),
  email: z.string().email("Format email tidak valid").optional().or(z.literal("")),
  phone: z.string().optional(),
  address: z.string().optional(),
});
export type ClientInput = z.infer<typeof clientSchema>;

export const createUserSchema = z.object({
  name: z.string().min(1, "Nama wajib diisi"),
  email: z.string().min(1, "Email wajib diisi").email("Format email tidak valid"),
  password: z.string().min(6, "Password minimal 6 karakter"),
  role: z.enum(["ADMIN", "MANAGEMENT", "PM", "QHSE", "HC", "FINANCE", "VIEWER"], { errorMap: () => ({ message: "Peran tidak valid" }) }),
  /** kosong = pengguna pusat (melihat semua cabang) */
  branchId: z.string().optional().nullable(),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  name: z.string().min(1, "Nama wajib diisi"),
  role: z.enum(["ADMIN", "MANAGEMENT", "PM", "QHSE", "HC", "FINANCE", "VIEWER"], { errorMap: () => ({ message: "Peran tidak valid" }) }),
  isActive: z.boolean(),
  password: z.string().min(6, "Password minimal 6 karakter").optional().or(z.literal("")),
  branchId: z.string().optional().nullable(),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Password saat ini wajib diisi"),
    newPassword: z.string().min(6, "Password baru minimal 6 karakter"),
    confirmPassword: z.string().min(1, "Konfirmasi password wajib diisi"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Konfirmasi password tidak cocok",
    path: ["confirmPassword"],
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

const simpleTemplateSchema = z.object({
  mode: z.literal("SIMPLE"),
  subject: z.string().min(1, "Subjek wajib diisi").max(200, "Maksimal 200 karakter"),
  companyName: z.string().min(1, "Nama perusahaan wajib diisi"),
  systemName: z.string().min(1, "Nama sistem wajib diisi"),
  greeting: z.string().min(1, "Salam pembuka wajib diisi"),
  introText: z.string().min(1, "Paragraf pembuka wajib diisi"),
  closingText: z.string().min(1, "Paragraf penutup wajib diisi"),
  buttonText: z.string().min(1, "Teks tombol wajib diisi"),
  footerText: z.string().min(1, "Teks footer wajib diisi"),
});

const advancedTemplateSchema = z.object({
  mode: z.literal("ADVANCED"),
  subject: z.string().min(1, "Subjek wajib diisi").max(200, "Maksimal 200 karakter"),
  bodyHtml: z.string().min(1, "Isi template wajib diisi"),
});

export const emailTemplateSchema = z.discriminatedUnion("mode", [simpleTemplateSchema, advancedTemplateSchema]);
export type EmailTemplateInput = z.infer<typeof emailTemplateSchema>;

const simplePersonnelTemplateSchema = z.object({
  mode: z.literal("SIMPLE"),
  subject: z.string().min(1, "Subjek wajib diisi").max(200, "Maksimal 200 karakter"),
  companyName: z.string().min(1, "Nama perusahaan wajib diisi"),
  systemName: z.string().min(1, "Nama sistem wajib diisi"),
  greeting: z.string().min(1, "Salam pembuka wajib diisi"),
  introText: z.string().min(1, "Paragraf pembuka wajib diisi"),
  closingText: z.string().min(1, "Paragraf penutup wajib diisi"),
  footerText: z.string().min(1, "Teks footer wajib diisi"),
});

export const personnelEmailTemplateSchema = z.discriminatedUnion("mode", [
  simplePersonnelTemplateSchema,
  advancedTemplateSchema,
]);
export type PersonnelEmailTemplateInput = z.infer<typeof personnelEmailTemplateSchema>;

const simpleProjectTemplateSchema = z.object({
  mode: z.literal("SIMPLE"),
  subject: z.string().min(1, "Subjek wajib diisi").max(200, "Maksimal 200 karakter"),
  companyName: z.string().min(1, "Nama perusahaan wajib diisi"),
  systemName: z.string().min(1, "Nama sistem wajib diisi"),
  greeting: z.string().min(1, "Salam pembuka wajib diisi"),
  introText: z.string().min(1, "Paragraf pembuka wajib diisi"),
  closingText: z.string().min(1, "Paragraf penutup wajib diisi"),
  footerText: z.string().min(1, "Teks footer wajib diisi"),
});

export const projectEmailTemplateSchema = z.discriminatedUnion("mode", [
  simpleProjectTemplateSchema,
  advancedTemplateSchema,
]);
export type ProjectEmailTemplateInput = z.infer<typeof projectEmailTemplateSchema>;

const simpleEquipmentTemplateSchema = z.object({
  mode: z.literal("SIMPLE"),
  subject: z.string().min(1, "Subjek wajib diisi").max(200, "Maksimal 200 karakter"),
  companyName: z.string().min(1, "Nama perusahaan wajib diisi"),
  systemName: z.string().min(1, "Nama sistem wajib diisi"),
  greeting: z.string().min(1, "Salam pembuka wajib diisi"),
  introText: z.string().min(1, "Paragraf pembuka wajib diisi"),
  closingText: z.string().min(1, "Paragraf penutup wajib diisi"),
  footerText: z.string().min(1, "Teks footer wajib diisi"),
});

export const equipmentEmailTemplateSchema = z.discriminatedUnion("mode", [
  simpleEquipmentTemplateSchema,
  advancedTemplateSchema,
]);
export type EquipmentEmailTemplateInput = z.infer<typeof equipmentEmailTemplateSchema>;

export const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB
export const ACCEPTED_FILE_TYPES = ["application/pdf", "image/jpeg", "image/jpg", "image/png"];

// --- Phase 4: Service Catalog ---

export const serviceSchema = z.object({
  name: z.string().min(1, "Nama layanan wajib diisi").max(120, "Maksimal 120 karakter"),
  code: z
    .string()
    .min(1, "Kode layanan wajib diisi")
    .max(30, "Maksimal 30 karakter")
    .regex(/^[A-Za-z0-9-]+$/, "Kode hanya boleh huruf, angka, dan tanda -"),
  description: z.string().optional(),
  isActive: z.boolean(),
  requiresAudit: z.boolean(),
  requiresSurveillance: z.boolean(),
  surveillanceCount: z.coerce.number().int().min(1).max(20).optional().nullable(),
  surveillanceIntervalMonths: z.coerce.number().int().min(1).max(60).optional().nullable(),
  estimatedProcessingDays: z.coerce.number().int().min(1).max(365).optional().nullable(),
});
export type ServiceInput = z.infer<typeof serviceSchema>;

export const documentTypeSchema = z.object({
  name: z.string().min(1, "Nama dokumen wajib diisi").max(120, "Maksimal 120 karakter"),
  description: z.string().optional(),
});
export type DocumentTypeInput = z.infer<typeof documentTypeSchema>;

export const serviceRequirementSchema = z.object({
  documentTypeId: z.string().min(1, "Jenis dokumen wajib dipilih"),
  mandatory: z.boolean(),
  allowedFileTypes: z.string().min(1, "Minimal satu tipe file"),
  maxFileSizeMB: z.coerce.number().int().min(1).max(50),
  templateUrl: z.string().optional(),
  displayOrder: z.coerce.number().int().min(0),
});
export type ServiceRequirementInput = z.infer<typeof serviceRequirementSchema>;

export const STAGE_TYPES = [
  "APPLICATION",
  "DOCUMENT_REVIEW",
  "PREPARATION",
  "AUDIT",
  "ASSESSMENT",
  "CERTIFICATION_DECISION",
  "CERTIFICATE_ISSUANCE",
  "SURVEILLANCE",
  "COMPLETED",
  "CUSTOM",
] as const;

export const workflowStageSchema = z.object({
  name: z.string().min(1, "Nama tahap wajib diisi").max(120, "Maksimal 120 karakter"),
  stageType: z.enum(STAGE_TYPES),
  sequence: z.coerce.number().int().min(1),
  slaDays: z.coerce.number().int().min(0).optional().nullable(),
  picRole: z.string().optional(),
  clientVisible: z.boolean(),
  clientDescription: z.string().optional(),
});
export type WorkflowStageInput = z.infer<typeof workflowStageSchema>;

// --- Phase 5: Application ---

export const APPLICATION_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "DOCUMENT_REVIEW",
  "REVISION_REQUIRED",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
  "COMPLETED",
] as const;

export const applicationSchema = z.object({
  serviceId: z.string().min(1, "Layanan wajib dipilih"),
  contactName: z.string().min(1, "Nama kontak wajib diisi").max(120, "Maksimal 120 karakter"),
  contactPosition: z.string().max(120, "Maksimal 120 karakter").optional(),
  contactEmail: z.string().min(1, "Email PIC wajib diisi").email("Format email tidak valid"),
  contactPhone: z.string().max(30, "Maksimal 30 karakter").optional(),
  description: z.string().optional(),
});
export type ApplicationInput = z.infer<typeof applicationSchema>;

export const applicationDocumentUploadSchema = z.object({
  serviceRequirementId: z.string().min(1),
  fileUrl: z.string().min(1),
  driveFileId: z.string().min(1),
  fileMimeType: z.string().min(1),
});
export type ApplicationDocumentUploadInput = z.infer<typeof applicationDocumentUploadSchema>;

export const documentReviewSchema = z.object({
  status: z.enum(["APPROVED", "REVISION_REQUIRED"]),
  reviewComment: z.string().max(1000, "Maksimal 1000 karakter").optional(),
});
export type DocumentReviewInput = z.infer<typeof documentReviewSchema>;

export const applicationStatusSchema = z.object({
  status: z.enum(APPLICATION_STATUSES),
  notes: z.string().max(1000, "Maksimal 1000 karakter").optional(),
});
export type ApplicationStatusInput = z.infer<typeof applicationStatusSchema>;

// --- Phase 6: Tracking ---

export const applicationStageSchema = z.object({
  status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED"]),
  picName: z.string().max(120, "Maksimal 120 karakter").optional(),
  internalNote: z.string().max(1000, "Maksimal 1000 karakter").optional(),
});
export type ApplicationStageInput = z.infer<typeof applicationStageSchema>;

// --- Phase 7: Certificate Issuance ---

export const issueCertificateSchema = z.object({
  certificateNumber: z.string().min(1, "Nomor sertifikat wajib diisi").max(100),
  certificateName: z.string().min(1, "Nama sertifikat wajib diisi").max(200),
  categoryId: z.string().min(1, "Kategori wajib dipilih"),
  departmentId: z.string().optional(),
  issuingBody: z.string().optional(),
  issueDate: z.string().min(1, "Tanggal terbit wajib diisi"),
  validFrom: z.string().optional(),
  expiryDate: z.string().min(1, "Tanggal berakhir wajib diisi"),
  storageLocation: z.string().optional(),
  pic: z.string().min(1, "PIC wajib diisi"),
  picEmail: z.string().email("Format email tidak valid").optional().or(z.literal("")),
  ccEmail: z.string().optional(),
  description: z.string().optional(),
  notes: z.string().optional(),
  fileUrl: z.string().min(1, "Dokumen sertifikat wajib diunggah"),
  driveFileId: z.string().min(1),
  fileMimeType: z.string().min(1),
});
export type IssueCertificateInput = z.infer<typeof issueCertificateSchema>;

// --- Monitoring: Contract Value ---

export const contractValueSchema = z.object({
  contractValue: z.coerce.number().min(0, "Nilai kontrak tidak boleh negatif"),
});
export type ContractValueInput = z.infer<typeof contractValueSchema>;

// --- Phase 8: Surveillance ---

export const surveillanceSchema = z.object({
  status: z.enum(["SCHEDULED", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "POSTPONED"]),
  scheduledDate: z.string().min(1, "Tanggal jadwal wajib diisi"),
  picName: z.string().max(120, "Maksimal 120 karakter").optional(),
  notes: z.string().max(1000, "Maksimal 1000 karakter").optional(),
  result: z.string().max(1000, "Maksimal 1000 karakter").optional(),
});
export type SurveillanceInput = z.infer<typeof surveillanceSchema>;

// --- Personnel Certification Reminder ---

const optText = (max = 200) => z.string().max(max, `Maksimal ${max} karakter`).optional().nullable();
const optDate = z
  .string()
  .optional()
  .nullable()
  .refine((v) => !v || !Number.isNaN(Date.parse(v)), "Tanggal tidak valid");

export const employeeSchema = z.object({
  name: z.string().min(1, "Nama wajib diisi").max(120, "Maksimal 120 karakter"),
  employeeId: z.string().max(50, "Maksimal 50 karakter").optional(),
  position: z.string().max(120, "Maksimal 120 karakter").optional(),
  departmentId: z.string().optional(),
  email: z.string().min(1, "Email wajib diisi").email("Format email tidak valid"),
  isActive: z.boolean(),
  // --- data kepegawaian (sumber: HC Hub, sheet Pegawai) ---
  employeeType: z.enum(["PT", "PTT Reguler", "PTT Proyek", "LS"]).optional(),
  nik: z
    .string()
    .optional()
    .nullable()
    .refine((v) => !v || /^\d{16}$/.test(v), "NIK harus 16 digit angka"),
  birthPlace: optText(80),
  birthDate: optDate,
  gender: optText(20),
  religion: optText(40),
  maritalStatus: optText(40),
  childrenCount: z.number().int().min(0).max(20).optional().nullable(),
  education: optText(20),
  major: optText(120),
  npwp: optText(30),
  phone: optText(30),
  address: optText(300),
  bankName: optText(60),
  bankAccount: optText(40),
  jobLevel: optText(20),
  field: optText(60),
  portfolio: optText(60),
  workUnit: optText(120),
  workLocation: optText(120),
  structuralRole: optText(40),
  lsCompany: optText(120),
  projectId: z.string().optional().nullable(),
  joinDate: optDate,
  notes: optText(1000),
});
export type EmployeeInput = z.infer<typeof employeeSchema>;

export const personnelCategorySchema = z.object({
  name: z.string().min(1, "Nama kategori wajib diisi").max(120, "Maksimal 120 karakter"),
});
export type PersonnelCategoryInput = z.infer<typeof personnelCategorySchema>;

export const personnelCertificationSchema = z
  .object({
    employeeId: z.string().min(1, "Personil wajib dipilih"),
    categoryId: z.string().min(1, "Kategori wajib dipilih"),
    certificationName: z.string().min(1, "Nama sertifikasi wajib diisi").max(200, "Maksimal 200 karakter"),
    certificationNumber: z.string().max(100, "Maksimal 100 karakter").optional(),
    issuingBody: z.string().max(200, "Maksimal 200 karakter").optional(),
    issueDate: z.string().optional(),
    validFrom: z.string().optional(),
    expiryDate: z.string().optional(),
    ccEmail: z.string().email("Format email tidak valid").optional().or(z.literal("")),
    notes: z.string().optional(),
    fileUrl: z.string().nullable().optional(),
    driveFileId: z.string().nullable().optional(),
    fileMimeType: z.string().nullable().optional(),
    // --- detail brevet (sumber: SIMOB, DataBrevet) ---
    isLifetime: z.boolean().optional(),
    passStatus: z.enum(["LULUS", "TIDAK_LULUS"]).optional(),
    trainingType: z.string().max(80).optional(),
    cost: z
      .string()
      .optional()
      .refine((v) => !v || /^\d+$/.test(v.replace(/\./g, "")), "Biaya hanya angka"),
    invoiceNumber: z.string().max(80).optional(),
    projectId: z.string().optional(),
    portfolio: z.string().max(80).optional(),
  })
  .superRefine((d, ctx) => {
    if (!d.isLifetime && !d.expiryDate && d.passStatus !== "TIDAK_LULUS") ctx.addIssue({ code: "custom", path: ["expiryDate"], message: "Tanggal berakhir wajib diisi, atau centang berlaku selamanya" });
  });
export type PersonnelCertificationInput = z.infer<typeof personnelCertificationSchema>;

// --- Client Portal: self-service password management ---

export const portalChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Password saat ini wajib diisi"),
  newPassword: z.string().min(8, "Password baru minimal 8 karakter"),
});
export type PortalChangePasswordInput = z.infer<typeof portalChangePasswordSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().min(1, "Email wajib diisi").email("Format email tidak valid"),
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(1, "Token wajib ada"),
  newPassword: z.string().min(8, "Password baru minimal 8 karakter"),
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

// --- Project Monitoring ---

export const projectCategorySchema = z.object({
  name: z.string().min(1, "Nama kategori wajib diisi").max(100, "Maksimal 100 karakter"),
});
export type ProjectCategoryInput = z.infer<typeof projectCategorySchema>;

export const projectSchema = z.object({
  projectNumber: z.string().min(1, "Nomor project wajib diisi").max(100, "Maksimal 100 karakter"),
  projectName: z.string().min(1, "Nama project wajib diisi").max(300, "Maksimal 300 karakter"),
  categoryId: z.string().min(1, "Kategori wajib dipilih"),
  clientName: z.string().min(1, "Nama klien/pemberi kerja wajib diisi").max(200, "Maksimal 200 karakter"),
  pic: z.string().min(1, "PIC wajib diisi").max(120, "Maksimal 120 karakter"),
  picEmail: z.string().email("Format email tidak valid").optional().or(z.literal("")),
  ccEmail: z.string().email("Format email tidak valid").optional().or(z.literal("")),
  contractValue: z.string().optional().or(z.literal("")),
  startDate: z.string().optional().or(z.literal("")),
  targetEndDate: z.string().min(1, "Target selesai wajib diisi"),
  actualEndDate: z.string().optional().or(z.literal("")),
  status: z.enum(["ONGOING", "COMPLETED", "CANCELLED"]).default("ONGOING"),
  /** project sederhana: tanpa Gantt dan Kurva S (jasa singkat/ritel) */
  simpleTracking: z.boolean().optional(),
  /** bidang pengelola (BIP, BITU, KACAB, MRW); dipakai menyaring project di Realisasi Biaya */
  division: z.string().max(10).optional().or(z.literal("")),
  description: z.string().optional(),
  notes: z.string().optional(),
  province: z.string().max(60).optional().or(z.literal("")),
  latitude: z
    .string()
    .optional()
    .or(z.literal(""))
    .refine((v) => !v || (!isNaN(Number(v)) && Math.abs(Number(v)) <= 15), "Lintang tidak valid (contoh: -6.2)"),
  longitude: z
    .string()
    .optional()
    .or(z.literal(""))
    .refine((v) => !v || (!isNaN(Number(v)) && Number(v) >= 90 && Number(v) <= 145), "Bujur tidak valid (contoh: 106.8)"),
  fileUrl: z.string().nullable().optional(),
  driveFileId: z.string().nullable().optional(),
  fileMimeType: z.string().nullable().optional(),
});
export type ProjectInput = z.infer<typeof projectSchema>;

export const projectAddendumSchema = z.object({
  addendumNumber: z.string().min(1, "Nomor/nama addendum wajib diisi").max(100, "Maksimal 100 karakter"),
  description: z.string().optional(),
  newTargetEndDate: z.string().min(1, "Target selesai baru wajib diisi"),
  newContractValue: z.string().optional().or(z.literal("")),
  fileUrl: z.string().nullable().optional(),
  driveFileId: z.string().nullable().optional(),
  fileMimeType: z.string().nullable().optional(),
});
export type ProjectAddendumInput = z.infer<typeof projectAddendumSchema>;

// --- Project Monitoring — realisasi ---

const optionalDate = z
  .string()
  .optional()
  .nullable()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || !isNaN(Date.parse(v)), "Format tanggal tidak valid");
const requiredDate = (msg: string) => z.string().min(1, msg).refine((v) => !isNaN(Date.parse(v)), "Format tanggal tidak valid");
const percent = (msg: string) =>
  z.coerce.number({ invalid_type_error: msg }).min(0, "Minimal 0%").max(100, "Maksimal 100%");
const money = (msg: string) => z.coerce.number({ invalid_type_error: msg }).min(0, "Nominal tidak boleh negatif");
const optionalMoney = z
  .union([z.string(), z.number()])
  .optional()
  .nullable()
  .transform((v) => (v === "" || v === null || v === undefined ? null : Number(v)))
  .refine((v) => v === null || (!isNaN(v) && v >= 0), "Nominal tidak valid");
const fileFields = {
  fileUrl: z.string().nullable().optional(),
  driveFileId: z.string().nullable().optional(),
  fileMimeType: z.string().nullable().optional(),
};

export const projectMilestoneSchema = z.object({
  packageId: z.string().max(40).nullable().optional(),
  name: z.string().trim().min(1, "Nama milestone wajib diisi").max(200, "Maksimal 200 karakter"),
  description: z.string().max(2000).optional().nullable(),
  sequence: z.coerce.number().int().min(0).default(0),
  weight: percent("Bobot harus berupa angka"),
  plannedStartDate: optionalDate,
  plannedDate: optionalDate,
  actualStartDate: optionalDate,
  actualDate: optionalDate,
  status: z.enum(["PENDING", "IN_PROGRESS", "DONE"]),
  notes: z.string().max(2000).optional().nullable(),
  ...fileFields,
});
export type ProjectMilestoneInput = z.infer<typeof projectMilestoneSchema>;

export const projectProgressPlanSchema = z.object({
  rows: z
    .array(z.object({ periodDate: requiredDate("Tanggal periode wajib diisi"), plannedPercent: percent("Rencana % harus berupa angka") }))
    .max(400, "Maksimal 400 baris rencana")
    .refine((rows) => new Set(rows.map((r) => r.periodDate)).size === rows.length, "Tanggal periode tidak boleh duplikat"),
});

export const projectProgressReportSchema = z.object({
  reportDate: requiredDate("Tanggal laporan wajib diisi"),
  actualPercent: percent("Progres realisasi harus berupa angka"),
  summary: z.string().max(5000).optional().nullable(),
  nextPlan: z.string().max(5000).optional().nullable(),
  ...fileFields,
});

export const projectTermSchema = z.object({
  packageId: z.string().max(40).nullable().optional(),
  name: z.string().trim().min(1, "Nama termin wajib diisi").max(150, "Maksimal 150 karakter"),
  sequence: z.coerce.number().int().min(0).default(0),
  percent: optionalMoney,
  amount: money("Nominal termin harus berupa angka"),
  requirement: z.string().max(1000).optional().nullable(),
  plannedDate: optionalDate,
  status: z.enum(["PLANNED", "INVOICED", "PAID"]),
  invoiceNumber: z.string().max(100).optional().nullable(),
  invoiceDate: optionalDate,
  dueDate: optionalDate,
  paidDate: optionalDate,
  paidAmount: optionalMoney,
  notes: z.string().max(2000).optional().nullable(),
  ...fileFields,
});

export const projectBudgetItemSchema = z.object({
  packageId: z.string().max(40).nullable().optional(),
  category: z.string().trim().min(1, "Kategori biaya wajib diisi").max(100),
  description: z.string().max(500).optional().nullable(),
  amount: money("Nominal anggaran harus berupa angka"),
});

export const projectExpenseSchema = z.object({
  packageId: z.string().max(40).nullable().optional(),
  expenseDate: requiredDate("Tanggal biaya wajib diisi"),
  category: z.string().trim().min(1, "Kategori biaya wajib diisi").max(100),
  description: z.string().trim().min(1, "Keterangan wajib diisi").max(500),
  amount: money("Nominal biaya harus berupa angka"),
  cause: z.enum(["NORMAL", "DELAY", "EXTRA_SCOPE", "REWORK"]).default("NORMAL"),
  referenceNo: z.string().max(100).optional().nullable(),
  ...fileFields,
});

export const projectIssueSchema = z.object({
  type: z.enum(["ISSUE", "RISK"]),
  title: z.string().trim().min(1, "Judul wajib diisi").max(200, "Maksimal 200 karakter"),
  description: z.string().max(5000).optional().nullable(),
  impact: z.enum(["LOW", "MEDIUM", "HIGH"]),
  likelihood: z.enum(["LOW", "MEDIUM", "HIGH"]).optional().default("MEDIUM"),
  category: z.enum(["TEKNIS", "KLIEN", "SDM", "KEUANGAN", "HSE", "ALAM", "LAINNYA"]).optional().nullable().or(z.literal("").transform(() => null)),
  owner: z.string().max(150).optional().nullable(),
  targetDate: optionalDate,
  status: z.enum(["OPEN", "CLOSED"]),
  resolution: z.string().max(5000).optional().nullable(),
});

export const projectMonitoringSettingsSchema = z
  .object({
    projectDeviationWarning: z.coerce.number().min(0).max(100),
    projectDeviationCritical: z.coerce.number().min(0).max(100),
    projectProgressStaleDays: z.coerce.number().int().min(1).max(365),
    projectInvoiceOverdueDays: z.coerce.number().int().min(1).max(365),
    projectMarginDropAlert: z.coerce.number().min(1).max(100).optional(),
  })
  .refine((v) => v.projectDeviationCritical >= v.projectDeviationWarning, {
    message: "Ambang kritis harus lebih besar atau sama dengan ambang waspada",
  });

// --- Equipment Calibration ---

export const equipmentCategorySchema = z.object({
  name: z.string().min(1, "Nama kategori wajib diisi").max(100, "Maksimal 100 karakter"),
});
export type EquipmentCategoryInput = z.infer<typeof equipmentCategorySchema>;

export const equipmentSchema = z.object({
  name: z.string().min(1, "Nama alat wajib diisi").max(200, "Maksimal 200 karakter"),
  assetNumber: z.string().max(100, "Maksimal 100 karakter").optional(),
  serialNumber: z.string().max(100, "Maksimal 100 karakter").optional(),
  brand: z.string().max(100, "Maksimal 100 karakter").optional(),
  model: z.string().max(100, "Maksimal 100 karakter").optional(),
  color: z.string().max(50, "Maksimal 50 karakter").optional(),
  categoryId: z.string().min(1, "Kategori wajib dipilih"),
  picId: z.string().min(1, "PIC wajib dipilih"),
  ccEmail: z.string().email("Format email tidak valid").optional().or(z.literal("")),
  condition: z.string().max(50, "Maksimal 50 karakter").optional(),
  usageStatus: z.string().max(50, "Maksimal 50 karakter").optional(),
  ownerUnit: z.string().max(150, "Maksimal 150 karakter").optional(),
  calibrationNumber: z.string().max(100, "Maksimal 100 karakter").optional(),
  calibratedBy: z.string().max(200, "Maksimal 200 karakter").optional(),
  calibrationType: z.string().max(50, "Maksimal 50 karakter").optional(),
  calibrationInterval: z.string().max(50, "Maksimal 50 karakter").optional(),
  measurementRange: z.string().max(150, "Maksimal 150 karakter").optional(),
  lastCalibrationDate: z.string().optional().or(z.literal("")),
  nextCalibrationDate: z.string().min(1, "Tanggal kalibrasi berikutnya wajib diisi"),
  notes: z.string().optional(),
  fileUrl: z.string().nullable().optional(),
  driveFileId: z.string().nullable().optional(),
  fileMimeType: z.string().nullable().optional(),
});
export type EquipmentInput = z.infer<typeof equipmentSchema>;

// --- Centralized Supervisor ("Atasan") directory ---

export const supervisorSchema = z.object({
  name: z.string().min(1, "Nama wajib diisi").max(120, "Maksimal 120 karakter"),
  email: z.string().min(1, "Email wajib diisi").email("Format email tidak valid"),
  position: z.string().max(120, "Maksimal 120 karakter").optional(),
  isActive: z.boolean().optional(),
  /** hanya dipakai pengguna pusat; kosong = atasan pusat (tembusan semua cabang) */
  branchId: z.string().optional().nullable(),
});
export type SupervisorInput = z.infer<typeof supervisorSchema>;

// --- PIC progress update (login or emailed link) ---
export const picProgressUpdateSchema = z.object({
  reportDate: z.string().min(1, "Tanggal wajib diisi").refine((v) => !isNaN(Date.parse(v)), "Format tanggal tidak valid"),
  actualPercent: z.coerce.number({ invalid_type_error: "Progres harus berupa angka" }).min(0, "Minimal 0%").max(100, "Maksimal 100%"),
  summary: z.string().trim().min(1, "Mohon isi pekerjaan yang sudah dilakukan").max(5000),
  nextPlan: z.string().max(5000).optional().nullable(),
  completedMilestoneIds: z.array(z.string()).max(100).default([]),
  issueTitle: z.string().max(200).optional().nullable(),
  issueImpact: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
  fileUrl: z.string().nullable().optional(),
  driveFileId: z.string().nullable().optional(),
  fileMimeType: z.string().nullable().optional(),
});
export type PicProgressUpdateInput = z.infer<typeof picProgressUpdateSchema>;

export const projectCloseoutSchema = z.object({
  bappDate: z.string().optional().nullable().transform((v) => v || null),
  bastDate: z.string().optional().nullable().transform((v) => v || null),
  finalReportDate: z.string().optional().nullable().transform((v) => v || null),
  satisfaction: z
    .union([z.string(), z.number()])
    .optional()
    .nullable()
    .transform((v) => (v === "" || v === null || v === undefined ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 5), "Nilai kepuasan 1–5"),
  lessonsLearned: z.string().max(5000).optional().nullable(),
  notes: z.string().max(5000).optional().nullable(),
  fileUrl: z.string().nullable().optional(),
  driveFileId: z.string().nullable().optional(),
  fileMimeType: z.string().nullable().optional(),
});

export const projectAssignmentSchema = z.object({
  employeeId: z.string().min(1, "Pilih personil"),
  role: z.string().trim().min(1, "Peran wajib diisi").max(100),
  startDate: z.string().optional().nullable().transform((v) => v || null),
  endDate: z.string().optional().nullable().transform((v) => v || null),
  notes: z.string().max(1000).optional().nullable(),
});

export const weeklyReportSettingsSchema = z.object({
  weeklyReportEnabled: z.boolean(),
  weeklyReportRecipients: z.string().max(5000).optional().nullable(),
  weeklyReportDay: z.coerce.number().int().min(1).max(7),
  picUpdateRequestEnabled: z.boolean(),
  picUpdateRequestDay: z.coerce.number().int().min(1).max(7),
});

const count = z.coerce.number().int("Harus bilangan bulat").min(0, "Tidak boleh negatif").max(1_000_000);
export const projectHseReportSchema = z.object({
  periodDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Periode wajib diisi"),
  manHours: z.coerce.number().int("Harus bilangan bulat").min(0, "Tidak boleh negatif").max(100_000_000),
  nearMiss: count,
  firstAid: count,
  medicalTreatment: count,
  lostTimeInjury: count,
  fatality: count,
  propertyDamage: count,
  unsafeObservations: count,
  safetyTalks: count,
  inspections: count,
  notes: z.string().max(5000).optional().nullable(),
});

export const projectPackageSchema = z.object({
  name: z.string().trim().min(1, "Nama paket wajib diisi.").max(200),
  docType: z.enum(["SPK", "PO", "SP", "WO", "OTHER"]).default("SPK"),
  docNumber: z.string().trim().max(120).nullable().optional(),
  issueDate: z.string().nullable().optional(),
  value: z.union([z.number(), z.string()]).nullable().optional().transform((v) => (v === null || v === undefined || v === "" ? null : Number(v))).refine((v) => v === null || (Number.isFinite(v) && v >= 0), "Nilai paket harus angka positif."),
  startDate: z.string().nullable().optional(),
  endDate: z.string().min(1, "Target selesai paket wajib diisi."),
  actualEndDate: z.string().nullable().optional(),
  status: z.enum(["ONGOING", "COMPLETED", "CANCELLED"]).default("ONGOING"),
  sequence: z.union([z.number(), z.string()]).optional().transform((v) => (v === undefined || v === "" ? undefined : Math.max(0, Math.round(Number(v))))),
  notes: z.string().max(2000).nullable().optional(),
  fileUrl: z.string().nullable().optional(),
  driveFileId: z.string().nullable().optional(),
  fileMimeType: z.string().nullable().optional(),
}).refine((v) => !v.startDate || v.startDate <= v.endDate, { message: "Tanggal mulai tidak boleh setelah target selesai.", path: ["startDate"] });
export type ProjectPackageInput = z.infer<typeof projectPackageSchema>;


// --- Kontrak pegawai, pemutusan, asesmen (sumber: HC Hub Kendari) ---
const reqDate = (label: string) => z.string().min(1, `${label} wajib diisi`).refine((v) => !Number.isNaN(Date.parse(v)), `${label} tidak valid`);
const moneyOpt = z.number().min(0, "Nominal tidak boleh negatif").optional().nullable();

export const employeeContractSchema = z
  .object({
    contractType: z.enum(["AWAL", "PERPANJANGAN", "AMANDEMEN"]),
    parentId: z.string().optional().nullable(),
    contractNumber: z.string().max(60).optional().nullable(), // kosong = dibuat otomatis
    issueDate: reqDate("Tanggal pembuatan"),
    startDate: reqDate("Tanggal mulai"),
    endDate: reqDate("Tanggal selesai"),
    projectId: z.string().optional().nullable(),
    position: z.string().max(120).optional().nullable(),
    basicWage: moneyOpt,
    attendanceAllowance: moneyOpt,
    absenceDeduction: moneyOpt,
    otherAllowances: z.array(z.object({ name: z.string().min(1).max(80), amount: z.number().min(0) })).max(10).optional(),
    notes: z.string().max(1000).optional().nullable(),
    fileUrl: z.string().optional().nullable(),
    driveFileId: z.string().optional().nullable(),
    fileMimeType: z.string().optional().nullable(),
  })
  .refine((d) => Date.parse(d.endDate) >= Date.parse(d.startDate), { message: "Tanggal selesai tidak boleh sebelum tanggal mulai", path: ["endDate"] })
  .refine((d) => d.contractType !== "AMANDEMEN" || !!d.parentId, { message: "Amandemen wajib memilih kontrak induk", path: ["parentId"] });
export type EmployeeContractInput = z.infer<typeof employeeContractSchema>;

export const employeeTerminationSchema = z
  .object({
    type: z.enum(["Resign", "PHK", "Pensiun", "Meninggal Dunia", "Kontrak Selesai", "Lainnya"]),
    submittedDate: reqDate("Tanggal pengajuan"),
    effectiveDate: reqDate("Tanggal efektif"),
    reason: z.string().max(1000).optional().nullable(),
    letterComplete: z.boolean().optional(),
    fileUrl: z.string().optional().nullable(),
    driveFileId: z.string().optional().nullable(),
    fileMimeType: z.string().optional().nullable(),
  })
  .refine((d) => Date.parse(d.effectiveDate) >= Date.parse(d.submittedDate), { message: "Tanggal efektif tidak boleh sebelum tanggal pengajuan", path: ["effectiveDate"] });

export const employeeAssessmentSchema = z.object({
  assessmentDate: reqDate("Tanggal asesmen"),
  expiryDate: z.string().optional().nullable(), // kosong = tanggal asesmen + 2 tahun
  result: z.string().max(120).optional().nullable(),
  institution: z.string().max(120).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  fileUrl: z.string().optional().nullable(),
  driveFileId: z.string().optional().nullable(),
  fileMimeType: z.string().optional().nullable(),
});
