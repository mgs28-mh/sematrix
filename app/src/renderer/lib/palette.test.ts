import { describe, expect, it } from "vitest";
import type { ConstructSpec } from "../../shared/rpc-types";
import { buildDiagramSvg, wrapLabel } from "./exportDiagram";
import { HUES, constructColors, hueAt } from "./palette";

describe("construct palette", () => {
  it("gives neighbours different hues and wraps after the last one", () => {
    expect(new Set(HUES).size).toBe(HUES.length);
    expect(hueAt(0)).toBe(HUES[0]);
    expect(hueAt(HUES.length)).toBe(HUES[0]);
    expect(hueAt(1)).not.toBe(hueAt(0));
  });

  it("keeps the same lightness in a theme whatever the hue", () => {
    const light = HUES.map((h) => constructColors(h, "light").fill.split(" ")[0]);
    expect(new Set(light).size).toBe(1);
    expect(constructColors(70, "dark").fill).not.toBe(constructColors(70, "light").fill);
  });
});

describe("variable labels in the exported figure", () => {
  it("wraps a label into at most two lines", () => {
    expect(wrapLabel("Kepuasan Pelanggan")).toEqual(["Kepuasan", "Pelanggan"]);
    expect(wrapLabel("Citra")).toEqual(["Citra"]);
    const long = wrapLabel("Persepsi Kemudahan Penggunaan Aplikasi Mobile Banking");
    expect(long).toHaveLength(2);
    expect(long[1]?.endsWith("…")).toBe(true);
  });

  it("draws the label only when asked", () => {
    const constructs: ConstructSpec[] = [
      { id: "KP", label: "Kepuasan Pelanggan", indicators: ["kp1"], mode: "reflective" },
    ];
    const layout = { KP: { x: 0, y: 0 } };
    expect(buildDiagramSvg(constructs, [], layout, null, [], true)).toContain(">Kepuasan<");
    const plain = buildDiagramSvg(constructs, [], layout, null, [], false);
    expect(plain).toContain(">KP<");
    expect(plain).not.toContain("Kepuasan");
  });
});
