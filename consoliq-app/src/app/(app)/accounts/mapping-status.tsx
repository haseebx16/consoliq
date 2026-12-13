"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { TableCell } from "@/components/ui/table";
import { MapAccountCell } from "@/app/(app)/trial-balances/map-account-cell";

type Account = { id: string; code: string; name: string; type: string; isIntercompany: boolean };

export function MappingRowControls({
  tbId,
  entityAccountId,
  localCode,
  localName,
  groupAccountId,
  accounts,
  editable,
}: {
  tbId: string;
  entityAccountId: string;
  localCode: string;
  localName: string;
  groupAccountId: string | null;
  accounts: Account[];
  editable: boolean;
}) {
  const [mappedId, setMappedId] = useState(groupAccountId);
  const [chart, setChart] = useState(accounts);
  const mapped = Boolean(mappedId);

  return (
    <>
      <TableCell className="min-w-80">
        <MapAccountCell
          tbId={tbId}
          entityAccountId={entityAccountId}
          localCode={localCode}
          localName={localName}
          groupAccountId={mappedId}
          accounts={chart}
          editable={editable}
          onMapped={(id, _ic, extra) => {
            if (extra) setChart((prev) => (prev.some((a) => a.id === extra.id) ? prev : [...prev, extra]));
            setMappedId(id);
          }}
        />
      </TableCell>
      <TableCell>
        {mapped ? (
          <Badge className="bg-primary text-primary-foreground hover:bg-primary">Mapped</Badge>
        ) : (
          <Badge variant="outline" className="border-amber-400 text-amber-700">
            Unmapped
          </Badge>
        )}
      </TableCell>
    </>
  );
}