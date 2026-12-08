"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { apiTokens } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { runAction, UserError, type ActionResult } from "@/lib/action";
import { mintApiToken } from "@/lib/api-auth";
import { requireAction } from "@/lib/session";

const createSchema = z.object({
  name: z.string().trim().min(2).max(80),
  reportsRead: z.coerce.boolean().optional(),
  tbWrite: z.coerce.boolean().optional(),
});

export async function createApiToken(
  formData: FormData,
): Promise<ActionResult<{ token: string; prefix: string }>> {
  return runAction(async () => {
    const current = await requireAction("users.manage");
    const input = createSchema.parse({
      name: formData.get("name"),
      reportsRead: formData.get("reportsRead") === "on",
      tbWrite: formData.get("tbWrite") === "on",
    });
    const scopes: string[] = [];
    if (input.reportsRead !== false) scopes.push("reports.read");
    if (input.tbWrite) scopes.push("tb.write");
    if (!scopes.length) throw new UserError("Select at least one scope.");

    const minted = mintApiToken();
    const [created] = await db
      .insert(apiTokens)
      .values({
        orgId: current.orgId,
        name: input.name,
        tokenHash: minted.hash,
        tokenPrefix: minted.prefix,
        scopes,
        createdBy: current.id,
      })
      .returning({ id: apiTokens.id });

    await writeAudit(current, {
      action: "api_token.created",
      targetType: "api_token",
      targetId: created.id,
      details: { name: input.name, scopes },
    });
    revalidatePath("/integrations");
    return { token: minted.raw, prefix: minted.prefix };
  }, "API token created — copy it now; it will not be shown again");
}

export async function revokeApiToken(tokenId: string): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("users.manage");
    const [row] = await db
      .select()
      .from(apiTokens)
      .where(and(eq(apiTokens.id, tokenId), eq(apiTokens.orgId, current.orgId), isNull(apiTokens.revokedAt)));
    if (!row) throw new UserError("Token not found.");
    await db.update(apiTokens).set({ revokedAt: new Date() }).where(eq(apiTokens.id, tokenId));
    await writeAudit(current, {
      action: "api_token.revoked",
      targetType: "api_token",
      targetId: tokenId,
      details: { name: row.name },
    });
    revalidatePath("/integrations");
  }, "API token revoked");
}
