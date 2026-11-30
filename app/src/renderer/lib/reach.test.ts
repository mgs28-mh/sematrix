// Table names used by the screen must be in the engine's catalog: a wrong name is silent, the
// chart just never appears (audit 2026-11-22, B6).
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { chartFor, slopeGroups } from "./charts";

const dir = path.resolve(__dirname, "..", "..", "..", "..", "orchestrator", "sematrix", "result", "catalog");
const catalog = new Map<string, string[]>();
for (const file of readdirSync(dir).filter((name) => name.endsWith(".json"))) {
  const tables = JSON.parse(readFileSync(path.join(dir, file), "utf8")) as {
    table: string;
    columns?: string[];
  }[];
  for (const t of tables) catalog.set(t.table, t.columns ?? []);
}

describe("charts", () => {
  it.each([
    ["simple_slopes", "slopes"],
    ["boot_path_coefficients", "intervals"],
    ["boot_path_coefficients_bca", "intervals"],
    ["plsc_boot_path_coefficients", "intervals"],
  ])("%s is a real table with a chart", (name, chart) => {
    expect(catalog.has(name)).toBe(true);
    expect(chartFor(name, catalog.get(name) ?? [])).toBe(chart);
  });

  it("draws every moderation, not only the first", () => {
    const rows = [
      ["W", "X", "Y", -1, 0.1],
      ["W", "X", "Y", 1, 0.3],
      ["Z", "X", "Y", -1, 0.2],
      ["Z", "X", "Y", 1, 0.4],
    ];
    expect(slopeGroups(rows).map((g) => g.moderator)).toEqual(["W", "Z"]);
  });
});
