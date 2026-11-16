import { describe, expect, it } from "vitest";
import type { AnalysisResult, ListTable, MatrixTable, TableMeta } from "../../shared/rpc-types";
import { formatPercent } from "./format";
import { along, centre, outlinePoint } from "./geometry";
import { interactionTerm, pruneModerations, toModelSpec } from "./model";
import { groupTables, toDisplay, toTsv } from "./tables";

const meta = (group: string, format = "0.000"): TableMeta => ({
  format,
  source: "seminr",
  source_fn: "test",
  title: "t",
  group,
});

const bootPaths: ListTable = {
  kind: "list",
  columns: ["from", "to", "original", "mean", "stdev", "t", "p", "ci_lo", "ci_hi"],
  data: [["COMP", "CUSL", 0.146, 0.148, 0.068, 2.15, 0.0316, 0.012, 0.28]],
  meta: meta("Final results"),
};

describe("formatPercent", () => {
  it("drops trailing zeros and keeps two decimals at most", () => {
    expect(formatPercent(0.025)).toBe("2.5%");
    expect(formatPercent(0.975)).toBe("97.5%");
    expect(formatPercent(0.05)).toBe("5%");
    expect(formatPercent(0.0005)).toBe("0.05%");
  });
});

describe("toDisplay", () => {
  it("labels bootstrap columns like SmartPLS and puts the CI bounds in the header", () => {
    const view = toDisplay(bootPaths, { alpha: 0.05, tails: 2 });
    expect(view.headers).toEqual([
      "Original sample (O)",
      "Sample mean (M)",
      "Standard deviation (STDEV)",
      "T statistics (|O/STDEV|)",
      "P values",
      "2.5%",
      "97.5%",
    ]);
    expect(view.rows[0]?.label).toBe("COMP -> CUSL");
    expect(view.rows[0]?.cells).toEqual(["0.146", "0.148", "0.068", "2.150", "0.032", "0.012", "0.280"]);
  });

  it("uses alpha itself as the lower bound for one-tailed tests", () => {
    const view = toDisplay(bootPaths, { alpha: 0.05, tails: 1 });
    expect(view.headers.slice(-2)).toEqual(["5%", "95%"]);
  });

  it("joins indicator and construct with an arrow towards the indicator", () => {
    const loadings: ListTable = {
      kind: "list",
      columns: ["indicator", "construct", "value"],
      data: [["comp_1", "COMP", 0.824]],
      meta: meta("Final results"),
    };
    const view = toDisplay(loadings, {});
    expect(view.headers).toEqual([""]);
    expect(view.rows[0]).toEqual({ label: "comp_1 <- COMP", cells: ["0.824"] });
  });

  it("shows iteration counts without decimals and empty cells for null", () => {
    const algo: ListTable = {
      kind: "list",
      columns: ["iterations", "converged", "stop_criterion"],
      data: [[7, true, 1e-7]],
      meta: meta("Algorithm", "0"),
    };
    expect(toDisplay(algo, {}).rows[0]?.cells[0]).toBe("7");

    const htmt: MatrixTable = {
      kind: "matrix",
      index: ["A", "B"],
      columns: ["A", "B"],
      data: [
        [null, null],
        [0.6421, null],
      ],
      meta: meta("Quality criteria"),
    };
    const view = toDisplay(htmt, {});
    expect(view.rows[1]).toEqual({ label: "B", cells: ["0.642", ""] });
  });

  it("copies what is on screen as TSV", () => {
    const tsv = toTsv(toDisplay(bootPaths, { alpha: 0.05, tails: 2 }));
    const [header, row] = tsv.split("\n");
    expect(header?.split("\t")[0]).toBe("");
    expect(row?.split("\t")).toHaveLength(8);
    expect(row?.startsWith("COMP -> CUSL\t0.146")).toBe(true);
  });
});

describe("descriptives", () => {
  it("uses SmartPLS labels, integer counts and the indicator as row label", () => {
    const table: ListTable = {
      kind: "list",
      columns: [
        "indicator",
        "n",
        "missing",
        "mean",
        "median",
        "min",
        "max",
        "sd",
        "excess_kurtosis",
        "skewness",
        "cvm_p",
      ],
      data: [["comp_1", 344, 0, 4.6512, 5, 1, 7, 1.4412, -0.3215, -0.2611, 0]],
      meta: meta("Descriptives"),
    };
    const view = toDisplay(table, {});
    expect(view.headers.slice(0, 3)).toEqual(["Number of observations used", "Missing", "Mean"]);
    expect(view.rows[0]?.label).toBe("comp_1");
    expect(view.rows[0]?.cells.slice(0, 3)).toEqual(["344", "0", "4.651"]);
    expect(view.headers.at(-1)).toBe("Cramér-von Mises p value");
  });
});

describe("groupTables", () => {
  it("keeps engine order and groups by report section", () => {
    const result = {
      tables: {
        path_coefficients: { ...bootPaths, meta: meta("Final results") },
        htmt: { ...bootPaths, meta: meta("Quality criteria") },
        outer_loadings: { ...bootPaths, meta: meta("Final results") },
      },
    } as unknown as AnalysisResult;
    expect(groupTables(result)).toEqual([
      { group: "Final results", tables: ["path_coefficients", "outer_loadings"] },
      { group: "Quality criteria", tables: ["htmt"] },
    ]);
  });
});

describe("geometry", () => {
  const box = { x: 0, y: 0, width: 100, height: 50 };

  it("finds the outline of an ellipse and a rectangle", () => {
    expect(centre(box)).toEqual({ x: 50, y: 25 });
    expect(outlinePoint(box, "ellipse", { x: 500, y: 25 })).toEqual({ x: 100, y: 25 });
    expect(outlinePoint(box, "rect", { x: 50, y: -500 })).toEqual({ x: 50, y: 0 });
    const corner = outlinePoint(box, "rect", { x: 150, y: 75 });
    expect(corner.x).toBeCloseTo(100);
    expect(corner.y).toBeCloseTo(50);
  });

  it("adds the gap and survives a zero-length direction", () => {
    expect(outlinePoint(box, "ellipse", { x: 500, y: 25 }, 10)).toEqual({ x: 110, y: 25 });
    expect(outlinePoint(box, "rect", { x: 50, y: 25 })).toEqual({ x: 50, y: 25 });
    expect(along({ x: 0, y: 0 }, { x: 10, y: 20 }, 0.25)).toEqual({ x: 2.5, y: 5 });
  });
});

describe("moderations", () => {
  const constructs = ["A", "B", "M"].map((id) => ({
    id,
    indicators: [`${id}1`],
    mode: "reflective" as const,
  }));
  const paths = [{ from: "A", to: "B" }];
  const m = { id: "M1", moderator: "M", path: ["A", "B"], method: "two_stage" as const };

  it("names the interaction term like the engine", () => {
    expect(interactionTerm(m)).toBe("A x M");
  });

  it("drops a moderation when its path or moderator goes away", () => {
    expect(pruneModerations([m], constructs, paths)).toEqual([m]);
    expect(pruneModerations([m], constructs, [])).toEqual([]);
    expect(pruneModerations([m], constructs.slice(0, 2), paths)).toEqual([]);
    expect(toModelSpec(constructs, paths, [m]).moderations).toEqual([m]);
  });
});

describe("mediation and simple slope tables", () => {
  it("labels rows by route and names the mediation type", () => {
    const table: ListTable = {
      kind: "list",
      columns: ["route", "from", "to", "indirect", "indirect_p", "direct", "direct_p", "type"],
      data: [["COMP -> CUSA -> CUSL", "COMP", "CUSL", 0.074, 0.03, 0.006, 0.9, "indirect_only"]],
      meta: meta("Bootstrapping - Final results"),
    };
    const view = toDisplay(table, {});
    expect(view.rows[0]?.label).toBe("COMP -> CUSA -> CUSL");
    expect(view.headers[0]).toBe("Specific indirect effect");
    expect(view.rows[0]?.cells.at(-1)).toBe("Indirect-only (full mediation)");
    const hyp: ListTable = {
      kind: "list",
      columns: [
        "hypothesis",
        "relation",
        "type",
        "direction",
        "original",
        "stdev",
        "t",
        "p",
        "ci_lo",
        "ci_hi",
        "decision",
      ],
      data: [
        ["H1", "COMP -> CUSL", "direct", "positive", 0.006, 0.07, 0.09, 0.93, -0.12, 0.14, "not_supported"],
      ],
      meta: meta("Bootstrapping - Final results"),
    };
    const hv = toDisplay(hyp, { alpha: 0.05, tails: 2 });
    expect(hv.rows[0]?.label).toBe("H1: COMP -> CUSL");
    expect(hv.rows[0]?.cells.slice(0, 2)).toEqual(["Direct", "Positive"]);
    expect(hv.rows[0]?.cells.at(-1)).toBe("Not supported");
  });

  it("shows moderator levels", () => {
    const table: ListTable = {
      kind: "list",
      columns: ["moderator", "iv", "dv", "level", "slope"],
      data: [["SC", "CUSA", "CUSL", -1, 0.538]],
      meta: meta("Final results"),
    };
    const view = toDisplay(table, {});
    expect(view.rows[0]).toEqual({ label: "SC: CUSA -> CUSL", cells: ["-1 SD", "0.538"] });
  });
});
