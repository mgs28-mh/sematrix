// Names of the analyses, the same in both UI languages (ADR-012).
import type { JobKind } from "../../shared/rpc-types";

export const KIND_NAME: Record<JobKind, string> = {
  "pls.run": "PLS Algorithm",
  "pls.bootstrap": "Bootstrapping",
  "pls.predict": "PLSpredict",
  "pls.plsc": "PLSc Algorithm",
  "pls.plsc_bootstrap": "PLSc Bootstrapping",
  "pls.mga": "MGA & MICOM",
  "pls.redundancy": "Redundancy Analysis",
  "pls.cvpat": "CVPAT",
  "cb.run": "CB-SEM (lavaan)",
  "cb.invariance": "CB Invariance",
  "cb.compare": "CB Compare (LRT)",
  "data.describe": "Descriptives",
};
