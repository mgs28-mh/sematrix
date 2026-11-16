// Geometry of the model canvas. Pure functions: positions only, no statistics.
import type { ConstructSpec, PathSpec } from "../../shared/rpc-types";

export interface Point {
  x: number;
  y: number;
}

export type Side = "left" | "right" | "top";

export const CONSTRUCT_W = 132;
export const CONSTRUCT_H = 72;
export const INDICATOR_W = 78;
export const INDICATOR_H = 26;
const INDICATOR_GAP = 8;
const INDICATOR_DISTANCE = 64;
const LAYER_WIDTH = 330;
const STAGGER = 150;

/** Longest distance from a source construct, following the paths. Safe on cyclic input. */
export function depths(constructs: ConstructSpec[], paths: PathSpec[]): Map<string, number> {
  const depth = new Map(constructs.map((construct) => [construct.id, 0]));
  for (let round = 0; round < constructs.length; round += 1) {
    let changed = false;
    for (const path of paths) {
      const from = depth.get(path.from);
      const to = depth.get(path.to);
      if (from === undefined || to === undefined) continue;
      if (to < from + 1 && from + 1 < constructs.length) {
        depth.set(path.to, from + 1);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return depth;
}

/** Where a construct's indicators go: exogenous on the left, final targets on the right, others on top. */
export function indicatorSide(id: string, paths: PathSpec[]): Side {
  const incoming = paths.some((path) => path.to === id);
  const outgoing = paths.some((path) => path.from === id);
  if (!incoming) return "left";
  if (!outgoing) return "right";
  return "top";
}

/** Top-left positions of a construct's indicator boxes, given the construct's top-left corner. */
export function indicatorPositions(count: number, construct: Point, side: Side): Point[] {
  const positions: Point[] = [];
  if (side === "top") {
    const total = count * INDICATOR_W + (count - 1) * INDICATOR_GAP;
    const startX = construct.x + CONSTRUCT_W / 2 - total / 2;
    for (let i = 0; i < count; i += 1) {
      positions.push({
        x: startX + i * (INDICATOR_W + INDICATOR_GAP),
        y: construct.y - INDICATOR_DISTANCE - INDICATOR_H,
      });
    }
    return positions;
  }
  const total = count * INDICATOR_H + (count - 1) * INDICATOR_GAP;
  const startY = construct.y + CONSTRUCT_H / 2 - total / 2;
  const x =
    side === "left"
      ? construct.x - INDICATOR_DISTANCE - INDICATOR_W
      : construct.x + CONSTRUCT_W + INDICATOR_DISTANCE;
  for (let i = 0; i < count; i += 1) {
    positions.push({ x, y: startY + i * (INDICATOR_H + INDICATOR_GAP) });
  }
  return positions;
}

/** Space a construct needs vertically, including its indicators. */
function slotHeight(construct: ConstructSpec, side: Side): number {
  const n = construct.indicators.length;
  if (side === "top") return CONSTRUCT_H + INDICATOR_DISTANCE + INDICATOR_H + 48;
  return Math.max(CONSTRUCT_H, n * INDICATOR_H + (n - 1) * INDICATOR_GAP) + 48;
}

/** Left-to-right layout by causal order: one column per depth, columns centred vertically. */
export function autoLayout(constructs: ConstructSpec[], paths: PathSpec[]): Record<string, Point> {
  const depth = depths(constructs, paths);
  const layers = new Map<number, ConstructSpec[]>();
  for (const construct of constructs) {
    const d = depth.get(construct.id) ?? 0;
    layers.set(d, [...(layers.get(d) ?? []), construct]);
  }
  const heights = new Map<number, number>();
  for (const [d, members] of layers) {
    heights.set(
      d,
      members.reduce((sum, c) => sum + slotHeight(c, indicatorSide(c.id, paths)), 0),
    );
  }
  const tallest = Math.max(0, ...heights.values());
  const layout: Record<string, Point> = {};
  for (const [d, members] of layers) {
    // Odd columns sit lower, so a straight path that skips a column does not run through
    // the construct in between.
    let y = (tallest - (heights.get(d) ?? 0)) / 2 + (d % 2 === 1 ? STAGGER : 0);
    for (const construct of members) {
      const side = indicatorSide(construct.id, paths);
      const height = slotHeight(construct, side);
      const top = side === "top" ? y + height - CONSTRUCT_H - 24 : y + (height - CONSTRUCT_H) / 2;
      layout[construct.id] = { x: 180 + d * LAYER_WIDTH, y: Math.round(top) };
      y += height;
    }
  }
  return layout;
}

/** A free spot for a new construct: below everything that is already placed. */
export function nextFreePosition(layout: Record<string, Point>): Point {
  const points = Object.values(layout);
  if (points.length === 0) return { x: 180, y: 120 };
  return { x: 180, y: Math.max(...points.map((p) => p.y)) + CONSTRUCT_H + 90 };
}
