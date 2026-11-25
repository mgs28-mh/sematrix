// What the model check says, for PLS-SEM and CB-SEM separately (K8). The engine applies the
// rules; this only reads its answer.
import type { ValidationIssue, ValidationReport } from "../../shared/rpc-types";

export interface Verdict {
  /** Some analysis can run: the PLS rules or the CB-SEM rules pass. */
  usable: boolean;
  /** Only CB-SEM can run (a CFA without paths, error covariances, ...). */
  cbOnly: boolean;
  /** Why PLS-SEM cannot run; with `cbOnly` a note, otherwise the problem. */
  issue: ValidationIssue | null;
}

export function verdict(report: ValidationReport | null): Verdict | null {
  if (!report) return null;
  const pls = report.valid;
  // An engine without cb_valid checked PLS only.
  const cb = report.cb_valid ?? pls;
  return {
    usable: pls || cb,
    cbOnly: !pls && cb,
    issue: pls ? null : (report.errors[0] ?? null),
  };
}

/** The issue that blocks this paradigm, or null. */
export function blockingIssue(report: ValidationReport | null, cb: boolean): ValidationIssue | null {
  if (!report) return null;
  if (!cb) return report.valid ? null : (report.errors[0] ?? null);
  const ok = report.cb_valid ?? report.valid;
  return ok ? null : ((report.cb_errors ?? report.errors)[0] ?? null);
}
