// Found by the review of W4/W5 (ADR-055): what is sent, and when a result stops being current.
import { describe, expect, it } from "vitest";
import type { AnalysisResult, ConstructSpec, ModelVariant } from "../../shared/rpc-types";
import { hasWrongNumbers, isCurrent } from "./currency";
import { variantModel } from "./model";
import { cbSettings, partialChoices } from "./runSettings";
import { spreadLabels } from "./labels";
import { toDisplay } from "./tables";

const X: ConstructSpec = { id: "X", indicators: ["x1", "x2", "x3"], mode: "reflective" };
const Y: ConstructSpec = { id: "Y", indicators: ["y1", "y2"], mode: "reflective" };
const paths = [{ from: "X", to: "Y" }];
const other: ModelVariant = {
  id: "v2",
  name: "Model 2",
  constructs: [X, Y],
  paths,
  covariances: [{ a: "x1", b: "x2" }],
  layout: {},
};

const result = (kind: string, inputs: object) =>
  ({
    result_id: "r",
    kind,
    numbers_revision: 1,
    inputs: { dataset_id: "d", ...inputs },
  }) as unknown as AnalysisResult;
const open = {
  dataset: { dataset_id: "d" },
  constructs: [X, Y],
  paths,
  moderations: [],
  hypotheses: [],
};

describe("the compared model", () => {
  it("keeps the freed covariances of the variant", () => {
    expect(variantModel(other).covariances).toEqual([{ a: "x1", b: "x2" }]);
  });

  it("makes the comparison stale once the compared variant changes or is gone", () => {
    const run = result("cb.compare", { model: { constructs: [X, Y], paths }, model2: variantModel(other) });
    const active = { ...other, id: "v1", covariances: [] };
    const scope = { ...open, activeVariant: "v1" };
    expect(isCurrent(run, { ...scope, variants: [active, other] })).toBe(true);
    expect(isCurrent(run, { ...scope, variants: [active, { ...other, covariances: [] }] })).toBe(false);
    expect(isCurrent(run, { ...scope, variants: [active] })).toBe(false);
  });
});

describe("results saved before the fixed numbers", () => {
  const old = (kind: string, settings: object = {}, model: object = { constructs: [X] }) =>
    ({ kind, settings, inputs: { model } }) as unknown as AnalysisResult;

  it("are outdated only where the numbers were wrong", () => {
    expect(hasWrongNumbers(old("pls.redundancy"))).toBe(true);
    expect(hasWrongNumbers(old("cb.invariance"))).toBe(true);
    expect(hasWrongNumbers(old("pls.predict"))).toBe(true);
    expect(hasWrongNumbers(old("data.describe"))).toBe(true);
    expect(hasWrongNumbers(old("cb.run", { estimator: "MLR" }))).toBe(true);
    expect(hasWrongNumbers(old("cb.run", { estimator: "ML" }))).toBe(false);
    expect(hasWrongNumbers(old("pls.run"))).toBe(false);
    expect(hasWrongNumbers({ ...old("pls.redundancy"), numbers_revision: 1 } as AnalysisResult)).toBe(false);
  });
});

describe("demographics", () => {
  it("tells none chosen apart from the default text columns", () => {
    expect(isCurrent(result("data.describe", {}), { ...open, demographics: null })).toBe(true);
    expect(isCurrent(result("data.describe", {}), { ...open, demographics: [] })).toBe(false);
    const none = result("data.describe", { demographics: [] });
    expect(isCurrent(none, { ...open, demographics: [] })).toBe(true);
    expect(isCurrent(none, { ...open, demographics: null })).toBe(false);
  });
});

describe("CB settings", () => {
  const form = {
    estimator: "ML",
    missing: "fiml",
    mimic: "lavaan",
    information: "default",
    stdLv: false,
    lisrel: false,
    ordered: false,
    bootstrapCi: false,
    bollen: false,
    bootCiType: "perc",
    nboot: 2000,
    seed: 1234,
  } as const;

  it("sends the missing method that the select shows", () => {
    // "pairwise" stayed behind after switching back to ML: FIML on screen, listwise in the run.
    expect(cbSettings({ ...form, missing: "pairwise" }, true).missing).toBe("fiml");
    expect(cbSettings({ ...form, estimator: "MLM" }, true).missing).toBe("listwise");
    expect(cbSettings({ ...form, estimator: "GLS", missing: "pairwise" }, true).missing).toBe("pairwise");
  });

  it("is ordinal only where lavaan can be and forwards information", () => {
    expect(cbSettings({ ...form, estimator: "WLSMV" }, true).ordered).toBe(true);
    expect(cbSettings({ ...form, estimator: "ULS", ordered: true }, true).ordered).toBe(true);
    expect(cbSettings({ ...form, estimator: "DWLS", ordered: true }, true).ordered).toBe(true);
    expect(cbSettings({ ...form, estimator: "DWLS", ordered: false }, true).ordered).toBe(false);
    expect(cbSettings({ ...form, estimator: "ML", ordered: true }, true).ordered).toBe(false);
    expect(cbSettings({ ...form, information: "expected" }, true).information).toBe("expected");
    expect(cbSettings({ ...form, information: "observed" }, true).information).toBe("observed");
  });

  it("sends LISREL's likelihood and listwise only with ML, and never std.lv with it", () => {
    const lisrel = cbSettings({ ...form, lisrel: true, stdLv: true }, true);
    expect(lisrel).toMatchObject({ lisrel: true, likelihood: "wishart", missing: "listwise", std_lv: false });
    const mlr = cbSettings({ ...form, estimator: "MLR", lisrel: true }, true);
    expect(mlr).toMatchObject({ lisrel: true, likelihood: "normal", missing: "fiml" });
    expect(cbSettings(form, true)).toMatchObject({ lisrel: false, likelihood: "normal" });
  });

  it("offers only parameters that can be freed", () => {
    expect(partialChoices([X], false, false)).toEqual(["X =~ x2", "X =~ x3", "x1 ~ 1", "x2 ~ 1", "x3 ~ 1"]);
    expect(partialChoices([X], true, true)).toEqual(["X =~ x1", "X =~ x2", "X =~ x3"]);
  });
});

describe("the fit table of the manuscript", () => {
  const fit = {
    kind: "list",
    columns: ["measure", "value"],
    data: [
      ["chisq", 103.406],
      ["df", 30],
      ["pvalue", 0.0000001],
    ],
    meta: { format: "0.000" },
  } as unknown as Parameters<typeof toDisplay>[0];

  it("prints df whole, AMOS names, and APA p values only in the manuscript", () => {
    const manuscript = toDisplay(fit, {}, true).rows;
    expect(manuscript.map((r) => [r.label, r.cells[0]])).toEqual([
      ["CMIN", "103.406"],
      ["DF", "30"],
      ["P", "< 0.001"],
    ]);
    expect(toDisplay(fit, {}).rows[2]?.cells[0]).toBe("0.000");
  });
});

describe("labels on the canvas", () => {
  const overlaps = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.abs(a.x - b.x) < 40 && Math.abs(a.y - b.y) < 16;

  it("separates labels of crossing lines, each on its own line", () => {
    const lines = [0, 1, 2].map((i) => ({
      id: `l${i}`,
      start: { x: 0, y: i * 100 },
      end: { x: 400, y: 200 - i * 100 },
      width: 40,
      height: 16,
      at: 0.5,
    }));
    const placed = spreadLabels(lines);
    const points = lines.map((line) => {
      const at = placed.get(line.id) ?? line.at;
      return {
        x: line.start.x + (line.end.x - line.start.x) * at,
        y: line.start.y + (line.end.y - line.start.y) * at,
      };
    });
    for (const [i, a] of points.entries())
      for (const b of points.slice(i + 1)) expect(overlaps(a, b)).toBe(false);
    expect(placed.get("l0")).toBe(0.5);
  });
});
