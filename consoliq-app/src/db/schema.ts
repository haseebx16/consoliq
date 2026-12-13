import { relations } from "drizzle-orm";
import {
  bigserial,
  boolean,
  char,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
};

const money = (name: string) => numeric(name, { precision: 20, scale: 2 });
const rate = (name: string) => numeric(name, { precision: 20, scale: 10 });

/* ---------------------------------- Auth (Better Auth) ---------------------------------- */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  ...timestamps,
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ...timestamps,
});

/* ---------------------------------- Tenancy & roles ---------------------------------- */

export const roleEnum = pgEnum("role", ["admin", "controller", "reviewer", "preparer", "viewer"]);

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  presentationCurrency: char("presentation_currency", { length: 3 }).default("USD").notNull(),
  ...timestamps,
});

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: roleEnum("role").notNull(),
    active: boolean("active").default(true).notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("membership_user_uq").on(t.userId)],
);

/* ---------------------------------- Group structure ---------------------------------- */

export const consolidationMethodEnum = pgEnum("consolidation_method", [
  "full",
  "proportional",
  "equity",
]);

export const entities = pgTable(
  "entities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    country: char("country", { length: 2 }).default("SA").notNull(),
    functionalCurrency: char("functional_currency", { length: 3 }).default("USD").notNull(),
    parentId: uuid("parent_id"),
    ownershipPct: numeric("ownership_pct", { precision: 9, scale: 6 }).default("100").notNull(),
    method: consolidationMethodEnum("method").default("full").notNull(),
    /** Subsidiary's net assets at acquisition, in presentation currency. Drives goodwill and pre-acquisition reserves. */
    acquisitionEquity: numeric("acquisition_equity", { precision: 20, scale: 2 }),
    active: boolean("active").default(true).notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("entity_org_code_uq").on(t.orgId, t.code), index("entity_parent_idx").on(t.parentId)],
);

export const userEntityAccess = pgTable(
  "user_entity_access",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => entities.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.entityId] })],
);

/* ---------------------------------- Periods ---------------------------------- */

export const periodStatusEnum = pgEnum("period_status", ["open", "locked"]);

export const periods = pgTable(
  "periods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    /** 0 = normal month; 1–3 = SAP-style special/adjustment periods after close. */
    specialPeriod: integer("special_period").default(0).notNull(),
    status: periodStatusEnum("status").default("open").notNull(),
    lockedBy: text("locked_by").references(() => user.id),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("period_org_ym_sp_uq").on(t.orgId, t.year, t.month, t.specialPeriod)],
);

/* ---------------------------------- Chart of accounts ---------------------------------- */

export const accountTypeEnum = pgEnum("account_type", [
  "asset",
  "liability",
  "equity",
  "revenue",
  "expense",
]);

export const rateTypeEnum = pgEnum("rate_type", ["closing", "average", "historical"]);

export const cashFlowClassEnum = pgEnum("cash_flow_class", [
  "none",
  "cash",
  "operating",
  "investing",
  "financing",
]);

/** Accounts the consolidation engine posts to or reads from. At most one account per tag per group. */
export const systemTagEnum = pgEnum("system_tag", [
  "investment_in_subsidiaries",
  "share_capital",
  "retained_earnings",
  "translation_reserve",
  "nci_equity",
  "nci_profit",
  "goodwill",
  "ic_difference",
]);

export const groupAccounts = pgTable(
  "group_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    type: accountTypeEnum("type").notNull(),
    category: text("category"),
    rateType: rateTypeEnum("rate_type").notNull(),
    isIntercompany: boolean("is_intercompany").default(false).notNull(),
    systemTag: systemTagEnum("system_tag"),
    cashFlowClass: cashFlowClassEnum("cash_flow_class").default("none").notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("group_account_org_code_uq").on(t.orgId, t.code),
    uniqueIndex("group_account_org_tag_uq").on(t.orgId, t.systemTag),
  ],
);

export const mappingSourceEnum = pgEnum("mapping_source", ["manual", "ai"]);

export const entityAccounts = pgTable(
  "entity_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => entities.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    groupAccountId: uuid("group_account_id").references(() => groupAccounts.id),
    mappingSource: mappingSourceEnum("mapping_source"),
    mappedBy: text("mapped_by").references(() => user.id),
    mappedAt: timestamp("mapped_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("entity_account_code_uq").on(t.entityId, t.code)],
);

/* ---------------------------------- Trial balances ---------------------------------- */

export const submissionStatusEnum = pgEnum("submission_status", [
  "draft",
  "submitted",
  "approved",
  "rejected",
]);

export const trialBalances = pgTable(
  "trial_balances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => entities.id, { onDelete: "cascade" }),
    periodId: uuid("period_id")
      .notNull()
      .references(() => periods.id, { onDelete: "cascade" }),
    status: submissionStatusEnum("status").default("draft").notNull(),
    /** upload | api */
    source: text("source").default("upload").notNull(),
    fileName: text("file_name"),
    uploadedBy: text("uploaded_by").references(() => user.id),
    submittedBy: text("submitted_by").references(() => user.id),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    reviewedBy: text("reviewed_by").references(() => user.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewComment: text("review_comment"),
    ...timestamps,
  },
  (t) => [uniqueIndex("tb_entity_period_uq").on(t.entityId, t.periodId)],
);

export const trialBalanceLines = pgTable(
  "trial_balance_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trialBalanceId: uuid("trial_balance_id")
      .notNull()
      .references(() => trialBalances.id, { onDelete: "cascade" }),
    entityAccountId: uuid("entity_account_id")
      .notNull()
      .references(() => entityAccounts.id),
    debit: money("debit").default("0").notNull(),
    credit: money("credit").default("0").notNull(),
    counterpartyEntityId: uuid("counterparty_entity_id").references(() => entities.id),
    sourceRow: integer("source_row"),
  },
  (t) => [index("tb_line_tb_idx").on(t.trialBalanceId)],
);

/* ---------------------------------- FX ---------------------------------- */

export const fxSourceEnum = pgEnum("fx_source", ["manual", "auto"]);

export const fxRates = pgTable(
  "fx_rates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    periodId: uuid("period_id")
      .notNull()
      .references(() => periods.id, { onDelete: "cascade" }),
    currency: char("currency", { length: 3 }).notNull(),
    closing: rate("closing").notNull(),
    average: rate("average").notNull(),
    historical: rate("historical").notNull(),
    source: fxSourceEnum("source").default("manual").notNull(),
    provider: text("provider"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("fx_period_ccy_uq").on(t.periodId, t.currency)],
);

export const fxRateLogs = pgTable(
  "fx_rate_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    periodId: uuid("period_id")
      .notNull()
      .references(() => periods.id, { onDelete: "cascade" }),
    currency: char("currency", { length: 3 }).notNull(),
    source: fxSourceEnum("source").notNull(),
    provider: text("provider"),
    closing: rate("closing").notNull(),
    average: rate("average").notNull(),
    historical: rate("historical").notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("fx_rate_log_period_idx").on(t.periodId, t.createdAt)],
);

/* ---------------------------------- Journals ---------------------------------- */

export const journals = pgTable(
  "journals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    periodId: uuid("period_id")
      .notNull()
      .references(() => periods.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    description: text("description").notNull(),
    status: submissionStatusEnum("status").default("draft").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    reviewedBy: text("reviewed_by").references(() => user.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewComment: text("review_comment"),
    ...timestamps,
  },
  (t) => [uniqueIndex("journal_org_number_uq").on(t.orgId, t.number)],
);

export const journalLines = pgTable("journal_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  journalId: uuid("journal_id")
    .notNull()
    .references(() => journals.id, { onDelete: "cascade" }),
  entityId: uuid("entity_id").references(() => entities.id),
  groupAccountId: uuid("group_account_id")
    .notNull()
    .references(() => groupAccounts.id),
  debit: money("debit").default("0").notNull(),
  credit: money("credit").default("0").notNull(),
  memo: text("memo"),
});

/* ---------------------------------- Consolidation results ---------------------------------- */

export const consolidationStageEnum = pgEnum("consolidation_stage", [
  "local",
  "translated",
  "translation_difference",
  "intercompany_elimination",
  "investment_elimination",
  "minority_interest",
  "adjustment",
]);

export const consolidationRuns = pgTable("consolidation_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  periodId: uuid("period_id")
    .notNull()
    .references(() => periods.id, { onDelete: "cascade" }),
  runBy: text("run_by")
    .notNull()
    .references(() => user.id),
  warnings: jsonb("warnings").$type<string[]>().default([]).notNull(),
  /** True when unapproved trial balances were included (a preview, not a final run) */
  preview: boolean("preview").default(false).notNull(),
  entityIds: jsonb("entity_ids").$type<string[]>().default([]).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const consolidationLines = pgTable(
  "consolidation_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => consolidationRuns.id, { onDelete: "cascade" }),
    groupAccountId: uuid("group_account_id")
      .notNull()
      .references(() => groupAccounts.id),
    entityId: uuid("entity_id").references(() => entities.id),
    stage: consolidationStageEnum("stage").notNull(),
    localAmount: money("local_amount"),
    rate: rate("rate"),
    amount: money("amount").notNull(),
    sourceType: text("source_type"),
    sourceId: uuid("source_id"),
    note: text("note"),
  },
  (t) => [index("cons_line_run_idx").on(t.runId), index("cons_line_account_idx").on(t.runId, t.groupAccountId)],
);

/* ---------------------------------- AI notes ---------------------------------- */

export const aiNotes = pgTable("ai_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  periodId: uuid("period_id")
    .notNull()
    .references(() => periods.id, { onDelete: "cascade" }),
  groupAccountId: uuid("group_account_id").references(() => groupAccounts.id),
  content: text("content").notNull(),
  status: submissionStatusEnum("status").default("draft").notNull(),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id),
  reviewedBy: text("reviewed_by").references(() => user.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  ...timestamps,
});

/* ---------------------------------- API tokens (Power BI / TB intake) ---------------------------------- */

export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** SHA-256 hex of the secret token (cq_...). */
    tokenHash: text("token_hash").notNull(),
    /** Prefix shown in the UI for identification. */
    tokenPrefix: text("token_prefix").notNull(),
    /** scopes: reports.read, tb.write, fx.write */
    scopes: text("scopes").array().notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("api_token_hash_uq").on(t.tokenHash),
    index("api_token_org_idx").on(t.orgId),
  ],
);

/* ---------------------------------- Audit log (append-only) ---------------------------------- */

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orgId: uuid("org_id").references(() => organizations.id),
    userId: text("user_id"),
    userEmail: text("user_email"),
    userRole: text("user_role"),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    details: jsonb("details").$type<Record<string, unknown>>(),
    prevHash: text("prev_hash"),
    hash: text("hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("audit_org_idx").on(t.orgId, t.createdAt)],
);

/* ---------------------------------- Relations ---------------------------------- */

export const membershipsRelations = relations(memberships, ({ one }) => ({
  user: one(user, { fields: [memberships.userId], references: [user.id] }),
  organization: one(organizations, { fields: [memberships.orgId], references: [organizations.id] }),
}));

export const entitiesRelations = relations(entities, ({ one, many }) => ({
  parent: one(entities, { fields: [entities.parentId], references: [entities.id], relationName: "parent" }),
  children: many(entities, { relationName: "parent" }),
}));

export type Role = (typeof roleEnum.enumValues)[number];
export type Entity = typeof entities.$inferSelect;
