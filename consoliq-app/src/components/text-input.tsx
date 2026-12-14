"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";

/** Strip digits — for labels like account names. */
export function sanitizeTextOnly(raw: string) {
  return raw.replace(/\d/g, "");
}

export function TextInput({
  value,
  defaultValue,
  onChange,
  onBlur,
  onPaste,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type" | "inputMode">) {
  const controlled = value !== undefined;
  const [inner, setInner] = React.useState(() => sanitizeTextOnly(String(value ?? defaultValue ?? "")));

  React.useEffect(() => {
    if (controlled) setInner(sanitizeTextOnly(String(value ?? "")));
  }, [controlled, value]);

  const defaultKey = String(defaultValue ?? "");
  React.useEffect(() => {
    if (!controlled) setInner(sanitizeTextOnly(defaultKey));
  }, [controlled, defaultKey]);

  function apply(nextRaw: string, e: React.ChangeEvent<HTMLInputElement>) {
    const next = sanitizeTextOnly(nextRaw);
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
      inputMode="text"
      autoComplete="off"
      value={controlled ? sanitizeTextOnly(String(value ?? "")) : inner}
      onChange={(e) => apply(e.target.value, e)}
      onBlur={(e) => {
        const next = sanitizeTextOnly(e.target.value);
        if (!controlled) setInner(next);
        const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
        native?.set?.call(e.target, next);
        onBlur?.(e);
      }}
      onBeforeInput={(e) => {
        const data = (e as unknown as InputEvent).data;
        if (data != null && data !== "" && /\d/.test(data)) e.preventDefault();
      }}
      onPaste={(e) => {
        onPaste?.(e);
        if (e.defaultPrevented) return;
        e.preventDefault();
        const text = sanitizeTextOnly(e.clipboardData.getData("text"));
        const el = e.currentTarget;
        const start = el.selectionStart ?? el.value.length;
        const end = el.selectionEnd ?? el.value.length;
        const merged = sanitizeTextOnly(`${el.value.slice(0, start)}${text}${el.value.slice(end)}`);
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
