// Which chart belongs to which table. Names are the engine catalog's (reach.test.ts checks them).
import type { Cell } from "../../shared/rpc-types";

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
