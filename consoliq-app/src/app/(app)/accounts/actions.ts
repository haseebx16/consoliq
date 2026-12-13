"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { aiNotes, consolidationLines, entityAccounts, groupAccounts, journalLines, systemTagEnum } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { runAction, UserError, type ActionResult } from "@/lib/action";
import { DEFAULT_RATE_TYPE, IFRS_STARTER_CHART } from "@/lib/coa-template";
import { guessColumn } from "@/lib/columns";
import { requireAction } from "@/lib/session";
import { parseSpreadsheet } from "@/lib/spreadsheet";

const accountTypes = ["asset", "liability", "equity", "revenue", "expense"] as const;

const accountSchema = z.object({
  id: z.uuid().optional(),
  code: z.string().trim().min(1, "Code is required").max(30),
  name: z.string().trim().min(2, "Name is required"),
  type: z.enum(accountTypes),
  category: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || null),
  rateType: z.enum(["closing", "average", "historical"]),
  isIntercompany: z
    .string()
    .optional()
    .transform((v) => v === "on" || v === "true"),
  systemTag: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(z.enum(systemTagEnum.enumValues).nullable()),
});

export async function saveGroupAccount(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("accounts.manage");
    const input = accountSchema.parse(Object.fromEntries(formData));

    if (input.systemTag) {
      const [clash] = await db
        .select({ id: groupAccounts.id, code: groupAccounts.code })
        .from(groupAccounts)
        .where(and(eq(groupAccounts.orgId, current.orgId), eq(groupAccounts.systemTag, input.systemTag)));
      if (clash && clash.id !== input.id) {
        throw new UserError(`Account ${clash.code} already has this system role.`);
      }
    }

    const values = {
      code: input.code,
      name: input.name,
      type: input.type,
      category: input.category,
      rateType: input.rateType,
      isIntercompany: input.isIntercompany,
      systemTag: input.systemTag,
    };

    await db.transaction(async (tx) => {
      if (input.id) {
        const updated = await tx
          .update(groupAccounts)
          .set(values)
          .where(and(eq(groupAccounts.id, input.id), eq(groupAccounts.orgId, current.orgId)))
          .returning({ id: groupAccounts.id });
        if (!updated.length) throw new UserError("Account not found.");
        await writeAudit(current, { action: "account.updated", targetType: "group_account", targetId: input.id, details: values }, tx);
      } else {
        const [created] = await tx
          .insert(groupAccounts)
          .values({ ...values, orgId: current.orgId })
          .returning({ id: groupAccounts.id });
        await writeAudit(current, { action: "account.created", targetType: "group_account", targetId: created.id, details: values }, tx);
      }
    });
    revalidatePath("/accounts");
  }, "Account saved");
}

export async function deleteGroupAccount(accountId: string): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("accounts.manage");
    const [account] = await db
      .select({ id: groupAccounts.id, code: groupAccounts.code, name: groupAccounts.name })
      .from(groupAccounts)
      .where(and(eq(groupAccounts.id, accountId), eq(groupAccounts.orgId, current.orgId)));
    if (!account) throw new UserError("Account not found.");

    const [journals] = await db
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(journalLines)
      .where(eq(journalLines.groupAccountId, accountId));
    if (journals.n > 0) {
      throw new UserError(`Cannot delete ${account.code} — it is used on ${journals.n} journal line${journals.n === 1 ? "" : "s"}.`);
    }

    const [cons] = await db
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(consolidationLines)
      .where(eq(consolidationLines.groupAccountId, accountId));
    if (cons.n > 0) {
      throw new UserError(`Cannot delete ${account.code} — it is on a consolidation run. Re-run after removing it from journals, or keep the account.`);
    }

    await db.transaction(async (tx) => {
      await tx
        .update(entityAccounts)
        .set({ groupAccountId: null, mappingSource: null, mappedBy: null, mappedAt: null })
        .where(eq(entityAccounts.groupAccountId, accountId));
      await tx.update(aiNotes).set({ groupAccountId: null }).where(eq(aiNotes.groupAccountId, accountId));
      await tx.delete(groupAccounts).where(and(eq(groupAccounts.id, accountId), eq(groupAccounts.orgId, current.orgId)));
      await writeAudit(
        current,
        { action: "account.deleted", targetType: "group_account", targetId: accountId, details: { code: account.code, name: account.name } },
        tx,
      );
    });
    revalidatePath("/accounts");
    revalidatePath("/trial-balances");
  }, "Account deleted");
}

export async function loadStarterChart(): Promise<ActionResult<number>> {
  return runAction(async () => {
    const current = await requireAction("accounts.manage");
    const existing = await db
      .select({ code: groupAccounts.code, systemTag: groupAccounts.systemTag })
      .from(groupAccounts)
      .where(eq(groupAccounts.orgId, current.orgId));
    const codes = new Set(existing.map((e) => e.code));
    const tags = new Set(existing.map((e) => e.systemTag).filter(Boolean));

    const toInsert = IFRS_STARTER_CHART.filter((a) => !codes.has(a.code)).map((a) => ({
      orgId: current.orgId,
      code: a.code,
      name: a.name,
      type: a.type,
      category: a.category,
      rateType: DEFAULT_RATE_TYPE[a.type],
      isIntercompany: a.isIntercompany ?? false,
      systemTag: a.systemTag && !tags.has(a.systemTag) ? a.systemTag : null,
      cashFlowClass: a.cashFlowClass ?? "none",
    }));
    if (toInsert.length === 0) throw new UserError("All starter accounts already exist.");

    await db.transaction(async (tx) => {
      await tx.insert(groupAccounts).values(toInsert);
      await writeAudit(current, { action: "account.template_loaded", details: { count: toInsert.length } }, tx);
    });
    revalidatePath("/accounts");
    return toInsert.length;
  }, "Starter chart loaded");
}

const TYPE_ALIASES: Record<string, (typeof accountTypes)[number]> = {
  asset: "asset",
  assets: "asset",
  liability: "liability",
  liabilities: "liability",
  equity: "equity",
  revenue: "revenue",
  income: "revenue",
  expense: "expense",
  expenses: "expense",
  cost: "expense",
};

export async function importChart(formData: FormData): Promise<ActionResult<number>> {
  return runAction(async () => {
    const current = await requireAction("accounts.manage");
    const sheet = await parseSpreadsheet(formData.get("file") as File);

    const col = {
      code: guessColumn(sheet.headers, ["code", "account code", "gl code"]),
      name: guessColumn(sheet.headers, ["name", "account name", "description"]),
      type: guessColumn(sheet.headers, ["type", "account type", "class"]),
      category: guessColumn(sheet.headers, ["category", "group", "caption", "statement line"]),
      ic: guessColumn(sheet.headers, ["intercompany", "ic", "is intercompany"]),
    };
    if (col.code === null || col.name === null || col.type === null) {
      throw new UserError("The file needs Code, Name and Type columns.");
    }

    const errors: string[] = [];
    const seen = new Set<string>();
    const accounts = sheet.rows.flatMap((r, i) => {
      const code = r[col.code!];
      const name = r[col.name!];
      const type = TYPE_ALIASES[r[col.type!].toLowerCase().trim()];
      if (!code && !name) return [];
      if (!code || !name || !type) {
        errors.push(`Row ${i + 2}: needs a code, a name and a type (asset, liability, equity, revenue, expense)`);
        return [];
      }
      if (seen.has(code)) {
        errors.push(`Row ${i + 2}: duplicate code ${code}`);
        return [];
      }
      seen.add(code);
      const icRaw = col.ic !== null ? r[col.ic].toLowerCase() : "";
      return [
        {
          orgId: current.orgId,
          code,
          name,
          type,
          category: col.category !== null ? r[col.category] || null : null,
          rateType: DEFAULT_RATE_TYPE[type],
          isIntercompany: ["y", "yes", "true", "1", "x"].includes(icRaw),
        },
      ];
    });
    if (errors.length) throw new UserError(errors.slice(0, 5).join(". "));
    if (!accounts.length) throw new UserError("No accounts found in the file.");

    await db.transaction(async (tx) => {
      for (const a of accounts) {
        await tx
          .insert(groupAccounts)
          .values(a)
          .onConflictDoUpdate({
            target: [groupAccounts.orgId, groupAccounts.code],
            set: { name: a.name, type: a.type, category: a.category, isIntercompany: a.isIntercompany, rateType: a.rateType },
          });
      }
      await writeAudit(current, { action: "account.imported", details: { count: accounts.length } }, tx);
    });
    revalidatePath("/accounts");
    return accounts.length;
  }, "Chart of accounts imported");
}
