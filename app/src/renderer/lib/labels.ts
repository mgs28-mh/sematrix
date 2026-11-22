// Keeps the numbers on the diagram from landing on each other. Drawing only.
import { type Box, type Vec, along } from "./geometry";

export interface LabelLine {
  id: string;
  start: Vec;
  end: Vec;
  width: number;
  height: number;
  /** Where on the line the label likes to be, 0 to 1. */
  at: number;
}

/** Tried in this order: as close to the preferred spot as possible. */
const STEPS = [0, -0.08, 0.08, -0.16, 0.16, -0.24, 0.24, -0.32, 0.32];
const NEAREST_END = 0.1;

function boxAt(centre: Vec, width: number, height: number): Box {
  return { x: centre.x - width / 2, y: centre.y - height / 2, width, height };
}

function shared(a: Box, b: Box): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * The position of each label on its line. A label only slides along its own line, so it still
 * reads as that line's number. `fixed` are shapes it should keep off (constructs, indicators).
 * Give the lines that matter most first: they keep their preferred spot.
 */
export function spreadLabels(lines: LabelLine[], fixed: Box[] = []): Map<string, number> {
  const taken: Box[] = [...fixed];
  const placed = new Map<string, number>();
  for (const line of lines) {
    let best = { at: line.at, cost: Number.POSITIVE_INFINITY };
    for (const step of STEPS) {
      const at = line.at + step;
      if (at < NEAREST_END || at > 1 - NEAREST_END) continue;
      const box = boxAt(along(line.start, line.end, at), line.width, line.height);
      const cost = taken.reduce((sum, other) => sum + shared(box, other), 0);
      if (cost < best.cost) best = { at, cost };
      if (cost === 0) break;
    }
    placed.set(line.id, best.at);
    taken.push(boxAt(along(line.start, line.end, best.at), line.width, line.height));
  }
  return placed;
}
