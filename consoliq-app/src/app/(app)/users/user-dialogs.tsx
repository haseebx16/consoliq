"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import type { Role } from "@/db/schema";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { useAction } from "@/hooks/use-action";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, ROLES } from "@/lib/permissions";
import { createUser, setUserActive, updateUserAccess } from "./actions";

type EntityOption = { id: string; code: string; name: string };

function RoleFields({
  entities,
  defaultRole = "preparer",
  defaultEntityIds = [],
}: {
  entities: EntityOption[];
  defaultRole?: Role;
  defaultEntityIds?: string[];
}) {
  const [role, setRole] = useState<Role>(defaultRole);

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="role">Role</Label>
        <NativeSelect id="role" name="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </NativeSelect>
        <p className="text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</p>
      </div>
      {role === "preparer" && (
        <div className="space-y-2">
          <Label>Assigned entities</Label>
          {entities.length === 0 ? (
            <p className="text-sm text-muted-foreground">Create entities first under Group structure.</p>
          ) : (
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border p-2">
              {entities.map((e) => (
                <label key={e.id} className="flex items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted">
                  <input
                    type="checkbox"
                    name="entityIds"
                    value={e.id}
                    defaultChecked={defaultEntityIds.includes(e.id)}
                    className="size-4 accent-primary"
                  />
                  <span className="font-mono text-xs text-muted-foreground">{e.code}</span>
                  {e.name}
                </label>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

export function CreateUserDialog({ entities }: { entities: EntityOption[] }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus />
        Add user
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add user</DialogTitle>
            <DialogDescription>Share the temporary password with the user securely.</DialogDescription>
          </DialogHeader>
          <form action={(fd) => run(() => createUser(fd), () => setOpen(false))} className="grid gap-4">
            <div className="space-y-2">
              <Label htmlFor="name">Full name</Label>
              <Input id="name" name="name" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Temporary password</Label>
              <Input id="password" name="password" type="text" minLength={10} required autoComplete="off" />
            </div>
            <RoleFields entities={entities} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Creating..." : "Create user"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function UserRowActions({
  user,
  entities,
}: {
  user: { id: string; name: string; role: Role; active: boolean; entityIds: string[] };
  entities: EntityOption[];
}) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();

  return (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        Edit access
      </Button>
      <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => setUserActive(user.id, !user.active))}>
        {user.active ? "Deactivate" : "Activate"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit access — {user.name}</DialogTitle>
            <DialogDescription>The user will be signed out so the new access applies immediately.</DialogDescription>
          </DialogHeader>
          <form action={(fd) => run(() => updateUserAccess(fd), () => setOpen(false))} className="grid gap-4">
            <input type="hidden" name="userId" value={user.id} />
            <RoleFields entities={entities} defaultRole={user.role} defaultEntityIds={user.entityIds} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving..." : "Save access"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
