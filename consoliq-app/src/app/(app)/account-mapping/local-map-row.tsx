"use client";

import { useState } from "react";
import { MapAccountCell } from "@/app/(app)/trial-balances/map-account-cell";

type Account = { id: string; code: string; name: string; type: string; isIntercompany: boolean };

export function LocalMapRow({
  tbId,
  entityAccountId,
  localCode,
  localName,
  groupAccountId,
  groupLabel,
  accounts,
  editable,
}: {
  tbId: string;
  entityAccountId: string;
  localCode: string;
  localName: string;
  groupAccountId: string | null;
  groupLabel: string | null;
  accounts: Account[];
  editable: boolean;
}) {
  const [mappedId, setMappedId] = useState(groupAccountId);
  const [chart, setChart] = useState(accounts);

  if (!editable && mappedId) {
    return <span className="text-sm">{groupLabel ?? "Mapped"}</span>;
  }
  if (!editable && !mappedId) {
    return <span className="text-sm text-amber-600">Unmapped — reopen the TB draft to map</span>;
  }

  return (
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
  );
}
