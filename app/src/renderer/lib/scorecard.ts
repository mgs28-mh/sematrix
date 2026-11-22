// "Does my model pass?": the engine's findings (interpret.evaluate) arranged per construct and
// criterion. Nothing is evaluated here.
import type { AnalysisResult, InterpretFinding, InterpretResult } from "../../shared/rpc-types";

export type Criterion = "loading" | "alpha" | "rho_a" | "rho_c" | "ave" | "htmt" | "vif";
export const CRITERIA: Criterion[] = ["loading", "alpha", "rho_a", "rho_c", "ave", "htmt", "vif"];

const CRITERION_OF: Record<string, Criterion> = {
  "pls.outer_loading": "loading",
  "cb.loading": "loading",
  "pls.alpha": "alpha",
  "pls.rho_a": "rho_a",
  "pls.rho_c": "rho_c",
  "cb.cr": "rho_c",
  "pls.ave": "ave",
  "cb.ave": "ave",
  "pls.htmt": "htmt",
  "cb.htmt": "htmt",
  "pls.vif_outer": "vif",
};

export type Family = "pls" | "plsc" | "cb";
export type Status = "pass" | "warn" | "fail";

export interface Issue {
  status: Status;
  resultId: string;
  table: string;
  row: number;
  col: number;
  finding: InterpretFinding;
}

export interface ScoreRow {
  family: Family;
  construct: string;
  mode: string;
  /** The worst finding of each criterion. */
  cells: Partial<Record<Criterion, Issue>>;
}

export interface Scorecard {
  rows: ScoreRow[];
  issues: Issue[];
  counts: Record<Status, number>;
}

const SEVERITY: Record<Status, number> = { pass: 0, warn: 1, fail: 2 };

/** Worse verdict first; on the same verdict the value nearer to failing. */
function isWorse(criterion: Criterion, next: Issue, shown: Issue | undefined): boolean {
  if (!shown) return true;
  if (next.status !== shown.status) return SEVERITY[next.status] > SEVERITY[shown.status];
  const lowIsWorse = criterion !== "htmt" && criterion !== "vif";
  return lowIsWorse ? next.finding.value < shown.finding.value : next.finding.value > shown.finding.value;
}

function familyOf(kind: string): Family {
  if (kind.startsWith("cb.")) return "cb";
  return kind.startsWith("pls.plsc") ? "plsc" : "pls";
}

/** The construct(s) a finding is about; an HTMT cell is about both. */
function constructsOf(result: AnalysisResult, table: string, finding: InterpretFinding): string[] {
  const found = result.tables[table];
  if (!found) return [];
  if (found.kind === "matrix") {
    return [found.index[finding.row], found.columns[finding.col]].filter(
      (name): name is string => typeof name === "string",
    );
  }
  const at = found.columns.indexOf("construct");
  const value = found.data[finding.row]?.[at];
  return at >= 0 && typeof value === "string" ? [value] : [];
}

/** `results`: the current ones, one per kind (lib/currency.ts). */
export function buildScorecard(
  results: AnalysisResult[],
  interpretations: Record<string, InterpretResult>,
): Scorecard {
  const rows = new Map<string, ScoreRow>();
  const issues: Issue[] = [];
  const counts: Record<Status, number> = { pass: 0, warn: 0, fail: 0 };

  for (const result of results) {
    const interpreted = interpretations[result.result_id];
    if (!interpreted) continue;
    const family = familyOf(result.kind);
    const modes = new Map((result.constructs ?? []).map((c) => [c.id, c.mode as string]));
    for (const [table, findings] of Object.entries(interpreted.tables)) {
      for (const finding of findings) {
        if (finding.descriptive) continue;
        const status = finding.status as Status;
        const issue = {
          status,
          resultId: result.result_id,
          table,
          row: finding.row,
          col: finding.col,
          finding,
        };
        counts[status] += 1;
        if (status !== "pass") issues.push(issue);

        const criterion = CRITERION_OF[finding.rule_id];
        if (!criterion) continue;
        for (const construct of constructsOf(result, table, finding)) {
          // A single indicator is not collinear with anything.
          if (criterion === "vif" && modes.get(construct) === "single_item") continue;
          const key = JSON.stringify([family, construct]);
          const row = rows.get(key) ?? {
            family,
            construct,
            mode: modes.get(construct) ?? "reflective",
            cells: {},
          };
          if (isWorse(criterion, issue, row.cells[criterion])) row.cells[criterion] = issue;
          rows.set(key, row);
        }
      }
    }
  }
  issues.sort((a, b) => SEVERITY[b.status] - SEVERITY[a.status]);
  return { rows: [...rows.values()], issues, counts };
}
