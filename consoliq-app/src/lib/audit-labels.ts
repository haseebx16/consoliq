const LABELS: Record<string, string> = {
  "organization.created": "created the group workspace",
  "organization.updated": "updated group settings",
  "entity.created": "added an entity",
  "entity.updated": "updated an entity",
  "entity.activated": "activated an entity",
  "entity.deactivated": "deactivated an entity",
  "user.created": "added a user",
  "user.access_changed": "changed a user's access",
  "user.activated": "activated a user",
  "user.deactivated": "deactivated a user",
  "period.created": "opened a period",
  "period.locked": "locked a period",
  "period.unlocked": "unlocked a period",
  "account.created": "added a group account",
  "account.updated": "updated a group account",
  "account.template_loaded": "loaded the IFRS starter chart",
  "account.imported": "imported the chart of accounts",
  "fx.saved": "saved FX rates",
  "tb.uploaded": "uploaded a trial balance",
  "tb.submitted": "submitted a trial balance",
  "tb.approved": "approved a trial balance",
  "tb.rejected": "rejected a trial balance",
  "tb.reopened": "reopened a trial balance",
  "tb.partner_changed": "changed an intercompany partner",
  "tb.line_edited": "edited a trial balance line",
  "tb.line_added": "added a trial balance line",
  "tb.line_deleted": "deleted a trial balance line",
  "mapping.changed": "mapped an account",
  "mapping.auto_by_code": "auto-mapped accounts by code",
  "mapping.ai_suggested": "requested AI mapping suggestions",
  "mapping.ai_applied": "applied AI mapping suggestions",
  "consolidation.run": "ran consolidation",
  "consolidation.preview": "ran a consolidation preview",
  "journal.created": "created a group journal",
  "journal.updated": "updated a group journal",
  "journal.submitted": "submitted a group journal",
  "journal.approved": "approved a group journal",
  "journal.rejected": "rejected a group journal",
  "journal.deleted": "deleted a group journal",
  "ai_note.generated": "drafted AI variance notes",
  "ai_note.edited": "edited an AI variance note",
  "ai_note.submitted": "submitted an AI variance note",
  "ai_note.approved": "approved an AI variance note",
  "ai_note.rejected": "rejected an AI variance note",
  "ai_note.deleted": "deleted an AI variance note",
  "api_token.created": "created an API token",
  "api_token.revoked": "revoked an API token",
};

export function describeAudit(action: string, details: Record<string, unknown> | null) {
  const base = LABELS[action] ?? action;
  const subject =
    (details?.code as string | undefined) ??
    (details?.name as string | undefined) ??
    (details?.email as string | undefined) ??
    (details?.period as string | undefined) ??
    ((details?.after as { code?: string } | undefined)?.code);
  return subject ? `${base} · ${subject}` : base;
}
