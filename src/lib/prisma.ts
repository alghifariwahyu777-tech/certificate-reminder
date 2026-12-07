import { Prisma, PrismaClient } from "@prisma/client";
import { applyBranchScope, currentBranchScope, isScopedModel, type BranchScope } from "@/lib/branch-scope";

/**
 * One Prisma client per server process, with an automatic retry for brief
 * connection drops.
 *
 * The Supabase pooler occasionally drops or refuses a connection for a moment
 * (cold start, pool full, network blip). Without a retry, that one failed
 * read shows the person an error page and they have to reload. Reads are safe
 * to repeat, so a read that fails with a connection-type error is retried up to
 * twice after a short pause. Writes are never retried, so nothing can be saved
 * twice.
 */

const READ_OPS = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy"]);
const TRANSIENT_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);
const TRANSIENT_TEXT = /can't reach database|connection (?:terminated|closed|reset|refused)|timed out fetching a new connection|prepared statement .* (?:already exists|does not exist)|server has closed the connection|ECONNRESET|ETIMEDOUT|socket hang up/i;

export function isTransientDbError(e: unknown): boolean {
  if (e instanceof Prisma.PrismaClientKnownRequestError && TRANSIENT_CODES.has(e.code)) return true;
  if (e instanceof Prisma.PrismaClientInitializationError) return true;
  const msg = e instanceof Error ? e.message : String(e);
  return TRANSIENT_TEXT.test(msg);
}

let soleBranch: { id: string | null; at: number } | null = null;

/** Cabang aktif request ini. Pengguna pusat tanpa pilihan cabang: bila hanya ada satu cabang, data baru masuk ke cabang itu. */
async function branchScopeFor(base: PrismaClient): Promise<BranchScope | null> {
  const scope = await currentBranchScope(async (userId) => (await base.user.findUnique({ where: { id: userId }, select: { branchId: true } }))?.branchId);
  if (scope && scope.isCentral && !scope.branchId) scope.createBranchId = await soleBranchId(base);
  return scope;
}

export async function soleBranchId(base: PrismaClient): Promise<string | null> {
  if (!soleBranch || Date.now() - soleBranch.at > 30_000) {
    const rows = await base.branch.findMany({ where: { isActive: true }, select: { id: true }, take: 2 });
    soleBranch = { id: rows.length === 1 ? rows[0].id : null, at: Date.now() };
  }
  return soleBranch.id;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function createClient() {
  const base = new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
  return base.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          // Pemisahan data per cabang, lihat lib/branch-scope.ts
          if (model && isScopedModel(model)) {
            const scope = await branchScopeFor(base);
            args = applyBranchScope(model, operation, args as Record<string, unknown>, scope) as typeof args;
          }
          if (!READ_OPS.has(operation)) return query(args);
          for (let attempt = 0; ; attempt++) {
            try {
              return await query(args);
            } catch (e) {
              if (attempt >= 2 || !isTransientDbError(e)) throw e;
              await wait(250 * (attempt + 1));
            }
          }
        },
      },
    },
  });
}

type Client = ReturnType<typeof createClient>;
const globalForPrisma = globalThis as unknown as { prisma: Client | undefined };

export const prisma: Client = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
