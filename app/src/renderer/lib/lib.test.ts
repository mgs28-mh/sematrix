import { describe, expect, it } from "vitest";
import type { AnalysisResult, ConstructSpec, DatasetColumn } from "../../shared/rpc-types";
import { buildDiagramSvg, svgDataUrl } from "./exportDiagram";
import { decimalsOf, formatCell, formatDuration, formatNumber } from "./format";
import {
  CONSTRUCT_W,
  INDICATOR_W,
  alignedLayout,
  autoLayout,
  depths,
  indicatorKey,
  indicatorPositions,
  indicatorSide,
  nextFreePosition,
  placeIndicators,
} from "./layout";
import { autoGroup, uniqueId, usedIndicators } from "./model";
import { buildOverlay, pathKey } from "./overlay";

const numeric = (name: string): DatasetColumn => ({ name, type: "numeric", missing: 0 });

describe("format", () => {
  it("shows three decimals with a decimal point, like SmartPLS", () => {
    expect(formatNumber(0.50449)).toBe("0.504");
    expect(formatNumber(0.0004)).toBe("0.000");
    expect(formatNumber(-0.0004)).toBe("0.000");
    expect(formatNumber(-0.0714)).toBe("-0.071");
    expect(formatNumber(11.96)).toBe("11.960");
    expect(formatNumber(Number.NaN)).toBe("");
  });

  it("reads the number of decimals from the catalog pattern", () => {
    expect(decimalsOf("0.000")).toBe(3);
    expect(decimalsOf("0")).toBe(0);
    expect(decimalsOf(undefined)).toBe(3);
  });

  it("formats cells by type", () => {
    expect(formatCell(null)).toBe("");
    expect(formatCell("COMP")).toBe("COMP");
    expect(formatCell(true)).toBe("✓");
    expect(formatCell(4, "0")).toBe("4");
    expect(formatCell(1e-7, "0")).toBe("1e-7");
    expect(formatCell(0.2916, "0.000")).toBe("0.292");
    expect(formatCell(0.2916, "0.000", 2)).toBe("0.29");
  });

  it("formats durations", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(75.4)).toBe("1:15");
  });
});

describe("canvas layout", () => {
  const constructs: ConstructSpec[] = [
    { id: "A", indicators: ["a1", "a2", "a3"], mode: "reflective" },
    { id: "B", indicators: ["b1", "b2"], mode: "formative" },
    { id: "M", indicators: ["m1"], mode: "single_item" },
    { id: "Y", indicators: ["y1", "y2"], mode: "reflective" },
  ];
  const paths = [
    { from: "A", to: "M" },
    { from: "B", to: "M" },
    { from: "M", to: "Y" },
    { from: "A", to: "Y" },
  ];

  it("orders constructs left to right by causal depth", () => {
    expect(Object.fromEntries(depths(constructs, paths))).toEqual({ A: 0, B: 0, M: 1, Y: 2 });
    const layout = autoLayout(constructs, paths);
    expect(layout.A?.x).toBe(layout.B?.x);
    expect(layout.A?.x).toBeLessThan(layout.M?.x ?? 0);
    expect(layout.M?.x).toBeLessThan(layout.Y?.x ?? 0);
    expect(layout.A?.y).not.toBe(layout.B?.y);
  });

  it("does not hang on a cycle", () => {
    const cyclic = [...paths, { from: "Y", to: "A" }];
    expect(depths(constructs, cyclic).size).toBe(4);
    expect(Object.keys(autoLayout(constructs, cyclic))).toHaveLength(4);
  });

  it("puts indicators on the outer side", () => {
    expect(indicatorSide("A", paths)).toBe("left");
    expect(indicatorSide("M", paths)).toBe("top");
    expect(indicatorSide("Y", paths)).toBe("right");
    const left = indicatorPositions(3, { x: 300, y: 200 }, "left");
    expect(left).toHaveLength(3);
    expect(left.every((p) => p.x + INDICATOR_W < 300)).toBe(true);
    const top = indicatorPositions(2, { x: 300, y: 200 }, "top");
    expect(top.every((p) => p.y < 200)).toBe(true);
    const right = indicatorPositions(2, { x: 300, y: 200 }, "right");
    expect(right.every((p) => p.x > 300 + CONSTRUCT_W)).toBe(true);
  });

  it("keeps a dragged indicator at its offset from the construct", () => {
    const a = constructs[0] as ConstructSpec;
    const layout = { A: { x: 300, y: 200 }, [indicatorKey("A", "a2")]: { x: 10, y: 150 } };
    const auto = indicatorPositions(3, { x: 300, y: 200 }, "left");
    const placed = placeIndicators([a], paths, layout).get("A") ?? [];
    expect(placed[0]).toEqual(auto[0]);
    expect(placed[1]).toEqual({ x: 310, y: 350 });
    const moved = placeIndicators([a], paths, { ...layout, A: { x: 400, y: 100 } }).get("A") ?? [];
    expect(moved[1]).toEqual({ x: 410, y: 250 });
    // K9: a construct on the left side sends the indicators to the next free side (top).
    const crowded = { A: { x: 300, y: 200 }, B: { x: 100, y: 200 } };
    const b = constructs[1] as ConstructSpec;
    const spots = placeIndicators([a, b], paths, crowded).get("A") ?? [];
    expect(spots.every((p) => p.y + 26 < 200)).toBe(true);
    // An offset is not a construct: it does not decide where a new construct goes.
    expect(nextFreePosition({ A: { x: 300, y: 200 }, [indicatorKey("A", "a2")]: { x: 0, y: 900 } }).y).toBe(
      200 + 72 + 90,
    );
  });
});

describe("canvas overlay", () => {
  const constructs: ConstructSpec[] = [
    { id: "X", indicators: ["x1", "x2"], mode: "formative" },
    { id: "Y", indicators: ["y1", "y2"], mode: "reflective" },
  ];
  const meta = { format: "0.000", source: "seminr", source_fn: "", title: "", group: "" };
  const base = {
    app_version: "0",
    r_version: "4",
    r_packages: {},
    settings: {},
    seed: null,
    converged: true,
    iterations: 3,
    n: 10,
    n_original: 10,
    cells_replaced: 0,
    run_info: {},
    warnings: [],
  };
  const algorithm: AnalysisResult = {
    ...base,
    result_id: "r1",
    kind: "pls.run",
    tables: {
      path_coefficients: { kind: "list", columns: ["from", "to", "value"], data: [["X", "Y", 0.5]], meta },
      outer_loadings: {
        kind: "list",
        columns: ["indicator", "construct", "value"],
        meta,
        data: [
          ["x1", "X", 0.9],
          ["x2", "X", 0.8],
          ["y1", "Y", 0.7],
          ["y2", "Y", 0.6],
        ],
      },
      outer_weights: {
        kind: "list",
        columns: ["indicator", "construct", "value"],
        meta,
        data: [
          ["x1", "X", 0.55],
          ["x2", "X", 0.45],
          ["y1", "Y", 0.4],
          ["y2", "Y", 0.3],
        ],
      },
      r_squared: { kind: "list", columns: ["construct", "r2", "r2_adj"], data: [["Y", 0.25, 0.2]], meta },
    },
  };
  const bootstrap: AnalysisResult = {
    ...base,
    result_id: "r2",
    kind: "pls.bootstrap",
    tables: {
      boot_path_coefficients: {
        kind: "list",
        meta,
        columns: ["from", "to", "original", "mean", "stdev", "t", "p", "ci_lo", "ci_hi"],
        data: [["X", "Y", 0.5, 0.51, 0.1, 5, 0.001, 0.3, 0.7]],
      },
    },
  };

  it("uses weights for formative and loadings for reflective constructs", () => {
    const overlay = buildOverlay([algorithm], () => true, constructs);
    expect(overlay.outer.get("x1")).toBe(0.55);
    expect(overlay.outer.get("y1")).toBe(0.7);
    expect(overlay.r2.get("Y")).toBe(0.25);
    expect(overlay.paths.get(pathKey("X", "Y"))).toEqual({ value: 0.5, p: null });
  });

  it("adds bootstrap p values and ignores results of an older model", () => {
    const both = buildOverlay([bootstrap, algorithm], () => true, constructs);
    expect(both.paths.get(pathKey("X", "Y"))).toEqual({ value: 0.5, p: 0.001 });
    const stale = buildOverlay([bootstrap, algorithm], () => false, constructs);
    expect(stale.source).toBeNull();
    expect(stale.paths.size).toBe(0);
    const onlyBoot = buildOverlay([bootstrap, algorithm], (id) => id === "r2", constructs);
    expect(onlyBoot.paths.get(pathKey("X", "Y"))).toEqual({ value: 0.5, p: 0.001 });
    expect(onlyBoot.r2.size).toBe(0);
  });

  it("draws standardized CB-SEM estimates when there is no PLS result", () => {
    const cb: AnalysisResult = {
      ...base,
      result_id: "r3",
      kind: "cb.run",
      tables: {
        cb_paths: {
          kind: "list",
          meta,
          columns: ["from", "to", "est", "se", "z", "p", "std_all", "ci_lo", "ci_hi"],
          data: [["X", "Y", 0.8, 0.1, 8, 0.002, 0.6, 0.6, 1]],
        },
        cb_loadings: {
          kind: "list",
          meta,
          columns: ["indicator", "construct", "est", "se", "z", "p", "std_all", "ci_lo", "ci_hi"],
          data: [["y1", "Y", 1, null, null, null, 0.75, null, null]],
        },
        cb_r2: { kind: "list", meta, columns: ["construct", "r2"], data: [["Y", 0.36]] },
      },
    };
    const overlay = buildOverlay([cb], () => true, constructs);
    expect(overlay.source).toBe("cb.run");
    expect(overlay.paths.get(pathKey("X", "Y"))).toEqual({ value: 0.6, p: 0.002 });
    expect(overlay.outer.get("y1")).toBe(0.75);
    expect(overlay.r2.get("Y")).toBe(0.36);
    expect(buildOverlay([cb, algorithm], () => true, constructs).source).toBe("pls.run");
    const lisrel: AnalysisResult = {
      ...cb,
      settings: { lisrel: true },
      tables: {
        cb_paths: {
          kind: "list",
          meta,
          columns: ["from", "to", "p", "std_all", "std_lv"],
          data: [["X", "Y", 0.002, 0.6, 0.48]],
        },
        cb_loadings: {
          kind: "list",
          meta,
          columns: ["indicator", "std_all", "std_lv"],
          data: [["y1", 0.75, 0.93]],
        },
      },
    };
    const drawn = buildOverlay([lisrel], () => true, constructs);
    expect(drawn.paths.get(pathKey("X", "Y"))).toEqual({ value: 0.48, p: 0.002 });
    expect(drawn.outer.get("y1")).toBe(0.93);
  });
});

describe("model helpers", () => {
  it("groups numbered indicators by prefix", () => {
    const columns = ["comp_1", "comp_2", "comp_3", "KP1", "KP2", "cusa", "usia", "X 1", "X 2"].map(numeric);
    columns.push({ name: "nama_1", type: "text", missing: 0 }, { name: "nama_2", type: "text", missing: 0 });
    expect(autoGroup(columns)).toEqual([
      { id: "COMP", indicators: ["comp_1", "comp_2", "comp_3"], mode: "reflective" },
      { id: "KP", indicators: ["KP1", "KP2"], mode: "reflective" },
      { id: "X", indicators: ["X 1", "X 2"], mode: "reflective" },
    ]);
  });

  it("keeps construct ids unique", () => {
    const constructs = autoGroup(["a1", "a2"].map(numeric));
    expect(uniqueId("A", constructs)).toBe("A2");
    expect(uniqueId("B", constructs)).toBe("B");
    expect(uniqueId("  ", constructs)).toBe("K");
    expect([...usedIndicators(constructs)]).toEqual(["a1", "a2"]);
  });
});

describe("diagram svg export", () => {
  it("renders constructs, indicators, paths, and overlay values", () => {
    const constructs: ConstructSpec[] = [
      { id: "X", indicators: ["x1"], mode: "single_item" },
      { id: "Y", indicators: ["y1"], mode: "single_item" },
    ];
    const paths = [{ from: "X", to: "Y" }];
    const layout = autoLayout(constructs, paths);
    const svg = buildDiagramSvg(constructs, paths, layout, {
      alpha: 0.05,
      paths: new Map([[pathKey("X", "Y"), { value: 0.504, p: 0.001 }]]),
      outer: new Map([
        ["x1", 1.0],
        ["y1", 1.0],
      ]),
      r2: new Map([["Y", 0.254]]),
      source: "both",
    });
    expect(svg).toContain("<svg");
    expect(svg).toContain("0.504 (0.001)");
    expect(svg).toContain("R² 0.254");
    expect(svg).toContain("x1");
  });

  it("loads the SVG for PNG as a data: URL, which the packaged CSP allows", () => {
    const url = svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg"><text>R² & #1</text></svg>');
    expect(url.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    expect(decodeURIComponent(url.split(",")[1] ?? "")).toContain("R² & #1");
  });
});

describe("alignedLayout (Ratakan)", () => {
  const layout = { A: { x: 10, y: 40 }, B: { x: 100, y: 0 }, C: { x: 40, y: 200 }, D: { x: 999, y: 999 } };

  it("lines up only the selected constructs", () => {
    const left = alignedLayout(layout, ["A", "B", "C"], "left");
    expect([left.A?.x, left.B?.x, left.C?.x]).toEqual([10, 10, 10]);
    expect(left.D).toEqual(layout.D);
    expect(left.B?.y).toBe(0);
  });

  it("centres between the outermost ones", () => {
    const middle = alignedLayout(layout, ["A", "B", "C"], "middle");
    expect([middle.A?.y, middle.B?.y, middle.C?.y]).toEqual([100, 100, 100]);
  });

  it("spaces three or more evenly and keeps their order", () => {
    const spaced = alignedLayout(layout, ["A", "B", "C"], "distribute-v");
    expect([spaced.B?.y, spaced.A?.y, spaced.C?.y]).toEqual([0, 100, 200]);
  });

  it("does nothing with fewer constructs than the action needs", () => {
    expect(alignedLayout(layout, ["A"], "left")).toBe(layout);
    expect(alignedLayout(layout, ["A", "B"], "distribute-h")).toBe(layout);
  });
});
