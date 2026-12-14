"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";

/** Digits only, or decimal amounts. Leading minus only when `allowNegative`. */
export function sanitizeNumeric(raw: string, allowNegative = false, integer = false) {
  if (integer) {
    let s = raw.replace(/\D/g, "");
    if (allowNegative && raw.trimStart().startsWith("-")) s = `-${s}`;
    return s;
  }
  let s = raw.replace(/[^\d.,-]/g, "");
  if (allowNegative) {
    const neg = s.startsWith("-");
    s = s.replace(/-/g, "");
    if (neg) s = `-${s}`;
  } else {
    s = s.replace(/-/g, "");
  }
  const neg = s.startsWith("-");
  const body = neg ? s.slice(1) : s;
  const parts = body.split(".");
  const intPart = parts[0]?.replace(/,/g, "") ?? "";
  const frac = parts.length > 1 ? parts.slice(1).join("").replace(/,/g, "") : null;
  let out = intPart;
  if (frac !== null) out = `${intPart}.${frac}`;
  return neg ? `-${out}` : out;
}

export function NumericInput({
  allowNegative = false,
  integer = false,
  value,
  defaultValue,
  onChange,
  onBlur,
  onPaste,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type" | "inputMode"> & {
  allowNegative?: boolean;
  /** Digits only — no decimals or commas (account codes, etc.). */
  integer?: boolean;
}) {
  const controlled = value !== undefined;
  const clean = (raw: string) => sanitizeNumeric(raw, allowNegative, integer);
  const [inner, setInner] = React.useState(() => clean(String(value ?? defaultValue ?? "")));

  React.useEffect(() => {
    if (controlled) setInner(clean(String(value ?? "")));
  }, [controlled, value, allowNegative, integer]);

  // Remount-friendly: when parent changes defaultValue via `key`, reset local state.
  const defaultKey = String(defaultValue ?? "");
  React.useEffect(() => {
    if (!controlled) setInner(clean(defaultKey));
  }, [controlled, defaultKey, allowNegative, integer]);

  function apply(nextRaw: string, e: React.ChangeEvent<HTMLInputElement>) {
    const next = clean(nextRaw);
    if (!controlled) setInner(next);
    if (onChange) {
      const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      native?.set?.call(e.target, next);
      onChange(e);
    }
  }

  return (
    <Input
      {...props}
      type="text"
      inputMode={integer ? "numeric" : "decimal"}
      autoComplete="off"
      value={controlled ? clean(String(value ?? "")) : inner}
      onChange={(e) => apply(e.target.value, e)}
      onBlur={(e) => {
        const next = clean(e.target.value);
        if (!controlled) setInner(next);
        const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
        native?.set?.call(e.target, next);
        onBlur?.(e);
      }}
      onBeforeInput={(e) => {
        const data = (e as unknown as InputEvent).data;
        if (data == null || data === "") return;
        const allowed = integer
          ? allowNegative
            ? /[\d-]/
            : /\d/
          : allowNegative
            ? /[\d.,-]/
            : /[\d.,]/;
        if (![...data].every((ch) => allowed.test(ch))) {
          e.preventDefault();
        }
      }}
      onPaste={(e) => {
        onPaste?.(e);
        if (e.defaultPrevented) return;
        e.preventDefault();
        const text = clean(e.clipboardData.getData("text"));
        const el = e.currentTarget;
        const start = el.selectionStart ?? el.value.length;
        const end = el.selectionEnd ?? el.value.length;
        const merged = clean(`${el.value.slice(0, start)}${text}${el.value.slice(end)}`);
        if (!controlled) setInner(merged);
        const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
        native?.set?.call(el, merged);
        onChange?.({
          target: el,
          currentTarget: el,
        } as React.ChangeEvent<HTMLInputElement>);
      }}
    />
  );
}
