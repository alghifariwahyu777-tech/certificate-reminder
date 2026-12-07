import { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession, projectDenied } from "@/lib/auth";
import type { Area } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import type { SessionPayload } from "@/lib/auth";

/**
 * Shared plumbing for the Project Monitoring sub-resources (milestones,
 * progress reports, terms, budget items, expenses, issues). Each one is a
 * child row of Project with the same rules:
 *   - writes follow the area rights in lib/permissions.ts (a PM only on own projects)
 *   - the parent project must exist and not be soft-deleted
 *   - an item can only be changed through its own project's URL
 *   - every change is written to the audit log
 * Route files stay a few lines long and only describe their own fields.
 */

type Ctx = { params: Promise<{ id: string; itemId?: string }> };
type Project = { id: string; projectName: string; projectNumber: string };

export type SubresourceDef<S extends z.ZodTypeAny> = {
  /** Human label for messages/audit, e.g. "milestone", "termin". */
  label: string;
  /** Which area of rights this sub-resource belongs to. */
  area: Area;
  schema: S;
  /** Map validated input to Prisma column values (without projectId). */
  toData: (input: z.infer<S>, ctx: { session: SessionPayload; isCreate: boolean }) => Record<string, unknown>;
  /** Short description of the item for the audit log. */
  describe: (input: z.infer<S>) => string;
  create: (data: Record<string, unknown>) => Promise<{ id: string }>;
  update: (id: string, data: Record<string, unknown>) => Promise<{ id: string }>;
  remove: (id: string) => Promise<unknown>;
  findOwner: (id: string) => Promise<{ projectId: string } | null>;
  /** item can be linked to a paket pekerjaan (input field packageId) */
  packaged?: boolean;
  /** alasan item tidak boleh diubah/dihapus di sini (mis. berasal dari dokumen lain) */
  lockedReason?: (id: string) => Promise<string | null>;
};

/**
 * The packageId of a packaged item, checked to belong to this project. A
 * missing field leaves the link as it is on update; empty unlinks it.
 */
async function packageField(projectId: string, input: unknown, isCreate: boolean): Promise<{ error: NextResponse } | { data: Record<string, unknown> }> {
  const has = typeof input === "object" && input !== null && "packageId" in input;
  const raw = has ? (input as { packageId?: string | null }).packageId : undefined;
  if (!has || raw === undefined) return { data: isCreate ? { packageId: null } : {} };
  if (!raw) return { data: { packageId: null } };
  const pkg = await prisma.projectPackage.findFirst({ where: { id: raw, projectId }, select: { id: true } });
  if (!pkg) return { error: NextResponse.json({ message: "Paket pekerjaan tidak ditemukan di project ini." }, { status: 400 }) };
  return { data: { packageId: pkg.id } };
}

const isUniqueViolation = (err: unknown) => typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002";

export const toDate = (v: string | null | undefined): Date | null => (v ? new Date(v) : null);
export const emptyToNull = (v: string | null | undefined): string | null => (v && v.trim() ? v.trim() : null);

async function guard(context: Ctx, area: Area = "project") {
  const params = await context.params;
  const session = await getSession();
  if (!session) return { error: NextResponse.json({ message: "Unauthorized" }, { status: 401 }) } as const;
  const project = await prisma.project.findFirst({
    where: { id: params.id, deletedAt: null },
    select: { id: true, projectName: true, projectNumber: true, picEmail: true },
  });
  if (!project) return { error: NextResponse.json({ message: "Project tidak ditemukan." }, { status: 404 }) } as const;
  const denied = projectDenied(session, project, area);
  if (denied) return { error: denied } as const;
  return { session, project, itemId: params.itemId } as const;
}

async function parse<S extends z.ZodTypeAny>(request: NextRequest, schema: S) {
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return {
      error: NextResponse.json({ message: parsed.error.errors[0]?.message || "Data tidak valid." }, { status: 400 }),
    } as const;
  }
  return { data: parsed.data as z.infer<S> } as const;
}

function audit(session: SessionPayload, project: Project, action: "CREATE" | "UPDATE" | "DELETE", entityId: string, text: string) {
  return logAudit({
    userId: session.userId,
    userName: session.name,
    action,
    entityType: "ProjectMonitoring",
    entityId,
    description: `${text}, project "${project.projectName}" (${project.projectNumber}).`,
  });
}

export function collectionHandlers<S extends z.ZodTypeAny>(def: SubresourceDef<S>) {
  return {
    async POST(request: NextRequest, context: Ctx) {
      const g = await guard(context, def.area);
      if ("error" in g) return g.error;
      const p = await parse(request, def.schema);
      if ("error" in p) return p.error;
      const pk = def.packaged ? await packageField(g.project.id, p.data, true) : { data: {} };
      if ("error" in pk) return pk.error;
      let item: { id: string };
      try {
        item = await def.create({ projectId: g.project.id, ...def.toData(p.data, { session: g.session, isCreate: true }), ...pk.data });
      } catch (err) {
        if (isUniqueViolation(err)) return NextResponse.json({ message: `Data ${def.label} yang sama sudah ada.` }, { status: 409 });
        throw err;
      }
      await audit(g.session, g.project, "CREATE", item.id, `Menambahkan ${def.label} "${def.describe(p.data)}"`);
      return NextResponse.json({ item }, { status: 201 });
    },
  };
}

export function itemHandlers<S extends z.ZodTypeAny>(def: SubresourceDef<S>) {
  async function owned(g: { project: Project; itemId?: string }) {
    if (!g.itemId) return false;
    const owner = await def.findOwner(g.itemId);
    return owner?.projectId === g.project.id;
  }
  const notFound = () => NextResponse.json({ message: `Data ${def.label} tidak ditemukan.` }, { status: 404 });

  return {
    async PATCH(request: NextRequest, context: Ctx) {
      const g = await guard(context, def.area);
      if ("error" in g) return g.error;
      if (!(await owned(g))) return notFound();
      const locked = def.lockedReason ? await def.lockedReason(g.itemId as string) : null;
      if (locked) return NextResponse.json({ message: locked }, { status: 409 });
      const p = await parse(request, def.schema);
      if ("error" in p) return p.error;
      const pk = def.packaged ? await packageField(g.project.id, p.data, false) : { data: {} };
      if ("error" in pk) return pk.error;
      let item: { id: string };
      try {
        item = await def.update(g.itemId as string, { ...def.toData(p.data, { session: g.session, isCreate: false }), ...pk.data });
      } catch (err) {
        if (isUniqueViolation(err)) return NextResponse.json({ message: `Data ${def.label} yang sama sudah ada.` }, { status: 409 });
        throw err;
      }
      await audit(g.session, g.project, "UPDATE", item.id, `Mengubah ${def.label} "${def.describe(p.data)}"`);
      return NextResponse.json({ item });
    },
    async DELETE(_request: NextRequest, context: Ctx) {
      const g = await guard(context, def.area);
      if ("error" in g) return g.error;
      if (!(await owned(g))) return notFound();
      const locked = def.lockedReason ? await def.lockedReason(g.itemId as string) : null;
      if (locked) return NextResponse.json({ message: locked }, { status: 409 });
      await def.remove(g.itemId as string);
      await audit(g.session, g.project, "DELETE", g.itemId as string, `Menghapus ${def.label}`);
      return NextResponse.json({ ok: true });
    },
  };
}

export { guard as guardProjectWrite, audit as auditProjectMonitoring };

/** For project routes that are not a plain child collection (e.g. saving many activities at once). */
export const projectGuard = guard;
export const auditProject = audit;
