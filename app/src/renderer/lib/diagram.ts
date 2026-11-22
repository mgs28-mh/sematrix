// What the canvas and the exported figure share: boxes, error-covariance arcs, label spots.
import type { ConstructSpec, CovarianceSpec, PathSpec } from "../../shared/rpc-types";
import { type Box, type Vec, centre, outlinePoint } from "./geometry";
import { type LabelLine, spreadLabels } from "./labels";
import {
  CONSTRUCT_H,
  CONSTRUCT_W,
  INDICATOR_H,
  INDICATOR_W,
  type Point,
  indicatorPositions,
  indicatorSide,
} from "./layout";

export interface DiagramBoxes {
  constructs: Map<string, Box>;
  indicators: Map<string, Box>;
}

export function diagramBoxes(
  constructs: ConstructSpec[],
  paths: PathSpec[],
  layout: Record<string, Point>,
): DiagramBoxes {
  const boxes: DiagramBoxes = { constructs: new Map(), indicators: new Map() };
  for (const construct of constructs) {
    const at = layout[construct.id] ?? { x: 0, y: 0 };
    boxes.constructs.set(construct.id, { ...at, width: CONSTRUCT_W, height: CONSTRUCT_H });
    const spots = indicatorPositions(construct.indicators.length, at, indicatorSide(construct.id, paths));
    construct.indicators.forEach((indicator, i) => {
      boxes.indicators.set(indicator, { ...(spots[i] ?? at), width: INDICATOR_W, height: INDICATOR_H });
    });
  }
  return boxes;
}

export interface Arc {
  start: Vec;
  control: Vec;
  end: Vec;
}

/**
 * A curved double arrow between two indicators (`a ~~ b`), on the side away from `inside` (the
 * middle of their constructs), as a path diagram draws correlated errors.
 */
export function covarianceArc(a: Box, b: Box, inside: Vec): Arc {
  const from = centre(a);
  const to = centre(b);
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  let normal = { x: -dy / length, y: dx / length };
  if ((middle.x - inside.x) * normal.x + (middle.y - inside.y) * normal.y < 0) {
    normal = { x: -normal.x, y: -normal.y };
  }
  const reach = (Math.abs(normal.x) * a.width + Math.abs(normal.y) * a.height) / 2 + 22 + length * 0.15;
  const control = { x: middle.x + normal.x * reach, y: middle.y + normal.y * reach };
  return {
    start: outlinePoint(a, "rect", control, 2),
    control,
    end: outlinePoint(b, "rect", control, 2),
  };
}

export function arcPath({ start, control, end }: Arc): string {
  const point = (p: Vec) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  return `M ${point(start)} Q ${point(control)} ${point(end)}`;
}

/** The arcs of a model; a pair whose indicator is not drawn is left out. */
export function covarianceArcs(
  constructs: ConstructSpec[],
  covariances: CovarianceSpec[],
  boxes: DiagramBoxes,
): { a: string; b: string; arc: Arc }[] {
  const owner = new Map(constructs.flatMap((c) => c.indicators.map((i) => [i, c.id] as const)));
  return covariances.flatMap(({ a, b }) => {
    const boxA = boxes.indicators.get(a);
    const boxB = boxes.indicators.get(b);
    const homeA = boxes.constructs.get(owner.get(a) ?? "");
    const homeB = boxes.constructs.get(owner.get(b) ?? "");
    if (!boxA || !boxB || !homeA || !homeB) return [];
    const first = centre(homeA);
    const second = centre(homeB);
    const inside = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
    return [{ a, b, arc: covarianceArc(boxA, boxB, inside) }];
  });
}

export interface LabelledLink {
  id: string;
  from: Box;
  to: Box;
  fromShape: "ellipse" | "rect";
  toShape: "ellipse" | "rect";
  text: string;
  at: number;
}

const LABEL_CHAR = 6.6;
const LABEL_PAD = 14;
const LABEL_H = 18;

export function labelSpots(links: LabelledLink[], boxes: DiagramBoxes): Map<string, number> {
  const lines: LabelLine[] = links.map((link) => ({
    id: link.id,
    start: outlinePoint(link.from, link.fromShape, centre(link.to)),
    end: outlinePoint(link.to, link.toShape, centre(link.from), 2),
    width: link.text.length * LABEL_CHAR + LABEL_PAD,
    height: LABEL_H,
    at: link.at,
  }));
  return spreadLabels(lines, [...boxes.constructs.values(), ...boxes.indicators.values()]);
}
