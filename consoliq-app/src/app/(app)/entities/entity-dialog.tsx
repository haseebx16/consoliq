"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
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
import { saveEntity, setEntityActive } from "./actions";

export type EntityOption = { id: string; code: string; name: string; depth: number };

type EntityValues = {
  id: string;
  code: string;
  name: string;
  country: string;
  functionalCurrency: string;
  parentId: string | null;
  ownershipPct: string;
  method: "full" | "proportional" | "equity";
  acquisitionEquity: string | null;
  active: boolean;
};

export function EntityDialog({
  entities,
  hasRoot,
  entity,
  open: controlledOpen,
  onOpenChange,
}: {
  entities: EntityOption[];
  hasRoot?: boolean;
  entity?: EntityValues;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const { pending, run } = useAction();

  const isRoot = entity ? entity.parentId === null : !hasRoot;
  const [parentId, setParentId] = useState(entity?.parentId ?? "");
  const parentOptions = entities.filter((e) => e.id !== entity?.id);

  return (
    <>
      {!entity && (
        <Button onClick={() => setOpen(true)}>
          <Plus />
          {hasRoot ? "Add subsidiary" : "Add group parent"}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{entity ? `Edit ${entity.code}` : isRoot ? "Add group parent" : "Add subsidiary"}</DialogTitle>
            <DialogDescription>
              {isRoot
                ? "The ultimate parent company that presents the consolidated statements."
                : "Set who owns this entity and how it is consolidated."}
            </DialogDescription>
          </DialogHeader>
          <form
            action={(fd) => run(() => saveEntity(fd), () => setOpen(false))}
            className="grid gap-4"
          >
            {entity && <input type="hidden" name="id" value={entity.id} />}
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label htmlFor="code">Code</Label>
                <Input id="code" name="code" defaultValue={entity?.code} placeholder="SUB01" required />
              </div>
              <div className="col-span-2 space-y-2">
                <Label htmlFor="name">Legal name</Label>
                <Input id="name" name="name" defaultValue={entity?.name} required />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="country">Country (ISO)</Label>
                <Input id="country" name="country" defaultValue={entity?.country ?? "SA"} maxLength={2} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="functionalCurrency">Functional currency</Label>
                <Input
                  id="functionalCurrency"
                  name="functionalCurrency"
                  defaultValue={entity?.functionalCurrency ?? "SAR"}
                  maxLength={3}
                  required
                />
              </div>
            </div>
            {!isRoot && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="parentId">Owned by</Label>
                  <NativeSelect
                    id="parentId"
                    name="parentId"
                    value={parentId}
                    onChange={(e) => setParentId(e.target.value)}
                    required
                  >
                    <option value="" disabled>
                      Select parent entity
                    </option>
                    {parentOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {"\u00A0\u00A0".repeat(p.depth)}
                        {p.code} — {p.name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="ownershipPct">Ownership %</Label>
                    <Input
                      id="ownershipPct"
                      name="ownershipPct"
                      type="number"
                      step="0.0001"
                      min="0.0001"
                      max="100"
                      defaultValue={entity?.ownershipPct ? Number(entity.ownershipPct) : 100}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="method">Consolidation method</Label>
                    <NativeSelect id="method" name="method" defaultValue={entity?.method ?? "full"}>
                      <option value="full">Full (subsidiary)</option>
                      <option value="proportional">Proportional (joint operation)</option>
                      <option value="equity">Equity (associate / JV)</option>
                    </NativeSelect>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="acquisitionEquity">Net assets at acquisition (SAR, optional)</Label>
                  <Input
                    id="acquisitionEquity"
                    name="acquisitionEquity"
                    inputMode="decimal"
                    defaultValue={entity?.acquisitionEquity ?? ""}
                    placeholder="Defaults to the subsidiary's share capital"
                  />
                  <p className="text-xs text-muted-foreground">
                    Used for goodwill and to split pre- and post-acquisition reserves.
                  </p>
                </div>
              </>
            )}
            {isRoot && (
              <>
                <input type="hidden" name="ownershipPct" value="100" />
                <input type="hidden" name="method" value="full" />
              </>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving..." : "Save entity"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function EntityActions({ entity, entities }: { entity: EntityValues; entities: EntityOption[] }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();

  return (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" size="icon-sm" onClick={() => setOpen(true)} aria-label={`Edit ${entity.code}`}>
        <Pencil />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() => run(() => setEntityActive(entity.id, !entity.active))}
      >
        {entity.active ? "Deactivate" : "Activate"}
      </Button>
      {open && <EntityDialog entities={entities} entity={entity} open={open} onOpenChange={setOpen} />}
    </div>
  );
}
