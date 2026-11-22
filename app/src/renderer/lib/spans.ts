// Traced numbers survive an edit elsewhere in the text.
import type { NarrativeSpan } from "../../shared/rpc-types";

const isDigit = (char: string | undefined): boolean => char !== undefined && char >= "0" && char <= "9";

/**
 * Spans after `before` became `after`: the ones outside the edited stretch move with the text,
 * the ones it touches are dropped, as is a number that gained a digit at either end.
 */
export function shiftSpans(
  before: string,
  after: string,
  spans: NarrativeSpan[] | null,
): NarrativeSpan[] | null {
  if (!spans) return null;
  const limit = Math.min(before.length, after.length);
  let head = 0;
  while (head < limit && before[head] === after[head]) head += 1;
  let tail = 0;
  while (tail < limit - head && before[before.length - 1 - tail] === after[after.length - 1 - tail])
    tail += 1;

  const editEnd = before.length - tail;
  const moved = after.length - before.length;
  const kept: NarrativeSpan[] = [];
  for (const span of spans) {
    let shift: number;
    if (span.end <= head) shift = 0;
    else if (span.start >= editEnd) shift = moved;
    else continue;
    const start = span.start + shift;
    const end = span.end + shift;
    if (isDigit(after[start - 1]) || isDigit(after[end])) continue;
    kept.push({ ...span, start, end });
  }
  return kept.length > 0 ? kept : null;
}
