import "server-only";
import { createHash, randomBytes } from "crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { apiTokens, organizations } from "@/db/schema";
import { getCurrentUser, type CurrentUser } from "@/lib/session";

export type ApiScope = "reports.read" | "tb.write" | "fx.write";

export type ApiPrincipal = {
  orgId: string;
  orgName: string;
  presentationCurrency: string;
  tokenId: string | null;
  userId: string | null;
  via: "token" | "session";
  scopes: ApiScope[];
};

export function hashApiToken(raw: string) {
  return createHash("sha256").update(raw).digest("hex");
}

export function mintApiToken() {
  const raw = `cq_${randomBytes(24).toString("base64url")}`;
  return { raw, hash: hashApiToken(raw), prefix: raw.slice(0, 10) };
}

function parseBearer(request: Request) {
  const h = request.headers.get("authorization");
  if (!h?.toLowerCase().startsWith("bearer ")) return null;
  return h.slice(7).trim() || null;
}

/** Accepts Bearer API token or signed-in session (for browser testing). */
export async function requireApiPrincipal(
  request: Request,
  scope: ApiScope,
): Promise<{ ok: true; principal: ApiPrincipal } | { ok: false; status: number; error: string }> {
  const bearer = parseBearer(request);
  if (bearer) {
    const hash = hashApiToken(bearer);
    const [row] = await db
      .select({
        id: apiTokens.id,
        orgId: apiTokens.orgId,
        scopes: apiTokens.scopes,
        orgName: organizations.name,
        presentationCurrency: organizations.presentationCurrency,
        createdBy: apiTokens.createdBy,
      })
      .from(apiTokens)
      .innerJoin(organizations, eq(organizations.id, apiTokens.orgId))
      .where(and(eq(apiTokens.tokenHash, hash), isNull(apiTokens.revokedAt)))
      .limit(1);
    if (!row) return { ok: false, status: 401, error: "Invalid or revoked API token." };
    const scopes = (row.scopes ?? []) as ApiScope[];
    if (!scopes.includes(scope)) {
      return { ok: false, status: 403, error: `Token lacks scope ${scope}.` };
    }
    await db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.id, row.id));
    return {
      ok: true,
      principal: {
        orgId: row.orgId,
        orgName: row.orgName,
        presentationCurrency: row.presentationCurrency,
        tokenId: row.id,
        userId: row.createdBy,
        via: "token",
        scopes,
      },
    };
  }

  const user = await getCurrentUser();
  if (!user) return { ok: false, status: 401, error: "Unauthorized. Use Bearer token or sign in." };
  if (scope === "reports.read") {
    return {
      ok: true,
      principal: sessionPrincipal(user, ["reports.read", "tb.write", "fx.write"]),
    };
  }
  // write scopes via session still need a role check at the call site
  return {
    ok: true,
    principal: sessionPrincipal(user, ["reports.read", "tb.write", "fx.write"]),
  };
}

function sessionPrincipal(user: CurrentUser, scopes: ApiScope[]): ApiPrincipal {
  return {
    orgId: user.orgId,
    orgName: user.orgName,
    presentationCurrency: user.presentationCurrency,
    tokenId: null,
    userId: user.id,
    via: "session",
    scopes,
  };
}

export function jsonError(status: number, error: string) {
  return Response.json({ error }, { status });
}
