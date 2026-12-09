import type { Role } from "@/db/schema";

export const ROLES: Role[] = ["admin", "controller", "reviewer", "preparer", "viewer"];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  controller: "Group Controller",
  reviewer: "Reviewer",
  preparer: "Entity Preparer",
  viewer: "Viewer / Auditor",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  admin: "Full access — manages setup and users, and can approve any pending TB, journal, or AI note from anyone.",
  controller: "Runs consolidation, resolves intercompany, approves journals and locks periods.",
  reviewer: "Reviews and approves trial balances and journals. Cannot create them.",
  preparer: "Uploads trial balances and maps accounts for assigned entities only.",
  viewer: "Read-only access to reports, drill-down and the audit log.",
};

export type Action =
  | "users.manage"
  | "structure.manage"
  | "accounts.manage"
  | "fx.manage"
  | "periods.manage"
  | "periods.lock"
  | "periods.unlock"
  | "tb.upload"
  | "tb.map"
  | "tb.submit"
  | "tb.review"
  | "intercompany.resolve"
  | "consolidation.run"
  | "journal.create"
  | "journal.review"
  | "ai.generate"
  | "ai.review"
  | "reports.view"
  | "audit.view";

const MATRIX: Record<Role, Action[]> = {
  admin: [
    "users.manage",
    "structure.manage",
    "accounts.manage",
    "fx.manage",
    "periods.manage",
    "periods.lock",
    "periods.unlock",
    "tb.upload",
    "tb.map",
    "tb.submit",
    "tb.review",
    "intercompany.resolve",
    "consolidation.run",
    "journal.create",
    "journal.review",
    "ai.generate",
    "ai.review",
    "reports.view",
    "audit.view",
  ],
  controller: [
    "accounts.manage",
    "fx.manage",
    "periods.lock",
    "tb.map",
    "tb.review",
    "intercompany.resolve",
    "consolidation.run",
    "journal.create",
    "journal.review",
    "ai.generate",
    "ai.review",
    "reports.view",
    "audit.view",
  ],
  reviewer: ["tb.review", "journal.review", "ai.review", "reports.view", "audit.view"],
  preparer: ["tb.upload", "tb.map", "tb.submit", "journal.create", "reports.view"],
  viewer: ["reports.view", "audit.view"],
};

export function can(role: Role, action: Action): boolean {
  return MATRIX[role].includes(action);
}

/** Admin may approve any pending item, including their own; other roles keep segregation of duties. */
export function canBypassSoD(role: Role): boolean {
  return role === "admin";
}

/** Preparers are limited to the entities they are assigned to; every other role sees the whole group. */
export function isEntityScoped(role: Role): boolean {
  return role === "preparer";
}
