import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, organizations, userEntityAccess } from "@/db/schema";
import type { Role } from "@/db/schema";
import { auth } from "@/lib/auth";
import { can, isEntityScoped, type Action } from "@/lib/permissions";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  orgId: string;
  orgName: string;
  presentationCurrency: string;
  /** null means access to every entity in the group */
  entityIds: string[] | null;
};

export class AuthError extends Error {}

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;

  const [row] = await db
    .select({
      role: memberships.role,
      active: memberships.active,
      orgId: organizations.id,
      orgName: organizations.name,
      presentationCurrency: organizations.presentationCurrency,
    })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.orgId))
    .where(eq(memberships.userId, session.user.id))
    .limit(1);

  if (!row || !row.active) return null;

  let entityIds: string[] | null = null;
  if (isEntityScoped(row.role)) {
    const access = await db
      .select({ entityId: userEntityAccess.entityId })
      .from(userEntityAccess)
      .where(eq(userEntityAccess.userId, session.user.id));
    entityIds = access.map((a) => a.entityId);
  }

  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    role: row.role,
    orgId: row.orgId,
    orgName: row.orgName,
    presentationCurrency: row.presentationCurrency,
    entityIds,
  };
});

/** For pages: redirects to login when signed out, and to the dashboard when the role lacks access. */
export async function requirePage(action?: Action): Promise<CurrentUser> {
  const current = await getCurrentUser();
  if (!current) redirect("/login");
  if (action && !can(current.role, action)) redirect("/dashboard?denied=1");
  return current;
}

/** For server actions and route handlers: throws instead of redirecting. */
export async function requireAction(action: Action): Promise<CurrentUser> {
  const current = await getCurrentUser();
  if (!current) throw new AuthError("You are signed out. Please sign in again.");
  if (!can(current.role, action)) throw new AuthError("Your role does not allow this action.");
  return current;
}

export function canAccessEntity(current: CurrentUser, entityId: string): boolean {
  return current.entityIds === null || current.entityIds.includes(entityId);
}

export function assertEntityAccess(current: CurrentUser, entityId: string) {
  if (!canAccessEntity(current, entityId)) {
    throw new AuthError("You are not assigned to this entity.");
  }
}