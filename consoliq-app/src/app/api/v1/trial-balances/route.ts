import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { entities, memberships, periods, user } from "@/db/schema";
import { jsonError, requireApiPrincipal } from "@/lib/api-auth";
import { can } from "@/lib/permissions";
import { getCurrentUser } from "@/lib/session";
import { ingestTrialBalance } from "@/lib/tb-ingest";
import { UserError } from "@/lib/action";

const bodySchema = z.object({
  entityCode: z.string().trim().min(1).max(32),
  period: z.string().trim().min(1), // UUID or YYYY-MM
  lines: z
    .array(
      z.object({
        code: z.string().trim().min(1),
        name: z.string().trim().optional(),
        debit: z.union([z.number(), z.string()]).default(0),
        credit: z.union([z.number(), z.string()]).default(0),
        partnerCode: z.string().trim().optional().nullable(),
      }),
    )
    .min(1)
    .max(20000),
});

/**
 * POST /api/v1/trial-balances
 * Body: { entityCode, period, lines: [{ code, name?, debit, credit, partnerCode? }] }
 * Auth: Bearer token with tb.write, or session with tb.upload.
 */
export async function POST(request: Request) {
  const auth = await requireApiPrincipal(request, "tb.write");
  if (!auth.ok) return jsonError(auth.status, auth.error);

  if (auth.principal.via === "session") {
    const current = await getCurrentUser();
    if (!current || !can(current.role, "tb.upload")) {
      return jsonError(403, "Your role cannot upload trial balances.");
    }
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return jsonError(400, "Invalid JSON body.");
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Invalid body.");

  const [entity] = await db
    .select()
    .from(entities)
    .where(and(eq(entities.orgId, auth.principal.orgId), eq(entities.code, parsed.data.entityCode.toUpperCase())));
  // allow case-insensitive match
  const entityRow =
    entity ??
    (
      await db
        .select()
        .from(entities)
        .where(eq(entities.orgId, auth.principal.orgId))
    ).find((e) => e.code.toUpperCase() === parsed.data.entityCode.toUpperCase());

  if (!entityRow) return jsonError(404, `Entity ${parsed.data.entityCode} not found.`);

  const period = await resolvePeriod(auth.principal.orgId, parsed.data.period);
  if (!period) return jsonError(404, "Period not found.");

  const actor = await resolveActor(auth.principal.orgId, auth.principal.userId);
  if (!actor) return jsonError(400, "Token has no associated user for audit.");

  try {
    const result = await ingestTrialBalance({
      actor,
      entityId: entityRow.id,
      periodId: period.id,
      source: "api",
      fileName: "api-ingest",
      lines: parsed.data.lines.map((l) => ({
        code: l.code,
        name: l.name ?? l.code,
        debit: l.debit,
        credit: l.credit,
        partnerCode: l.partnerCode,
      })),
    });
    return Response.json({ ok: true, ...result, periodId: period.id });
  } catch (err) {
    if (err instanceof UserError) return jsonError(400, err.message);
    console.error(err);
    return jsonError(500, "Failed to ingest trial balance.");
  }
}

async function resolvePeriod(orgId: string, param: string) {
  if (/^[0-9a-f-]{36}$/i.test(param)) {
    const [p] = await db
      .select()
      .from(periods)
      .where(and(eq(periods.id, param), eq(periods.orgId, orgId)));
    return p ?? null;
  }
  const m = param.match(/^(\d{4})-(\d{1,2})$/);
  if (!m) return null;
  const [p] = await db
    .select()
    .from(periods)
    .where(
      and(
        eq(periods.orgId, orgId),
        eq(periods.year, Number(m[1])),
        eq(periods.month, Number(m[2])),
        eq(periods.specialPeriod, 0),
      ),
    );
  return p ?? null;
}

async function resolveActor(orgId: string, userId: string | null) {
  if (!userId) return null;
  const [row] = await db
    .select({
      id: user.id,
      email: user.email,
      role: memberships.role,
    })
    .from(user)
    .innerJoin(memberships, eq(memberships.userId, user.id))
    .where(and(eq(user.id, userId), eq(memberships.orgId, orgId)))
    .limit(1);
  if (!row) return null;
  return { id: row.id, email: row.email, role: row.role, orgId };
}
