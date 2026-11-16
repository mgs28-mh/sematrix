// The translation files must not repeat a section (JSON.parse keeps only the last one, which
// silently dropped project.open / project.save once) and must have the same keys in ID and EN.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (lang: string) =>
  readFileSync(fileURLToPath(new URL(`./${lang}.json`, import.meta.url)), "utf8");

function topLevelKeys(raw: string): string[] {
  return [...raw.matchAll(/^ {2}"([^"]+)":/gm)].map((m) => m[1] ?? "");
}

function flatKeys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([k, v]) => flatKeys(v, prefix ? `${prefix}.${k}` : k));
}

describe("i18n files", () => {
  for (const lang of ["id", "en"]) {
    it(`${lang}.json has no repeated section`, () => {
      const keys = topLevelKeys(read(lang));
      expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
    });
  }

  it("id and en have the same keys", () => {
    const id = flatKeys(JSON.parse(read("id"))).sort();
    const en = flatKeys(JSON.parse(read("en"))).sort();
    expect(en).toEqual(id);
  });
});
