import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { memberships, periods, user } from "@/db/schema";
import { jsonError, requireApiPrincipal } from "@/lib/api-auth";
import { persistFxRates } from "@/lib/fx-persist";
import { can } from "@/lib/permissions";
import { getCurrentUser } from "@/lib/session";
import { UserError } from "@/lib/action";

const bodySchema = z.object({
  period: z.string().trim().min(1),
  source: z.enum(["manual", "auto"]).optional(),
  rates: z
    .array(
      z.object({
        currency: z
          .string()
          .trim()
          .length(3)
          .transform((c) => c.toUpperCase()),
        closing: z.union([z.number(), z.string()]),
        average: z.union([z.number(), z.string()]),
        historical: z.union([z.number(), z.string()]),
      }),
    )
    .min(1)
    .max(50),
});

/**
 * POST /api/v1/fx-rates
 * Body: { period: "YYYY-MM" | uuid, source?: "manual" | "auto", rates: [{ currency, closing, average, historical }] }
 * Auth: Bearer token with fx.write, or session with fx.manage.
 */
export async function POST(request: Request) {
  const auth = await requireApiPrincipal(request, "fx.write");
  if (!auth.ok) return jsonError(auth.status, auth.error);

  if (auth.principal.via === "session") {
    const current = await getCurrentUser();
    if (!current || !can(current.role, "fx.manage")) {
      return jsonError(403, "Your role cannot manage FX rates.");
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

  const period = await resolvePeriod(auth.principal.orgId, parsed.data.period);
  if (!period) return jsonError(404, "Period not found.");
  if (period.status === "locked") return jsonError(400, "This period is locked.");

  const actor = await resolveActor(auth.principal.orgId, auth.principal.userId);
  if (!actor) return jsonError(400, "Token has no associated user for audit.");

  try {
    await persistFxRates({
      actor,
      period,
      source: parsed.data.source ?? "manual",
      provider: parsed.data.source === "auto" ? "api" : null,
      rows: parsed.data.rates.map((r) => ({
        currency: r.currency,
        closing: String(r.closing),
        average: String(r.average),
        historical: String(r.historical),
      })),
    });
    return Response.json({ ok: true, periodId: period.id, count: parsed.data.rates.length });
  } catch (err) {
    if (err instanceof UserError) return jsonError(400, err.message);
    console.error(err);
    return jsonError(500, "Failed to save FX rates.");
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
