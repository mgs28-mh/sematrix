// Renders the model diagram as a publication-grade SVG (and 2x PNG) without external libraries.
import type { ConstructSpec, CovarianceSpec, PathSpec } from "../../shared/rpc-types";
import { arcPath, covarianceArcs, diagramBoxes, type LabelledLink, labelSpots } from "./diagram";
import { formatNumber } from "./format";
import { along, centre, outlinePoint } from "./geometry";
import { CONSTRUCT_H, CONSTRUCT_W, INDICATOR_H, INDICATOR_W, type Point, placeIndicators } from "./layout";
import { type Overlay, isSignificant, pathKey } from "./overlay";

/**
 * Print colors: the light-theme tokens of styles.css ("Tinta & Kertas"), fixed because an
 * exported figure goes into a thesis on white paper whatever theme the app is in.
 */
const PRINT = {
  ink: "#1b2430",
  graphite: "#5b6573",
  rule: "#cdd3da",
  paper: "#ffffff",
  pen: "#2348a8",
  stamp: "#b4232c",
} as const;

/** Literata as on screen; Cambria and Times where the reader does not have it (and in the PNG). */
const FONT = "Literata, Cambria, 'Times New Roman', serif";

function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Splits a variable label into at most two lines of about `width` characters (the oval holds
 * ~16 at 12.5px); the rest is cut with an ellipsis.
 */
export function wrapLabel(text: string, width = 16): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length <= width || !line) {
      line = next;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  const kept = lines.slice(0, 2).map((l) => (l.length > width + 2 ? `${l.slice(0, width)}…` : l));
  if (lines.length > 2 && kept[1] !== undefined && !kept[1].endsWith("…")) kept[1] = `${kept[1]}…`;
  return kept;
}

export function buildDiagramSvg(
  constructs: ConstructSpec[],
  paths: PathSpec[],
  layout: Record<string, Point>,
  overlay: Overlay | null,
  covariances: CovarianceSpec[] = [],
  /** Draw ConstructSpec.label in place of the id where one is set. */
  showLabels = false,
): string {
  if (constructs.length === 0) return "";

  const constructBoxes = new Map<string, { x: number; y: number; width: number; height: number }>();
  const indicatorBoxes = new Map<string, { x: number; y: number; width: number; height: number }>();

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const track = (x: number, y: number, w: number, h: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
  };

  const placed = placeIndicators(constructs, paths, layout);
  for (const construct of constructs) {
    const pos = layout[construct.id] ?? { x: 0, y: 0 };
    constructBoxes.set(construct.id, { x: pos.x, y: pos.y, width: CONSTRUCT_W, height: CONSTRUCT_H });
    track(pos.x, pos.y, CONSTRUCT_W, CONSTRUCT_H);
    const spots = placed.get(construct.id) ?? [];
    construct.indicators.forEach((ind, i) => {
      const sp = spots[i] ?? pos;
      indicatorBoxes.set(ind, { x: sp.x, y: sp.y, width: INDICATOR_W, height: INDICATOR_H });
      track(sp.x, sp.y, INDICATOR_W, INDICATOR_H);
    });
  }

  const boxes = diagramBoxes(constructs, paths, layout);
  const arcs = covarianceArcs(constructs, covariances, boxes);
  for (const { arc } of arcs) track(arc.control.x, arc.control.y, 0, 0);
  const links: LabelledLink[] = [];
  for (const path of paths) {
    const found = overlay?.paths.get(pathKey(path.from, path.to));
    const from = constructBoxes.get(path.from);
    const to = constructBoxes.get(path.to);
    if (!found || !from || !to) continue;
    const text =
      found.p != null ? `${formatNumber(found.value)} (${formatNumber(found.p)})` : formatNumber(found.value);
    const id = `path:${pathKey(path.from, path.to)}`;
    links.push({ id, from, to, fromShape: "ellipse", toShape: "ellipse", text, at: 0.42 });
  }
  for (const construct of constructs) {
    const formative = construct.mode === "formative";
    for (const ind of construct.indicators) {
      const value = overlay?.outer.get(ind);
      const own = constructBoxes.get(construct.id);
      const item = indicatorBoxes.get(ind);
      if (value === undefined || !own || !item) continue;
      links.push({
        id: `outer:${ind}`,
        from: formative ? item : own,
        to: formative ? own : item,
        fromShape: formative ? "rect" : "ellipse",
        toShape: formative ? "ellipse" : "rect",
        text: formatNumber(value),
        at: 0.5,
      });
    }
  }
  const spots = labelSpots(links, boxes);

  const pad = 36;
  const vx = Math.floor(minX - pad);
  const vy = Math.floor(minY - pad);
  const vw = Math.ceil(maxX - minX + pad * 2);
  const vh = Math.ceil(maxY - minY + pad * 2);

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${vw}" height="${vh}" viewBox="${vx} ${vy} ${vw} ${vh}">`,
    `<defs>`,
    `  <marker id="arrow-path" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">`,
    `    <path d="M 0 1 L 10 5 L 0 9 z" fill="${PRINT.ink}"/>`,
    `  </marker>`,
    `  <marker id="arrow-outer" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">`,
    `    <path d="M 0 1 L 10 5 L 0 9 z" fill="${PRINT.graphite}"/>`,
    `  </marker>`,
    `</defs>`,
    `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${PRINT.paper}"/>`,
  ];

  for (const path of paths) {
    const a = constructBoxes.get(path.from);
    const b = constructBoxes.get(path.to);
    if (!a || !b) continue;
    const start = outlinePoint(a, "ellipse", centre(b));
    const end = outlinePoint(b, "ellipse", centre(a), 2);
    const found = overlay?.paths.get(pathKey(path.from, path.to));
    const dashed = found?.p != null && overlay !== null && !isSignificant(found.p, overlay);
    const weight = found ? 1.2 + 2.4 * Math.min(1, Math.abs(found.value)) : 1.4;
    parts.push(
      `<line x1="${start.x.toFixed(1)}" y1="${start.y.toFixed(1)}" x2="${end.x.toFixed(1)}" y2="${end.y.toFixed(1)}" stroke="${PRINT.ink}" stroke-width="${weight.toFixed(2)}"${dashed ? ' stroke-dasharray="6 4"' : ""} marker-end="url(#arrow-path)"/>`,
    );
    if (found) {
      const labelPt = along(start, end, spots.get(`path:${pathKey(path.from, path.to)}`) ?? 0.42);
      const txt =
        found.p != null
          ? `${formatNumber(found.value)} (${formatNumber(found.p)})`
          : formatNumber(found.value);
      const boxW = txt.length * 7.2 + 10;
      parts.push(
        `<rect x="${(labelPt.x - boxW / 2).toFixed(1)}" y="${(labelPt.y - 9).toFixed(1)}" width="${boxW.toFixed(1)}" height="18" rx="3" fill="${PRINT.paper}" stroke="${PRINT.rule}" stroke-width="0.8"/>`,
        `<text x="${labelPt.x.toFixed(1)}" y="${(labelPt.y + 4).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="12.5" font-weight="${dashed ? "400" : "700"}" fill="${dashed ? PRINT.graphite : PRINT.pen}">${esc(txt)}</text>`,
      );
    }
  }

  for (const construct of constructs) {
    const cBox = constructBoxes.get(construct.id);
    if (!cBox) continue;
    const formative = construct.mode === "formative";
    for (const ind of construct.indicators) {
      const iBox = indicatorBoxes.get(ind);
      if (!iBox) continue;
      const fromBox = formative ? iBox : cBox;
      const toBox = formative ? cBox : iBox;
      const start = outlinePoint(fromBox, formative ? "rect" : "ellipse", centre(toBox));
      const end = outlinePoint(toBox, formative ? "ellipse" : "rect", centre(fromBox), 2);
      parts.push(
        `<line x1="${start.x.toFixed(1)}" y1="${start.y.toFixed(1)}" x2="${end.x.toFixed(1)}" y2="${end.y.toFixed(1)}" stroke="${PRINT.graphite}" stroke-width="1" marker-end="url(#arrow-outer)"/>`,
      );
      const val = overlay?.outer.get(ind);
      if (val !== undefined) {
        const labelPt = along(start, end, spots.get(`outer:${ind}`) ?? 0.5);
        const txt = formatNumber(val);
        const boxW = txt.length * 6.5 + 6;
        parts.push(
          `<rect x="${(labelPt.x - boxW / 2).toFixed(1)}" y="${(labelPt.y - 7.5).toFixed(1)}" width="${boxW.toFixed(1)}" height="15" fill="${PRINT.paper}"/>`,
          `<text x="${labelPt.x.toFixed(1)}" y="${(labelPt.y + 3.5).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="11" fill="${PRINT.graphite}">${esc(txt)}</text>`,
        );
      }
    }
  }

  for (const { arc } of arcs) {
    parts.push(
      `<path d="${arcPath(arc)}" fill="none" stroke="${PRINT.graphite}" stroke-width="1" marker-start="url(#arrow-outer)" marker-end="url(#arrow-outer)"/>`,
    );
  }

  for (const construct of constructs) {
    const box = constructBoxes.get(construct.id);
    if (!box) continue;
    // As on screen: constructs in ink on paper; an empty one is dashed in stamp red.
    const empty = construct.indicators.length === 0 && !construct.higher_order;
    const fill = PRINT.paper;
    const stroke = empty ? PRINT.stamp : PRINT.ink;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const r2 = overlay?.r2.get(construct.id);
    parts.push(
      `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${(box.width / 2).toFixed(1)}" ry="${(box.height / 2).toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"${empty ? ' stroke-dasharray="5 3"' : ""}/>`,
    );
    const label = showLabels ? construct.label?.trim() : "";
    if (label) {
      const lines = wrapLabel(label);
      const lead = 14;
      // Centre the block of lines (and the R² line under it) on the oval.
      const block = lines.length * lead + (r2 !== undefined ? lead : 0);
      const top = cy - block / 2 + 10;
      lines.forEach((line, i) => {
        parts.push(
          `<text x="${cx.toFixed(1)}" y="${(top + i * lead).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="12.5" font-weight="700" fill="${PRINT.ink}">${esc(line)}</text>`,
        );
      });
      if (r2 !== undefined) {
        parts.push(
          `<text x="${cx.toFixed(1)}" y="${(top + lines.length * lead + 1).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="11.5" fill="${PRINT.ink}">R² ${esc(formatNumber(r2))}</text>`,
        );
      }
      continue;
    }
    parts.push(
      `<text x="${cx.toFixed(1)}" y="${(r2 !== undefined ? cy - 3 : cy + 5).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="14" font-weight="700" fill="${PRINT.ink}">${esc(construct.id)}</text>`,
    );
    if (r2 !== undefined) {
      parts.push(
        `<text x="${cx.toFixed(1)}" y="${(cy + 15).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="11.5" fill="${PRINT.ink}">R² ${esc(formatNumber(r2))}</text>`,
      );
    }
  }

  for (const [ind, box] of indicatorBoxes) {
    parts.push(
      `<rect x="${box.x.toFixed(1)}" y="${box.y.toFixed(1)}" width="${box.width}" height="${box.height}" rx="2" fill="${PRINT.paper}" stroke="${PRINT.ink}" stroke-width="1"/>`,
      `<text x="${(box.x + box.width / 2).toFixed(1)}" y="${(box.y + box.height / 2 + 4).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="11" fill="${PRINT.ink}">${esc(ind)}</text>`,
    );
  }

  parts.push(`</svg>`);
  return parts.join("\n");
}

/**
 * The SVG is loaded as a data: URL, not a blob: URL: the packaged app's CSP allows only
 * `img-src 'self' data:` (app/src/main/index.ts), so a blob: image fails to load there.
 */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export async function svgToPngDataUrl(svg: string, scale = 2): Promise<string> {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("SVG render failed"));
    img.src = svgDataUrl(svg);
  });
  const canvas = document.createElement("canvas");
  canvas.width = img.width * scale;
  canvas.height = img.height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context missing");
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL("image/png");
}
