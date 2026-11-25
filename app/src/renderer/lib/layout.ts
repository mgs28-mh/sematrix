// Geometry of the model canvas. Pure functions: positions only, no statistics.
import type { ConstructSpec, PathSpec } from "../../shared/rpc-types";

export interface Point {
  x: number;
  y: number;
}

export type Side = "left" | "right" | "top" | "bottom";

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
  if (side === "top" || side === "bottom") {
    const total = count * INDICATOR_W + (count - 1) * INDICATOR_GAP;
    const startX = construct.x + CONSTRUCT_W / 2 - total / 2;
    const y =
      side === "top"
        ? construct.y - INDICATOR_DISTANCE - INDICATOR_H
        : construct.y + CONSTRUCT_H + INDICATOR_DISTANCE;
    for (let i = 0; i < count; i += 1) {
      positions.push({ x: startX + i * (INDICATOR_W + INDICATOR_GAP), y });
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

/**
 * Layout key of an indicator the user dragged. Its value is the offset from the construct's
 * top-left corner, so the indicator follows its construct. The NUL keeps it apart from
 * construct ids; a key of an indicator that left the construct is simply never read.
 */
export const indicatorKey = (construct: string, indicator: string): string =>
  `\u0000${construct}\u0000${indicator}`;

export const isIndicatorKey = (key: string): boolean => key.startsWith("\u0000");

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const GAP = 6;
const hits = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;

/** The sides to try, the one that follows the paths first (K9). */
function sidesFor(preferred: Side): Side[] {
  const order: Record<Side, Side[]> = {
    left: ["left", "top", "bottom", "right"],
    right: ["right", "top", "bottom", "left"],
    top: ["top", "bottom", "left", "right"],
    bottom: ["bottom", "top", "left", "right"],
  };
  return order[preferred];
}

/**
 * Top-left of every indicator box, by construct id. A dragged indicator keeps its offset from
 * its construct. The others go on the side the paths suggest (indicatorSide) unless a construct
 * or an indicator placed before them is there; then on the first free side, so adding a path
 * does not stack boxes on each other (K9). Without a free side the preferred one is used.
 * Canvas, figure export, and label placement all use this one function.
 */
export function placeIndicators(
  constructs: ConstructSpec[],
  paths: PathSpec[],
  layout: Record<string, Point>,
): Map<string, Point[]> {
  const corner = (c: ConstructSpec) => layout[c.id] ?? { x: 0, y: 0 };
  const taken: Rect[] = constructs.map((c) => ({ ...corner(c), w: CONSTRUCT_W, h: CONSTRUCT_H }));
  const box = (p: Point): Rect => ({ ...p, w: INDICATOR_W, h: INDICATOR_H });
  const placed = new Map<string, Point[]>();
  for (const construct of constructs) {
    const at = corner(construct);
    // Slots for every indicator, so dragging one leaves the others where they were.
    const dragged = construct.indicators.map((i) => layout[indicatorKey(construct.id, i)]);
    const preferred = indicatorSide(construct.id, paths);
    const candidates = sidesFor(preferred).map((side) =>
      indicatorPositions(construct.indicators.length, at, side),
    );
    const fits = (option: Point[]) =>
      option.every((p, i) => dragged[i] !== undefined || !taken.some((r) => hits(box(p), r)));
    const spots = candidates.find(fits) ?? candidates[0] ?? [];
    const points = construct.indicators.map((_, i) => {
      const offset = dragged[i];
      return offset ? { x: at.x + offset.x, y: at.y + offset.y } : (spots[i] ?? at);
    });
    taken.push(...points.map(box));
    placed.set(construct.id, points);
  }
  return placed;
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
  const points = Object.entries(layout)
    .filter(([key]) => !isIndicatorKey(key))
    .map(([, point]) => point);
  if (points.length === 0) return { x: 180, y: 120 };
  return { x: 180, y: Math.max(...points.map((p) => p.y)) + CONSTRUCT_H + 90 };
}

/** Arranging several selected constructs on the canvas (Model > Ratakan). */
export type AlignMode =
  "left" | "center" | "right" | "top" | "middle" | "bottom" | "distribute-h" | "distribute-v";

/** Same-size construct nodes, so aligning by their top-left corner aligns them exactly. */
export function alignedLayout(
  layout: Record<string, Point>,
  ids: string[],
  mode: AlignMode,
): Record<string, Point> {
  const points = ids.map((id) => ({ id, p: layout[id] })).filter((e): e is { id: string; p: Point } => !!e.p);
  if (points.length < 2) return layout;
  const xs = points.map((e) => e.p.x);
  const ys = points.map((e) => e.p.y);
  const next = { ...layout };
  const place = (id: string, p: Point) => {
    next[id] = p;
  };
  if (mode === "distribute-h" || mode === "distribute-v") {
    if (points.length < 3) return layout;
    const axis = mode === "distribute-h" ? "x" : "y";
    const along = points.map((e) => e.p[axis]).sort((a, b) => a - b);
    const sorted = [...points].sort((a, b) => a.p[axis] - b.p[axis]);
    const first = along[0] ?? 0;
    const step = ((along[along.length - 1] ?? first) - first) / (sorted.length - 1);
    sorted.forEach((e, i) => place(e.id, { ...e.p, [axis]: first + step * i }));
    return next;
  }
  const target =
    mode === "left"
      ? Math.min(...xs)
      : mode === "right"
        ? Math.max(...xs)
        : mode === "center"
          ? (Math.min(...xs) + Math.max(...xs)) / 2
          : mode === "top"
            ? Math.min(...ys)
            : mode === "bottom"
              ? Math.max(...ys)
              : (Math.min(...ys) + Math.max(...ys)) / 2;
  const horizontal = mode === "left" || mode === "center" || mode === "right";
  for (const e of points) place(e.id, horizontal ? { ...e.p, x: target } : { ...e.p, y: target });
  return next;
}
