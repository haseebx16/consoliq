"use client";

import { useState } from "react";
import { Pencil, Plus, Settings2 } from "lucide-react";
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
import { CURRENCY_CODES, CURRENCY_NAMES, isCurrencyCode } from "@/lib/currencies";
import { saveEntity, setEntityActive, updateOrganization } from "./actions";

function CurrencySelect({
  id,
  name,
  defaultValue,
}: {
  id: string;
  name: string;
  defaultValue: string;
}) {
  const value = isCurrencyCode(defaultValue) ? defaultValue : "USD";
  return (
    <NativeSelect id={id} name={name} defaultValue={value} className="font-mono">
      {CURRENCY_CODES.map((code) => (
        <option key={code} value={code}>
          {code} — {CURRENCY_NAMES[code]}
        </option>
      ))}
    </NativeSelect>
  );
}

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

export function OrgSettingsDialog({
  orgName,
  presentationCurrency,
}: {
  orgName: string;
  presentationCurrency: string;
}) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Settings2 />
        Group settings
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Group settings</DialogTitle>
            <DialogDescription>
              The consolidation group name and presentation currency for reports.
            </DialogDescription>
          </DialogHeader>
          <form
            action={(fd) => run(() => updateOrganization(fd), () => setOpen(false))}
            className="grid gap-4"
          >
            <div className="space-y-2">
              <Label htmlFor="orgName">Group name</Label>
              <Input id="orgName" name="orgName" defaultValue={orgName} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="presentationCurrency">Presentation currency</Label>
              <CurrencySelect
                id="presentationCurrency"
                name="presentationCurrency"
                defaultValue={presentationCurrency}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving..." : "Save group"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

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

  const creatingRoot = !entity && !hasRoot;
  const [parentId, setParentId] = useState(entity?.parentId ?? "");
  const isParentEntity = entity ? parentId === "" : creatingRoot;
  const parentOptions = entities.filter((e) => e.id !== entity?.id);

  return (
    <>
      {!entity && (
        <Button onClick={() => setOpen(true)}>
          <Plus />
          {hasRoot ? "Add entity" : "Add group parent"}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {entity
                ? `Edit ${entity.code}`
                : creatingRoot
                  ? "Add group parent"
                  : "Add entity"}
            </DialogTitle>
            <DialogDescription>
              {creatingRoot
                ? "The ultimate parent that presents the consolidated statements."
                : "Edit any company in the group — parent, intermediate holding, or subsidiary."}
            </DialogDescription>
          </DialogHeader>
          <form action={(fd) => run(() => saveEntity(fd), () => setOpen(false))} className="grid gap-4">
            {entity && <input type="hidden" name="id" value={entity.id} />}
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label htmlFor="code">Code</Label>
                <Input id="code" name="code" defaultValue={entity?.code} placeholder="HOLD" required />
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
                <CurrencySelect
                  id="functionalCurrency"
                  name="functionalCurrency"
                  defaultValue={entity?.functionalCurrency ?? "USD"}
                />
              </div>
            </div>

            {!creatingRoot && (
              <div className="space-y-2">
                <Label htmlFor="parentId">Owned by</Label>
                <NativeSelect
                  id="parentId"
                  name="parentId"
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value)}
                >
                  <option value="">— Group parent (no owner) —</option>
                  {parentOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {"\u00A0\u00A0".repeat(p.depth)}
                      {p.code} — {p.name}
                    </option>
                  ))}
                </NativeSelect>
                <p className="text-xs text-muted-foreground">
                  Leave empty for the consolidating parent. Intermediate holdings and subsidiaries pick their owner here.
                </p>
              </div>
            )}

            {!isParentEntity && (
              <>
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
                  <Label htmlFor="acquisitionEquity">Net assets at acquisition (presentation currency, optional)</Label>
                  <Input
                    id="acquisitionEquity"
                    name="acquisitionEquity"
                    inputMode="decimal"
                    defaultValue={entity?.acquisitionEquity ?? ""}
                    placeholder="Defaults to the entity's share capital"
                  />
                </div>
              </>
            )}
            {isParentEntity && (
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
