"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";

/** Digits, optional thousands commas, optional one decimal point. Leading minus only when `allowNegative`. */
export function sanitizeNumeric(raw: string, allowNegative = false) {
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

function emitChange(
  e: React.ChangeEvent<HTMLInputElement>,
  next: string,
  onChange?: React.ChangeEventHandler<HTMLInputElement>,
) {
  const target = e.target;
  const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  native?.set?.call(target, next);
  onChange?.(e);
}

export function NumericInput({
  allowNegative = false,
  onChange,
  onBlur,
  onPaste,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type" | "inputMode"> & {
  allowNegative?: boolean;
}) {
  return (
    <Input
      {...props}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      onChange={(e) => emitChange(e, sanitizeNumeric(e.target.value, allowNegative), onChange)}
      onBlur={(e) => {
        const next = sanitizeNumeric(e.target.value, allowNegative);
        if (next !== e.target.value) {
          const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
          native?.set?.call(e.target, next);
        }
        onBlur?.(e);
      }}
      onPaste={(e) => {
        onPaste?.(e);
        if (e.defaultPrevented) return;
        e.preventDefault();
        const text = sanitizeNumeric(e.clipboardData.getData("text"), allowNegative);
        const el = e.currentTarget;
        const start = el.selectionStart ?? el.value.length;
        const end = el.selectionEnd ?? el.value.length;
        const merged = sanitizeNumeric(el.value.slice(0, start) + text + el.value.slice(end), allowNegative);
        const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
        native?.set?.call(el, merged);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        onChange?.({
          target: el,
          currentTarget: el,
        } as React.ChangeEvent<HTMLInputElement>);
      }}
    />
  );
}
