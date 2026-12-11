import { jwtVerify } from "jose";

/**
 * Pemisahan data per cabang (satu instalasi pusat, data dipisah per cabang).
 *
 * Setiap query Prisma yang berjalan di dalam request pengguna otomatis dibatasi
 * ke cabang pengguna tersebut:
 * - pengguna cabang (User.branchId terisi) hanya melihat dan mengubah data cabangnya;
 * - pengguna pusat (User.branchId kosong) melihat semua cabang, atau satu cabang
 *   bila memilih cabang di pemilih cabang (cookie BRANCH_VIEW_COOKIE).
 * Data baru otomatis diberi branchId cabang aktif.
 *
 * Proses tanpa request (cron, skrip) tidak dibatasi.
 */

export const BRANCH_VIEW_COOKIE = "branch_view";
const SESSION_COOKIE = "cert_reminder_session";

/** Model yang punya kolom branchId sendiri. */
const DIRECT = new Set(["Employee", "Project", "Equipment", "Certificate", "CostDocument", "TrainingRequest", "Supervisor", "Client", "TrainingBudget"]);

/** Model turunan: dibatasi lewat relasi wajib ke induknya. */
const VIA: Record<string, string> = {
  EmployeeContract: "employee",
  EmployeeTermination: "employee",
  EmployeeAssessment: "employee",
  PersonnelCertification: "employee",
  EmployeeCompensation: "employee",
  EmployeeCoaching: "employee",
  EmployeeMcu: "employee",
  TrainingParticipant: "request",
  CostDocumentLine: "document",
  CalibrationRequest: "equipment",
  Application: "client",
  ClientUser: "client",
  Renewal: "certificate",
  Surveillance: "certificate",
  ProjectPackage: "project",
  ProjectEquipment: "project",
  ProjectAddendum: "project",
  ProjectMilestone: "project",
  ProjectProgressPlan: "project",
  ProjectProgressReport: "project",
  ProjectTerm: "project",
  ProjectBudgetItem: "project",
  ProjectRabRevision: "project",
  ProjectExpense: "project",
  ProjectIssue: "project",
  ProjectAlertLog: "project",
  ProjectSnapshot: "project",
  ProjectCloseout: "project",
  ProjectAssignment: "project",
  ProjectHseReport: "project",
};

/** Notifikasi dan log email menunjuk salah satu dari beberapa induk opsional. */
type Cond = (branchId: string) => Record<string, unknown>;
const PARENTS: Cond[] = [
  (b) => ({ certificate: { branchId: b } }),
  (b) => ({ project: { branchId: b } }),
  (b) => ({ equipment: { branchId: b } }),
  (b) => ({ personnelCertification: { employee: { branchId: b } } }),
];
const ANY_OF: Record<string, Cond[]> = {
  Notification: [...PARENTS, (b) => ({ application: { client: { branchId: b } } })],
  EmailLog: PARENTS,
};

export type BranchScope = { branchId: string | null; isCentral: boolean; viewing: string | null; createBranchId?: string | null };

type Store = { branchId: string | null };
type ALS = { run<T>(store: Store, fn: () => T): T; getStore(): Store | undefined };
// Next.js menyediakan AsyncLocalStorage secara global di server; berkas ini juga ikut terbaca di bundel klien, jadi tidak mengimpor node:async_hooks.
const ALSCtor = (globalThis as unknown as { AsyncLocalStorage?: new () => ALS }).AsyncLocalStorage;
const override: ALS = ALSCtor ? new ALSCtor() : { run: (_s, fn) => fn(), getStore: () => undefined };

/** Jalankan fn tanpa pembatasan cabang (mis. cek keunikan global, proses pusat). */
export function withoutBranchScope<T>(fn: () => Promise<T>): Promise<T> {
  return override.run({ branchId: null }, fn);
}

/** Jalankan fn seolah-olah di dalam satu cabang (mis. laporan mingguan per cabang dari cron). */
export function withBranchScope<T>(branchId: string, fn: () => Promise<T>): Promise<T> {
  return override.run({ branchId }, fn);
}

type UserLookup = (userId: string) => Promise<string | null | undefined>;
const userCache = new Map<string, { branchId: string | null; at: number }>();
const CACHE_MS = 30_000;

export function clearBranchCache(userId?: string) {
  if (userId) userCache.delete(userId);
  else userCache.clear();
}

/** Cabang aktif untuk request saat ini, atau null bila tidak ada request/pengguna. */
export async function currentBranchScope(lookup: UserLookup): Promise<BranchScope | null> {
  const forced = override.getStore();
  if (forced) return forced.branchId ? { branchId: forced.branchId, isCentral: false, viewing: null } : null;
  let store: { get(name: string): { value: string } | undefined };
  try {
    const { cookies, headers } = await import("next/headers");
    // rute portal klien ditandai middleware dengan nilai rahasia, sehingga tidak bisa dipalsukan dari luar
    const portal = (await headers()).get("x-portal-request");
    if (portal && process.env.SESSION_SECRET && portal === process.env.SESSION_SECRET) return null;
    store = await cookies();
  } catch {
    return null; // di luar request (cron, skrip)
  }
  const token = store.get(SESSION_COOKIE)?.value;
  const secret = process.env.SESSION_SECRET;
  if (!token || !secret) return null;
  let userId: string;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret));
    userId = String(payload.userId || "");
  } catch {
    return null;
  }
  if (!userId) return null;

  let cached = userCache.get(userId);
  if (!cached || Date.now() - cached.at > CACHE_MS) {
    const found = await withoutBranchScope(() => lookup(userId));
    cached = { branchId: found ?? null, at: Date.now() };
    userCache.set(userId, cached);
  }
  if (cached.branchId) return { branchId: cached.branchId, isCentral: false, viewing: null };
  const view = store.get(BRANCH_VIEW_COOKIE)?.value || null;
  return { branchId: view, isCentral: true, viewing: view };
}

function filterFor(model: string, branchId: string): Record<string, unknown> | null {
  if (DIRECT.has(model)) return { branchId };
  const rel = VIA[model];
  if (rel) return { [rel]: { branchId } };
  const any = ANY_OF[model];
  if (any) return { OR: any.map((f) => f(branchId)) };
  return null;
}

function addWhere(args: Record<string, unknown>, cond: Record<string, unknown>) {
  const where = (args.where as Record<string, unknown>) || {};
  const and = where.AND ? (Array.isArray(where.AND) ? where.AND : [where.AND]) : [];
  args.where = { ...where, AND: [...and, cond] };
}

function stampCreate(data: unknown, branchId: string) {
  if (Array.isArray(data)) data.forEach((d) => stampCreate(d, branchId));
  else if (data && typeof data === "object") {
    const d = data as Record<string, unknown>;
    if (d.branchId === undefined && d.branch === undefined) d.branchId = branchId;
  }
}

const WHERE_OPS = new Set([
  "findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany",
  "count", "aggregate", "groupBy", "update", "updateMany", "delete", "deleteMany", "upsert",
]);

/** Ubah args query sesuai cabang aktif. Dipanggil dari extension Prisma. */
export function applyBranchScope(model: string, operation: string, args: Record<string, unknown> | undefined, scope: BranchScope | null) {
  if (!scope) return args;
  const branchId = scope.branchId;
  const createId = branchId || scope.createBranchId || null;
  if (!branchId && !createId) return args;
  const a: Record<string, unknown> = { ...(args || {}) };
  if (branchId && WHERE_OPS.has(operation)) {
    const cond = filterFor(model, branchId);
    if (cond) addWhere(a, cond);
  }
  if (DIRECT.has(model)) {
    if (createId && (operation === "create" || operation === "createMany")) stampCreate(a.data, createId);
    if (createId && operation === "upsert") stampCreate(a.create, createId);
  }
  return a;
}

export function isScopedModel(model: string) {
  return DIRECT.has(model) || model in VIA || model in ANY_OF;
}
