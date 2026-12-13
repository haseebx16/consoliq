"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TB_COLUMNS, type TbColumnKey } from "@/lib/columns";
import { importTrialBalance, previewTrialBalance, type TbPreview } from "./actions";

const KEYS = Object.keys(TB_COLUMNS) as TbColumnKey[];

type EntityOption = {
  id: string;
  code: string;
  name: string;
  status: "none" | "draft" | "submitted" | "approved" | "rejected" | null;
};

export function UploadEntryButton({
  periodId,
  periodLabel,
  entities,
}: {
  periodId: string;
  periodLabel: string;
  entities: EntityOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const uploadable = useMemo(
    () => entities.filter((e) => !e.status || e.status === "none" || e.status === "draft" || e.status === "rejected"),
    [entities],
  );
  const [entityId, setEntityId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<TbPreview | null>(null);
  const [mapping, setMapping] = useState<Record<TbColumnKey, number | null> | null>(null);
  const [pending, startTransition] = useTransition();

  const selected = uploadable.find((e) => e.id === (entityId || uploadable[0]?.id));

  function resetFile() {
    setFile(null);
    setPreview(null);
    setMapping(null);
  }

  function resetAll() {
    resetFile();
    setEntityId("");
  }

  function onFile(f: File | undefined) {
    if (!f) return;
    setFile(f);
    const fd = new FormData();
    fd.set("file", f);
    startTransition(async () => {
      const res = await previewTrialBalance(fd);
      if (!res.ok) {
        toast.error(res.error);
        setFile(null);
        return;
      }
      setPreview(res.data!);
      setMapping(res.data!.guess);
    });
  }

  function onImport() {
    if (!file || !mapping || !selected) return;
    const fd = new FormData();
    fd.set("file", file);
    fd.set("entityId", selected.id);
    fd.set("periodId", periodId);
    for (const k of KEYS) fd.set(`col_${k}`, mapping[k] === null ? "" : String(mapping[k]));
    startTransition(async () => {
      const res = await importTrialBalance(fd);
      if (!res.ok) return void toast.error(res.error, { duration: 10000 });
      const data = res.data!;
      if (data.unmapped > 0) {
        const sample = data.unmappedCodes.length
          ? ` (${data.unmappedCodes.join(", ")}${data.unmapped > data.unmappedCodes.length ? "…" : ""})`
          : "";
        toast.warning(
          `Imported — ${data.mapped} auto-mapped, ${data.unmapped} unmapped${sample}. Fix them in Account mapping before consolidating.`,
          { duration: 14000 },
        );
      } else {
        toast.success(
          data.mapped > 0
            ? `Trial balance imported — ${data.mapped} account${data.mapped === 1 ? "" : "s"} auto-mapped to the group chart.`
            : (res.message ?? "Trial balance imported"),
        );
      }
      setOpen(false);
      resetAll();
      router.push(`/trial-balances?period=${data.periodId}`);
      router.refresh();
    });
  }

  const usesDrCr = mapping && (mapping.debit !== null || mapping.credit !== null);
  const ready = mapping && mapping.code !== null && mapping.name !== null && (usesDrCr || mapping.balance !== null);

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Upload />
        Upload trial balance
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) resetAll();
        }}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Upload trial balance</DialogTitle>
            <DialogDescription>
              {periodLabel}. Pick the entity, then Excel/CSV. Local accounts from the file are mapped to the group chart
              next.
            </DialogDescription>
          </DialogHeader>

          {uploadable.length === 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900">
              Every entity already has a submitted or approved trial balance. Open a TB and use{" "}
              <strong>Reopen</strong> before re-uploading.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="upload-entity">Entity</Label>
                <NativeSelect
                  id="upload-entity"
                  value={entityId || uploadable[0]?.id}
                  onChange={(e) => {
                    setEntityId(e.target.value);
                    resetFile();
                  }}
                >
                  {uploadable.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.code} — {e.name}
                      {e.status === "draft" || e.status === "rejected" ? ` (${e.status})` : " (not uploaded)"}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              {!preview ? (
                <label className="flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed p-10 text-center transition-colors hover:border-primary/50 hover:bg-secondary/40">
                  {pending ? (
                    <Loader2 className="size-8 animate-spin text-primary" />
                  ) : (
                    <FileSpreadsheet className="size-8 text-primary" />
                  )}
                  <div>
                    <p className="font-medium">{pending ? `Reading ${file?.name}…` : "Choose an Excel or CSV file"}</p>
                    <p className="mt-1 text-sm text-muted-foreground">Any layout works. Match columns next. Max 10 MB.</p>
                  </div>
                  <input
                    type="file"
                    accept=".xlsx,.csv"
                    className="hidden"
                    disabled={pending}
                    onChange={(e) => onFile(e.target.files?.[0])}
                  />
                </label>
              ) : (
                <div className="space-y-5">
                  <div className="flex items-center gap-2 rounded-lg bg-secondary/60 px-3 py-2 text-sm">
                    <FileSpreadsheet className="size-4 text-primary" />
                    <span className="font-medium">{file?.name}</span>
                    <span className="text-muted-foreground">· {preview.rowCount} rows</span>
                    <button type="button" className="ms-auto text-xs text-primary hover:underline" onClick={resetFile}>
                      Change file
                    </button>
                  </div>

                  <div>
                    <p className="mb-3 text-sm font-medium">Match your columns</p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {KEYS.map((k) => (
                        <div key={k} className="flex flex-col gap-1.5">
                          <Label className="text-xs leading-none">
                            {TB_COLUMNS[k].label}
                            {TB_COLUMNS[k].required && <span className="text-destructive"> *</span>}
                          </Label>
                          <NativeSelect
                            className="h-9 w-full"
                            value={mapping?.[k] ?? ""}
                            onChange={(e) =>
                              setMapping((m) => ({ ...m!, [k]: e.target.value === "" ? null : Number(e.target.value) }))
                            }
                          >
                            <option value="">— Not in file —</option>
                            {preview.headers.map((h, i) => (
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

                  <div>
                    <p className="mb-2 text-sm font-medium">Preview</p>
                    <div className="max-h-48 overflow-auto rounded-lg border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            {preview.headers.map((h, i) => (
                              <TableHead key={i} className="whitespace-nowrap">
                                {h}
                              </TableHead>
                            ))}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {preview.sample.map((r, ri) => (
                            <TableRow key={ri}>
                              {r.map((c, ci) => (
                                <TableCell key={ci} className="whitespace-nowrap text-xs">
                                  {c}
                                </TableCell>
                              ))}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            {uploadable.length > 0 && preview && (
              <Button onClick={onImport} disabled={!ready || pending || !selected}>
                {pending && <Loader2 className="animate-spin" />}
                Validate and import
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
