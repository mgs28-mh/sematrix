// State of the four steps in the top bar. The work is sequential, so the bar says where it stands.

export type StepState = "todo" | "done" | "problem" | "outdated";

export interface StepInputs {
  hasData: boolean;
  /** null = not validated: there is no model yet. */
  modelValid: boolean | null;
  resultCount: number;
  currentCount: number;
  hasDraft: boolean;
  draftStale: boolean;
}

export interface Steps {
  data: StepState;
  model: StepState;
  results: StepState;
  narrative: StepState;
}

export function stepStates(s: StepInputs): Steps {
  return {
    data: s.hasData ? "done" : "todo",
    model: s.modelValid === null ? "todo" : s.modelValid ? "done" : "problem",
    results: s.resultCount === 0 ? "todo" : s.currentCount > 0 ? "done" : "outdated",
    narrative: !s.hasDraft ? "todo" : s.draftStale ? "outdated" : "done",
  };
}
