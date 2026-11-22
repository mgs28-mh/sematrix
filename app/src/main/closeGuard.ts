// Whether closing the window must ask first. The renderer knows what is unsaved; main only holds
// the last answer, because a close event cannot wait for IPC.
import type { DocumentState } from "../shared/rpc-types";

export class CloseGuard {
  private atRisk = false;
  private allowed = false;

  update(state: Pick<DocumentState, "dirty" | "busy">): void {
    this.atRisk = state.dirty === true || state.busy === true;
  }

  /** The user answered, or nobody is able to answer. */
  allow(): void {
    this.allowed = true;
  }

  revoke(): void {
    this.allowed = false;
  }

  mustAsk(): boolean {
    return this.atRisk && !this.allowed;
  }
}
