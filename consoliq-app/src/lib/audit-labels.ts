const LABELS: Record<string, string> = {
  "organization.created": "Created the group workspace",
  "organization.updated": "Updated group settings",
  "entity.created": "Added an entity",
  "entity.updated": "Updated an entity",
  "entity.activated": "Activated an entity",
  "entity.deactivated": "Deactivated an entity",
  "user.created": "Added a user",
  "user.access_changed": "Changed a user's access",
  "user.activated": "Activated a user",
  "user.deactivated": "Deactivated a user",
  "period.created": "Opened a period",
  "period.locked": "Locked a period",
  "period.unlocked": "Unlocked a period",
  "account.created": "Added a group account",
  "account.updated": "Updated a group account",
  "account.deleted": "Deleted a group account",
  "account.template_loaded": "Loaded the IFRS starter chart",
  "account.imported": "Imported the chart of accounts",
  "fx.saved": "Saved FX rates by hand",
  "fx.auto_filled": "Auto-filled FX rates from the market feed",
  "tb.uploaded": "Uploaded a trial balance",
  "tb.submitted": "Submitted a trial balance",
  "tb.approved": "Approved a trial balance",
  "tb.rejected": "Rejected a trial balance",
  "tb.reopened": "Reopened a trial balance",
  "tb.partner_changed": "Changed an intercompany partner",
  "tb.line_edited": "Edited a trial balance line",
  "tb.line_added": "Added a trial balance line",
  "tb.line_deleted": "Deleted a trial balance line",
  "mapping.changed": "Mapped an account",
  "mapping.auto_by_code": "Auto-mapped accounts by code",
  "mapping.auto_on_ingest": "Auto-mapped accounts after trial balance import",
  "mapping.ai_suggested": "Requested AI mapping suggestions",
  "mapping.ai_applied": "Applied AI mapping suggestions",
  "consolidation.run": "Ran consolidation",
  "consolidation.preview": "Ran a consolidation preview",
  "journal.created": "Created a group journal",
  "journal.updated": "Updated a group journal",
  "journal.submitted": "Submitted a group journal",
  "journal.approved": "Approved a group journal",
  "journal.rejected": "Rejected a group journal",
  "journal.deleted": "Deleted a group journal",
  "ai_note.generated": "Drafted AI variance notes",
  "ai_note.edited": "Edited an AI variance note",
  "ai_note.submitted": "Submitted an AI variance note",
  "ai_note.approved": "Approved an AI variance note",
  "ai_note.rejected": "Rejected an AI variance note",
  "ai_note.deleted": "Deleted an AI variance note",
  "api_token.created": "Created an API token",
  "api_token.revoked": "Revoked an API token",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function subjectOf(details: Record<string, unknown> | null) {
  if (!details) return undefined;
  const after = details.after as { code?: string } | undefined;
  const raw =
    (details.code as string | undefined) ??
    (details.name as string | undefined) ??
    (details.email as string | undefined) ??
    (details.period as string | undefined) ??
    after?.code;
  if (!raw || UUID.test(raw)) return undefined;
  return raw;
}

export function describeAudit(action: string, details: Record<string, unknown> | null) {
  const base = LABELS[action] ?? action.replaceAll(".", " ");
  const subject = subjectOf(details);
  return subject ? `${base} · ${subject}` : base;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

/** Extra context for the table — no raw JSON, no IDs. */
export function formatAuditDetails(action: string, details: Record<string, unknown> | null) {
  if (!details) return "";

  if (action.startsWith("fx.") && Array.isArray(details.rates)) {
    return (details.rates as { currency?: string; closing?: string; average?: string; historical?: string }[])
      .filter((r) => r.currency)
      .map(
        (r) =>
          `${r.currency}  close ${Number(r.closing)}  avg ${Number(r.average)}  hist ${Number(r.historical)}`,
      )
      .join(" · ");
  }

  const bits: string[] = [];
  if (typeof details.count === "number") bits.push(`${details.count} item${details.count === 1 ? "" : "s"}`);
  if (typeof details.lines === "number") bits.push(`${details.lines} lines`);
  if (details.preview === true) bits.push("preview");
  if (typeof details.fileName === "string" && details.fileName) bits.push(details.fileName);
  if (typeof details.engine === "string" && details.engine) bits.push(details.engine);

  const from = details.from;
  const to = details.to;
  if (typeof from === "string" && typeof to === "string" && !UUID.test(from) && !UUID.test(to)) {
    bits.push(`${from} → ${to}`);
  }

  for (const [key, value] of Object.entries(details)) {
    if (
      [
        "code",
        "name",
        "email",
        "period",
        "rates",
        "count",
        "lines",
        "preview",
        "fileName",
        "engine",
        "from",
        "to",
        "source",
        "provider",
        "id",
        "orgId",
        "targetId",
        "periodId",
        "entityId",
        "userId",
        "groupAccountId",
        "accountId",
        "after",
        "before",
        "details",
      ].includes(key)
    ) {
      continue;
    }
    if (typeof value === "string" && value && !UUID.test(value)) bits.push(value);
    if (typeof value === "number" && Number.isFinite(value)) bits.push(`${key} ${value}`);
    if (typeof value === "boolean") bits.push(value ? key : `not ${key}`);
    if (isPlainObject(value) && typeof value.code === "string") bits.push(String(value.code));
  }

  return bits.join(" · ");
}

export const AUDIT_AREAS = [
  { id: "organization", label: "Group settings" },
  { id: "entity", label: "Entities" },
  { id: "user", label: "Users" },
  { id: "period", label: "Periods" },
  { id: "account", label: "Group accounts" },
  { id: "mapping", label: "Account mapping" },
  { id: "tb", label: "Trial balances" },
  { id: "fx", label: "Currency translation" },
  { id: "intercompany", label: "Intercompany" },
  { id: "journal", label: "Adjustments" },
  { id: "consolidation", label: "Consolidation" },
  { id: "ai_note", label: "AI notes" },
  { id: "api_token", label: "API tokens" },
] as const;
