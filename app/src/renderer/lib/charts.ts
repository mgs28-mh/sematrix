// Which chart belongs to which table. Names are the engine catalog's (reach.test.ts checks them).
import type { Cell, ListTable } from "../../shared/rpc-types";

export type ChartKind = "slopes" | "intervals";

const INTERVAL_TABLES = new Set([
  "boot_path_coefficients",
  "boot_path_coefficients_bca",
  "plsc_boot_path_coefficients",
]);

export function chartFor(table: string, columns: string[]): ChartKind | null {
  if (table === "simple_slopes") return "slopes";
  if (INTERVAL_TABLES.has(table) && columns.includes("ci_lo")) return "intervals";
  return null;
}

/** Positions on one scale per table, 0 to 1. */
export interface Interval {
  lo: number;
  hi: number;
  zero: number;
  excludesZero: boolean;
}

/** The bars of the ci_lo..ci_hi cells of a table, drawn in the `column` (ci_hi) cell. */
export function intervalScale(table: ListTable): { column: number; rows: (Interval | null)[] } | null {
  const low = table.columns.indexOf("ci_lo");
  const high = table.columns.indexOf("ci_hi");
  if (low < 0 || high < 0) return null;
  const pairs = table.data.map((row) => {
    const lo = row[low];
    const hi = row[high];
    return typeof lo === "number" && typeof hi === "number" && Number.isFinite(lo + hi) ? { lo, hi } : null;
  });
  const ends = pairs.flatMap((pair) => (pair ? [pair.lo, pair.hi] : []));
  if (ends.length === 0) return null;
  const min = Math.min(0, ...ends);
  const span = Math.max(0, ...ends) - min || 1;
  const at = (value: number) => (value - min) / span;
  const rows = pairs.map((pair) =>
    pair ? { lo: at(pair.lo), hi: at(pair.hi), zero: at(0), excludesZero: pair.lo > 0 || pair.hi < 0 } : null,
  );
  return { column: high, rows };
}

export interface SlopeGroup {
  moderator: string;
  iv: string;
  dv: string;
  slopes: { level: number; slope: number }[];
}

/** Rows of simple_slopes (moderator, iv, dv, level, slope), one group per moderated path. */
export function slopeGroups(rows: Cell[][]): SlopeGroup[] {
  const groups = new Map<string, SlopeGroup>();
  for (const row of rows) {
    const [moderator, iv, dv] = [String(row[0]), String(row[1]), String(row[2])];
    const key = JSON.stringify([moderator, iv, dv]);
    const group = groups.get(key) ?? { moderator, iv, dv, slopes: [] };
    group.slopes.push({ level: Number(row[3]), slope: Number(row[4]) });
    groups.set(key, group);
  }
  return [...groups.values()];
}
