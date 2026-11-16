// Where a straight line between two shapes meets their outlines. Drawing geometry only.

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Vec {
  x: number;
  y: number;
}

export type Shape = "ellipse" | "rect";

export function centre(box: Box): Vec {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Point on the outline of `box` in the direction of `towards`, pulled outwards by `gap`. */
export function outlinePoint(box: Box, shape: Shape, towards: Vec, gap = 0): Vec {
  const c = centre(box);
  const dx = towards.x - c.x;
  const dy = towards.y - c.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-6) return c;
  const rx = box.width / 2;
  const ry = box.height / 2;
  const scale =
    shape === "ellipse"
      ? 1 / Math.hypot(dx / rx, dy / ry)
      : Math.min(dx === 0 ? Infinity : rx / Math.abs(dx), dy === 0 ? Infinity : ry / Math.abs(dy));
  const reach = scale + gap / length;
  return { x: c.x + dx * reach, y: c.y + dy * reach };
}

/** Point at fraction `t` of the way from `a` to `b`. */
export function along(a: Vec, b: Vec, t: number): Vec {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
