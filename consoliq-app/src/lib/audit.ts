import "server-only";
import { createHash } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { auditLog } from "@/db/schema";
import type { CurrentUser } from "@/lib/session";

type AuditInput = {
  action: string;
  targetType?: string;
  targetId?: string;
  details?: Record<string, unknown>;
};

type Actor = Pick<CurrentUser, "id" | "email" | "role" | "orgId">;

/**
 * Appends a hash-chained audit record. Each row's hash covers the previous row's hash,
 * so editing or removing any historical row breaks the chain.
 */
export async function writeAudit(actor: Actor, input: AuditInput, tx?: Tx) {
  const run = async (t: Tx) => {
    // Serialise writers per organisation so the chain has no forks.
    await t.execute(sql`select pg_advisory_xact_lock(hashtext(${actor.orgId}))`);

    const [last] = await t
      .select({ hash: auditLog.hash })
      .from(auditLog)
      .where(eq(auditLog.orgId, actor.orgId))
      .orderBy(desc(auditLog.id))
      .limit(1);

    const createdAt = new Date();
    const prevHash = last?.hash ?? null;
    const hash = computeAuditHash({
      prevHash,
      orgId: actor.orgId,
      userId: actor.id,
      action: input.action,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      details: input.details ?? null,
      createdAt: createdAt.toISOString(),
    });

    await t.insert(auditLog).values({
      orgId: actor.orgId,
      userId: actor.id,
      userEmail: actor.email,
      userRole: actor.role,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      details: input.details,
      prevHash,
      hash,
      createdAt,
    });
  };

  if (tx) await run(tx);
  else await db.transaction(run);
}

export function computeAuditHash(payload: {
  prevHash: string | null;
  orgId: string | null;
  userId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  details: unknown;
  createdAt: string;
}) {
  return createHash("sha256").update(stableStringify(payload)).digest("hex");
}

/** JSON with sorted keys, because jsonb does not preserve key order. */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

export async function verifyAuditChain(orgId: string) {
  const rows = await db.select().from(auditLog).where(eq(auditLog.orgId, orgId)).orderBy(auditLog.id);
  let prevHash: string | null = null;
  for (const row of rows) {
    const expected = computeAuditHash({
      prevHash,
      orgId: row.orgId,
      userId: row.userId,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      details: row.details ?? null,
      createdAt: row.createdAt.toISOString(),
    });
    if (row.prevHash !== prevHash || row.hash !== expected) {
      return { valid: false as const, checked: rows.length, brokenAtId: row.id };
    }
    prevHash = row.hash;
  }
  return { valid: true as const, checked: rows.length };
}
