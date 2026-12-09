"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type LinkedLocal = {
  entityCode: string;
  entityName: string;
  code: string;
  name: string;
};

export function LinkedAccountsButton({
  groupCode,
  groupName,
  count,
  locals,
}: {
  groupCode: string;
  groupName: string;
  count: number;
  locals: LinkedLocal[];
}) {
  const [open, setOpen] = useState(false);

  if (count === 0) {
    return <span className="tabular-nums text-muted-foreground">0</span>;
  }

  return (
    <>
      <Button
        type="button"
        variant="link"
        className="h-auto p-0 font-medium tabular-nums text-primary"
        onClick={() => setOpen(true)}
      >
        {count} linked →
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Linked to {groupCode} · {groupName}
            </DialogTitle>
            <DialogDescription>
              Local accounts from entity trial balances mapped to this group account.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-80 overflow-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-3">Entity</TableHead>
                  <TableHead>Local code</TableHead>
                  <TableHead>Local account</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {locals.map((l) => (
                  <TableRow key={`${l.entityCode}-${l.code}`}>
                    <TableCell className="ps-3 font-mono text-xs">{l.entityCode}</TableCell>
                    <TableCell className="font-mono text-xs">{l.code}</TableCell>
                    <TableCell>{l.name}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
