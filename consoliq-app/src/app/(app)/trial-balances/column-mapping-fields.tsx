"use client";

import { NativeSelect } from "@/components/ui/native-select";
import { TB_COLUMNS, type TbColumnKey } from "@/lib/columns";

const KEYS = Object.keys(TB_COLUMNS) as TbColumnKey[];

export function ColumnMappingFields({
  headers,
  mapping,
  onChange,
}: {
  headers: string[];
  mapping: Record<TbColumnKey, number | null>;
  onChange: (next: Record<TbColumnKey, number | null>) => void;
}) {
  return (
    <div>
      <p className="mb-3 text-sm font-medium">Match your columns</p>
      <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
        {KEYS.map((k) => (
          <div key={k} className="flex min-w-0 flex-col gap-1.5">
            <label className="block truncate text-xs font-medium leading-4 text-foreground">
              {TB_COLUMNS[k].label}
              {TB_COLUMNS[k].required && <span className="text-destructive"> *</span>}
            </label>
            <NativeSelect
              className="box-border block h-9 w-full min-w-0 max-w-full"
              style={{ width: "100%" }}
              value={mapping[k] ?? ""}
              onChange={(e) =>
                onChange({
                  ...mapping,
                  [k]: e.target.value === "" ? null : Number(e.target.value),
                })
              }
            >
              <option value="">— Not in file —</option>
              {headers.map((h, i) => (
                <option key={i} value={i}>
                  {h}
                </option>
              ))}
            </NativeSelect>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Use Debit and Credit columns, or a single Net balance column (debits positive, credits negative).
      </p>
    </div>
  );
}
