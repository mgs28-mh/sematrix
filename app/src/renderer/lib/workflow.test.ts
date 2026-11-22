// Score card, workflow steps and traced numbers after an edit (audit 2026-11-22, U2, U4, U5, U10).
import { describe, expect, it } from "vitest";
import type { AnalysisResult, InterpretResult, NarrativeSpan } from "../../shared/rpc-types";
import { buildScorecard } from "./scorecard";
import { shiftSpans } from "./spans";
import { stepStates } from "./steps";

const run = {
  result_id: "r1",
  kind: "pls.run",
  constructs: [
    { id: "COMP", mode: "reflective" },
    { id: "QUAL", mode: "formative" },
  ],
  tables: {
    outer_loadings: {
      kind: "list",
      columns: ["indicator", "construct", "value"],
      data: [
        ["c1", "COMP", 0.9],
        ["c2", "COMP", 0.3],
      ],
    },
    reliability: {
      kind: "list",
      columns: ["construct", "alpha", "rho_a", "rho_c", "ave"],
      data: [["COMP", 0.8, 0.8, 0.85, 0.6]],
    },
    vif_outer: { kind: "list", columns: ["indicator", "construct", "vif"], data: [["q1", "QUAL", 3.4]] },
    r_squared: { kind: "list", columns: ["construct", "r2"], data: [["COMP", 0.1]] },
  },
} as unknown as AnalysisResult;

const finding = (rule_id: string, row: number, col: number, status: string, descriptive = false) => ({
  rule_id,
  row,
  col,
  status,
  descriptive,
  key: "k",
  column: "c",
  value: 1,
  threshold: "",
  source: "",
});

const interpreted = {
  r1: {
    profile: "hair2022",
    summary: { pass: 0, warn: 0, fail: 0 },
    tables: {
      outer_loadings: [
        finding("pls.outer_loading", 0, 2, "pass"),
        finding("pls.outer_loading", 1, 2, "fail"),
      ],
      reliability: [finding("pls.ave", 0, 4, "pass")],
      vif_outer: [finding("pls.vif_outer", 0, 2, "warn")],
      r_squared: [finding("pls.r_squared", 0, 1, "fail", true)],
    },
  },
} as unknown as Record<string, InterpretResult>;

describe("score card", () => {
  const card = buildScorecard([run], interpreted);

  it("shows the worst status per construct and criterion", () => {
    const comp = card.rows.find((r) => r.construct === "COMP");
    expect(comp?.cells.loading?.status).toBe("fail");
    expect(comp?.cells.ave?.status).toBe("pass");
    expect(card.rows.find((r) => r.construct === "QUAL")?.cells.vif?.status).toBe("warn");
  });

  it("lists the problems worst first, each with its cell", () => {
    expect(card.issues.map((i) => [i.status, i.table, i.row, i.col])).toEqual([
      ["fail", "outer_loadings", 1, 2],
      ["warn", "vif_outer", 0, 2],
    ]);
  });

  it("does not count descriptive rules", () => {
    expect(card.counts).toEqual({ pass: 2, warn: 1, fail: 1 });
  });
});

describe("workflow steps", () => {
  const base = {
    hasData: true,
    modelValid: true,
    resultCount: 2,
    currentCount: 2,
    hasDraft: true,
    draftStale: false,
  };

  it("all done", () => {
    expect(stepStates(base)).toEqual({ data: "done", model: "done", results: "done", narrative: "done" });
  });

  it("outdated results and draft", () => {
    expect(stepStates({ ...base, currentCount: 0, draftStale: true })).toMatchObject({
      results: "outdated",
      narrative: "outdated",
    });
  });

  it("nothing yet", () => {
    expect(
      stepStates({
        hasData: false,
        modelValid: null,
        resultCount: 0,
        currentCount: 0,
        hasDraft: false,
        draftStale: false,
      }),
    ).toEqual({ data: "todo", model: "todo", results: "todo", narrative: "todo" });
  });

  it("invalid model", () => {
    expect(stepStates({ ...base, modelValid: false }).model).toBe("problem");
  });
});

describe("traced numbers after an edit", () => {
  const text = "AVE 0,681 dan R2 0,562.";
  const span = (word: string) =>
    ({ start: text.indexOf(word), end: text.indexOf(word) + word.length }) as NarrativeSpan;
  const spans = [span("0,681"), span("0,562")];
  const shown = (next: string) =>
    (shiftSpans(text, next, spans) ?? []).map((s) => next.slice(s.start, s.end));

  it("keeps numbers before and after the edit", () => {
    expect(shown("AVE 0,681 serta R2 0,562.")).toEqual(["0,681", "0,562"]);
    expect(shown("Nilai AVE 0,681 dan R2 0,562.")).toEqual(["0,681", "0,562"]);
  });

  it("drops the number that was edited", () => {
    expect(shown("AVE 0,700 dan R2 0,562.")).toEqual(["0,562"]);
  });

  it("drops a number that grew by a digit", () => {
    expect(shown("AVE 0,6819 dan R2 0,562.")).toEqual(["0,562"]);
    expect(shown("AVE 10,681 dan R2 0,562.")).toEqual(["0,562"]);
  });
});

describe("score card ties", () => {
  it("shows the lowest loading when all pass", () => {
    const tied = {
      r1: {
        ...interpreted.r1,
        tables: {
          outer_loadings: [0.9, 0.82].map((value, row) => ({
            ...finding("pls.outer_loading", row, 2, "pass"),
            value,
          })),
        },
      },
    } as unknown as Record<string, InterpretResult>;
    expect(buildScorecard([run], tied).rows[0]?.cells.loading?.finding.value).toBe(0.82);
  });
});
