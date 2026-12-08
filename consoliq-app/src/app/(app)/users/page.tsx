import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { entities, memberships, user, userEntityAccess } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ROLE_LABELS } from "@/lib/permissions";
import { requirePage } from "@/lib/session";
import { formatDateTime } from "@/lib/format";
import { CreateUserDialog, UserRowActions } from "./user-dialogs";

export default async function UsersPage() {
  const current = await requirePage("users.manage");

  const [members, entityRows, access] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: memberships.role,
        active: memberships.active,
        createdAt: memberships.createdAt,
      })
      .from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(eq(memberships.orgId, current.orgId))
      .orderBy(asc(user.name)),
    db
      .select({ id: entities.id, code: entities.code, name: entities.name })
      .from(entities)
      .where(eq(entities.orgId, current.orgId))
      .orderBy(asc(entities.code)),
    db
      .select({ userId: userEntityAccess.userId, entityId: userEntityAccess.entityId })
      .from(userEntityAccess)
      .innerJoin(entities, eq(entities.id, userEntityAccess.entityId))
      .where(eq(entities.orgId, current.orgId)),
  ]);

  const entityCode = new Map(entityRows.map((e) => [e.id, e.code]));
  const accessByUser = new Map<string, string[]>();
  for (const a of access) accessByUser.set(a.userId, [...(accessByUser.get(a.userId) ?? []), a.entityId]);

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Users & roles"
        description="Create accounts, assign roles and restrict preparers to their entities. Role changes sign the user out."
        actions={<CreateUserDialog entities={entityRows} />}
      />
      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Entity access</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Added</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((m) => {
              const entityIds = accessByUser.get(m.id) ?? [];
              return (
                <TableRow key={m.id} className={m.active ? "" : "opacity-50"}>
                  <TableCell>
                    <div className="font-medium">
                      {m.name}
                      {m.id === current.id && <span className="ms-2 text-xs text-muted-foreground">(you)</span>}
                    </div>
                    <div className="text-xs text-muted-foreground">{m.email}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{ROLE_LABELS[m.role]}</Badge>
                  </TableCell>
                  <TableCell className="text-sm">
                    {m.role === "preparer" ? (
                      <div className="flex flex-wrap gap-1">
                        {entityIds.map((id) => (
                          <Badge key={id} variant="outline" className="font-mono">
                            {entityCode.get(id)}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">All entities</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={m.active ? "secondary" : "outline"}>{m.active ? "Active" : "Deactivated"}</Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{formatDateTime(m.createdAt)}</TableCell>
                  <TableCell>
                    {m.id !== current.id && (
                      <UserRowActions
                        user={{ id: m.id, name: m.name, role: m.role, active: m.active, entityIds }}
                        entities={entityRows}
                      />
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
