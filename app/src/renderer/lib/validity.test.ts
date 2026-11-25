import { describe, expect, it } from "vitest";
import { blocker } from "../features/run/analyses";
import { blockingIssue, verdict } from "./validity";

const plsIssue = { code: "MODEL_NO_PATHS", message: "no paths" };
const cfa = { valid: false, errors: [plsIssue], cb_valid: true, cb_errors: [] };

describe("model check for PLS and CB-SEM (K8)", () => {
  it("does not call a CFA broken", () => {
    expect(verdict(cfa)).toEqual({ usable: true, cbOnly: true, issue: plsIssue });
    expect(verdict({ valid: true, errors: [], cb_valid: true, cb_errors: [] })?.cbOnly).toBe(false);
    // An engine that only checked PLS.
    expect(verdict({ valid: false, errors: [plsIssue] })?.usable).toBe(false);
  });

  it("blocks each paradigm on its own rules", () => {
    expect(blockingIssue(cfa, true)).toBeNull();
    expect(blockingIssue(cfa, false)).toEqual(plsIssue);
    const context = {
      hasData: true,
      busy: false,
      engineReady: true,
      constructs: [{ id: "F", indicators: ["x1", "x2", "x3"], mode: "reflective" as const }],
      moderations: [],
      valid: false,
      cbValid: true,
      variantCount: 1,
    };
    expect(blocker("cb.run", context)).toBeNull();
    expect(blocker("pls.run", context)).toBe("run.need_model");
    expect(blocker("cb.run", { ...context, cbValid: false })).toBe("run.need_model");
  });
});

describe("table titles explain their term (W5.7)", async () => {
  const { TERMS, termOfTable } = await import("./glossary");
  it("maps PLS, PLSc, bootstrap and CB tables to a glossary term", () => {
    expect(termOfTable("outer_loadings")).toBe("loading");
    expect(termOfTable("plsc_boot_path_coefficients_bca")).toBe("path");
    expect(termOfTable("cb_fit_measures")).toBe("cfi");
    expect(termOfTable("lv_scores")).toBeNull();
    // every mapped term is in the glossary
    for (const name of ["cb_mi", "mga_group_paths", "cvpat_comparison", "micom_step2"]) {
      expect(TERMS).toContain(termOfTable(name));
    }
  });
});
