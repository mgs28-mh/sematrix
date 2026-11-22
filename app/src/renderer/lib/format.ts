// The only place where numbers are formatted for the screen (ADR-021).
// Screen rules follow SmartPLS 4: 3 decimals, decimal point, p shown as 0.000.
// The renderer never computes statistics; it only turns raw numbers into text.

import type { Cell } from "../../shared/rpc-types";

export const DEFAULT_DECIMALS = 3;

let decimalSeparator: "." | "," = ".";

export function setNumberLocale(locale: "en" | "id"): void {
  decimalSeparator = locale === "id" ? "," : ".";
}

/** Number of decimals asked for by a catalog pattern such as "0.000" or "0". */
export function decimalsOf(pattern: string | undefined, fallback = DEFAULT_DECIMALS): number {
  if (!pattern) return fallback;
  const dot = pattern.indexOf(".");
  return dot < 0 ? 0 : pattern.length - dot - 1;
}

/** Fixed decimals with a decimal point. Negative zero is shown as zero. */
export function formatNumber(value: number, decimals = DEFAULT_DECIMALS): string {
  if (!Number.isFinite(value)) return "";
  const text = value.toFixed(decimals);
  const clean = Number(text) === 0 ? text.replace("-", "") : text;
  return decimalSeparator === "," ? clean.replace(".", ",") : clean;
}

/**
 * Text for one table cell. `null` means "not applicable" and stays empty, as in SmartPLS.
 * Integers in an integer column (pattern "0") and whole counts are shown without decimals.
 */
export function formatCell(value: Cell | undefined, pattern?: string, decimals?: number): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "✓" : "✗";
  const wanted = decimalsOf(pattern);
  if (wanted === 0) return String(value);
  return formatNumber(value, decimals ?? wanted);
}

/** Share as a percent label, up to 2 decimals without trailing zeros (0.025 -> "2.5%"). */
export function formatPercent(value: number): string {
  return `${Number((value * 100).toFixed(2))}%`;
}

/** Seconds as "m:ss" for the progress line. */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
