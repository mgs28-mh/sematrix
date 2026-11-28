// Persist the desktop window's bounds and maximized state across restarts.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
  maximized?: boolean;
}

export const MIN_WIDTH = 1000;
export const MIN_HEIGHT = 640;
export const DEFAULT_BOUNDS: WindowBounds = { width: 1360, height: 860 };

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function readWindowState(filePath: string, displays: Rect[]): WindowBounds {
  try {
    const raw = JSON.parse(readFileSync(filePath, "utf8")) as Partial<WindowBounds>;
    const width =
      typeof raw.width === "number" && Number.isFinite(raw.width)
        ? Math.max(MIN_WIDTH, Math.round(raw.width))
        : DEFAULT_BOUNDS.width;
    const height =
      typeof raw.height === "number" && Number.isFinite(raw.height)
        ? Math.max(MIN_HEIGHT, Math.round(raw.height))
        : DEFAULT_BOUNDS.height;
    const maximized = raw.maximized === true;
    if (
      typeof raw.x === "number" &&
      Number.isFinite(raw.x) &&
      typeof raw.y === "number" &&
      Number.isFinite(raw.y)
    ) {
      const candidate: Rect = { x: Math.round(raw.x), y: Math.round(raw.y), width, height };
      if (displays.length === 0 || displays.some((display) => intersects(candidate, display))) {
        return { x: candidate.x, y: candidate.y, width, height, maximized };
      }
    }
    return { width, height, maximized };
  } catch {
    return { ...DEFAULT_BOUNDS };
  }
}

export function writeWindowState(filePath: string, state: WindowBounds): void {
  try {
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, JSON.stringify(state, null, 2), "utf8");
  } catch {
    // Window state persistence is best-effort.
  }
}
