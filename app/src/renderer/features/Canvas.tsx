// Model canvas, drawn like a path diagram in a journal: constructs are ovals, indicators are
// boxes, arrows end on the outline of the shape they point at.
// Drawing only. Every number shown here was looked up from a Result and formatted by format.ts.
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  type Connection,
  ConnectionLineType,
  Controls,
  type Edge,
  type EdgeChange,
  type EdgeMarker,
  EdgeLabelRenderer,
  type EdgeProps,
  Handle,
  type InternalNode,
  MarkerType,
  type Node,
  type NodeChange,
  type NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useConnection,
  useInternalNode,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  type CSSProperties,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import type { ConstructMode, ContextMenuItem } from "../../shared/rpc-types";
import {
  IconAlign,
  IconCheck,
  IconChevronDown,
  IconCursor,
  IconDownload,
  IconFit,
  IconGrid,
  IconGroup,
  IconLayout,
  IconPath,
  IconPlusCircle,
  IconRedo,
  IconTrash,
  IconUndo,
} from "../components/Icons";
import { buildDiagramSvg, svgToPngDataUrl } from "../lib/exportDiagram";
import { formatNumber } from "../lib/format";
import { arcPath, covarianceArcs, diagramBoxes, type LabelledLink, labelSpots } from "../lib/diagram";
import { type Box, along, centre, outlinePoint } from "../lib/geometry";
import {
  type AlignMode,
  CONSTRUCT_H,
  CONSTRUCT_W,
  INDICATOR_H,
  INDICATOR_W,
  isIndicatorKey,
  placeIndicators,
} from "../lib/layout";
import { interactionTerm } from "../lib/model";
import { buildOverlay, isSignificant, pathKey } from "../lib/overlay";
import { type ConstructColors, constructColors, hueAt } from "../lib/palette";
import { useCurrentResults } from "../hooks";
import { useStore } from "../store";

export const DRAG_TYPE = "application/x-sematrix-indicators";

type ConstructData = {
  /** The construct id: what renaming edits and what the results tables use. */
  label: string;
  /** The variable label (ConstructSpec.label) when labels are shown and one is set. */
  display: string | null;
  colors: ConstructColors | null;
  endogenous: boolean;
  r2: string | null;
  empty: boolean;
  dropping: boolean;
};
type IndicatorData = { label: string; title: string; colors: ConstructColors | null };
type ConstructNodeType = Node<ConstructData, "construct">;
type IndicatorNodeType = Node<IndicatorData, "indicator">;
type LinkData = {
  text: string | null;
  kind: "path" | "outer" | "moderation" | "covariance";
  dashed: boolean;
  weight: number;
  /** Where the label sits on the line, spread so labels do not stack (lib/labels.ts). */
  at?: number;
  /** The drawn curve of an error covariance. */
  arc?: string;
  /** Stroke of a loading line in its construct's colour. */
  color?: string;
};
type LinkEdge = Edge<LinkData, "link">;

/** CSS variables that paint a node in its construct colour (styles.css, .tinted). */
function paint(colors: ConstructColors | null): CSSProperties | undefined {
  if (!colors) return undefined;
  return {
    "--c-fill": colors.fill,
    "--c-line": colors.line,
    "--c-text": colors.text,
    "--c-tint": colors.tint,
    "--c-tint-line": colors.tintLine,
  } as CSSProperties;
}

function ConstructNode({ id, data, selected }: NodeProps<ConstructNodeType>) {
  const tool = useStore((s) => s.tool);
  const editing = useStore((s) => s.editingConstruct === id);
  const rename = useStore((s) => s.renameConstruct);
  const setEditing = useStore((s) => s.setEditing);
  const connection = useConnection();
  const [draftState, setDraftState] = useState<{ label: string; value: string } | null>(null);
  const draft = editing ? (draftState?.label === data.label ? draftState.value : data.label) : data.label;
  const setDraft = (value: string) => setDraftState({ label: data.label, value });
  const isTarget = connection.inProgress && connection.fromNode.id !== id;

  const classes = ["construct", data.endogenous ? "endogenous" : "exogenous"];
  if (selected) classes.push("selected");
  if (data.empty) classes.push("empty");
  if (data.dropping || isTarget) classes.push("accepting");
  if (data.colors) classes.push("tinted");

  return (
    <div
      className={classes.join(" ")}
      data-construct-id={id}
      style={paint(data.colors)}
      title={data.display ? `${data.display} (${data.label})` : undefined}
    >
      {editing ? (
        <input
          className="construct-edit nodrag"
          value={draft}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            setDraftState(null);
            void rename(id, draft);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              setDraftState(null);
              setEditing(null);
            }
            e.stopPropagation();
          }}
        />
      ) : (
        <span className={data.display ? "construct-name labelled" : "construct-name"}>
          {data.display ?? data.label}
        </span>
      )}
      {data.r2 !== null && !editing && (
        <span className="r2-badge">
          <span className="r2-prefix" aria-hidden="true">
            R²
          </span>
          <span className="construct-r2">{data.r2}</span>
        </span>
      )}
      {/* In path mode the whole oval starts a path; otherwise only the dot on the right does. */}
      <Handle
        type="source"
        position={Position.Right}
        className={tool === "path" ? "handle-cover" : "handle-dot"}
        style={connection.inProgress ? { pointerEvents: "none" } : undefined}
      />
      <Handle
        type="target"
        position={Position.Left}
        className="handle-cover"
        isConnectableStart={false}
        style={{ pointerEvents: connection.inProgress ? "all" : "none" }}
      />
    </div>
  );
}

function IndicatorNode({ data }: NodeProps<IndicatorNodeType>) {
  return (
    <div
      className={data.colors ? "indicator tinted" : "indicator"}
      title={data.title}
      style={paint(data.colors)}
    >
      <Handle type="target" position={Position.Left} className="handle-none" isConnectable={false} />
      {data.label}
      <Handle type="source" position={Position.Right} className="handle-none" isConnectable={false} />
    </div>
  );
}

function boxOf(node: InternalNode): Box {
  const construct = node.type === "construct";
  return {
    x: node.internals.positionAbsolute.x,
    y: node.internals.positionAbsolute.y,
    width: node.measured.width ?? (construct ? CONSTRUCT_W : INDICATOR_W),
    height: node.measured.height ?? (construct ? CONSTRUCT_H : INDICATOR_H),
  };
}

/**
 * A closed arrowhead whose head is `length` px long on screen. React Flow draws the head in 5 of
 * the marker's 20 units (8 across), so the marker box is four times the head length; at the old
 * box sizes (9-14) the head was 2-3.5 px and the direction was hard to read.
 */
function arrowHead(length: number, color = "var(--xy-edge-stroke)"): EdgeMarker {
  return {
    type: MarkerType.ArrowClosed,
    width: length * 4,
    height: length * 4,
    markerUnits: "userSpaceOnUse",
    strokeWidth: 1.4,
    // Same colour as the line; React Flow's own default is a light grey whatever the theme.
    color,
  };
}

const LABEL_AT = { path: 0.42, outer: 0.5, moderation: 0.58, covariance: 0.5 } as const;

/** A straight arrow from outline to outline, with its number set on the line. */
function LinkEdgeView({ id, source, target, markerStart, markerEnd, data, selected }: EdgeProps<LinkEdge>) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  if (!from || !to) return null;
  if (data?.arc) {
    return (
      <BaseEdge
        id={id}
        path={data.arc}
        markerStart={markerStart}
        markerEnd={markerEnd}
        interactionWidth={0}
      />
    );
  }
  const a = boxOf(from);
  const b = boxOf(to);
  const start = outlinePoint(a, from.type === "construct" ? "ellipse" : "rect", centre(b));
  const end = outlinePoint(b, to.type === "construct" ? "ellipse" : "rect", centre(a), 2);
  const label = along(start, end, data?.at ?? LABEL_AT[data?.kind ?? "path"]);
  const classes = ["edge-label", data?.kind ?? "path"];
  if (data?.dashed) classes.push("non-sig");
  if (selected) classes.push("selected");
  return (
    <>
      <BaseEdge
        id={id}
        path={`M ${start.x},${start.y} L ${end.x},${end.y}`}
        markerEnd={markerEnd}
        interactionWidth={data?.kind === "path" ? 22 : 0}
        style={{
          ...(data?.color ? { stroke: data.color } : {}),
          strokeWidth: data?.weight ?? 1,
          strokeDasharray: data?.kind === "moderation" ? "2 4" : data?.dashed ? "6 4" : undefined,
        }}
      />
      {data?.text && (
        <EdgeLabelRenderer>
          <div
            className={classes.join(" ")}
            style={{ transform: `translate(-50%, -50%) translate(${label.x}px, ${label.y}px)` }}
          >
            {data.text}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes = { construct: ConstructNode, indicator: IndicatorNode };
const edgeTypes = { link: LinkEdgeView };

function commonName(indicators: string[]): string {
  const first = indicators[0] ?? "";
  const match = /^(.*?)[\s_.-]*\d+$/.exec(first);
  const prefix = match?.[1]?.trim();
  if (prefix && indicators.every((indicator) => indicator.startsWith(prefix))) return prefix.toUpperCase();
  return indicators.length === 1 ? first.toUpperCase() : "K";
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName);
}

/** The app's own theme (View > Theme sets data-theme on <html>), not the OS one. */
function subscribeTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
function readTheme(): "light" | "dark" {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

const ALIGN_GROUPS: AlignMode[][] = [
  ["left", "center", "right"],
  ["top", "middle", "bottom"],
  ["distribute-h", "distribute-v"],
];

/** Ratakan: line up or space out the selected constructs (Ctrl+click or Shift+drag to select). */
function AlignMenu({ count }: { count: number }) {
  const { t } = useTranslation();
  const align = useStore((s) => s.alignConstructs);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const close = (event: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as globalThis.Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const enabled = count >= 2;
  return (
    <div className="menu-wrap" ref={wrap}>
      <button
        className="btn-icon"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={!enabled}
        title={enabled ? t("canvas.align_hint", { count }) : t("canvas.align_need")}
        onClick={() => setOpen((v) => !v)}
      >
        <IconAlign />
        <span className="compact-label">{t("canvas.align")}</span>
        <IconChevronDown />
      </button>
      {open && (
        <div className="menu menu-left align-menu" role="menu" aria-label={t("canvas.align")}>
          {ALIGN_GROUPS.map((group, gi) => (
            <div key={gi} className={gi > 0 ? "menu-group" : undefined}>
              {group.map((mode, i) => {
                const needsThree = mode.startsWith("distribute");
                return (
                  <button
                    key={mode}
                    ref={gi === 0 && i === 0 ? first : undefined}
                    role="menuitem"
                    className="menu-item"
                    disabled={needsThree && count < 3}
                    onClick={() => {
                      align(mode);
                      setOpen(false);
                    }}
                  >
                    <strong>{t(`canvas.align_${mode.replace("-", "_")}`)}</strong>
                    {needsThree && count < 3 && <span>{t("canvas.align_need_three")}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const COLORS_KEY = "sematrix-canvas-colors";
const LABELS_KEY = "sematrix-canvas-labels";

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const saved = localStorage.getItem(key);
    return saved === null ? fallback : saved === "1";
  } catch {
    return fallback;
  }
}

function useFlag(key: string, fallback: boolean): [boolean, (value: boolean) => void] {
  const [value, setValue] = useState(() => readFlag(key, fallback));
  const set = useCallback(
    (next: boolean) => {
      setValue(next);
      try {
        localStorage.setItem(key, next ? "1" : "0");
      } catch {
        // A view preference only; the canvas works without it.
      }
    },
    [key],
  );
  return [value, set];
}

type DisplayOption = { key: string; label: string; hint: string; on: boolean; set: (v: boolean) => void };

/** Tampilan: what the diagram shows (result numbers, construct colours, variable labels). */
function DisplayMenu({ options }: { options: DisplayOption[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const close = (event: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as globalThis.Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="menu-wrap" ref={wrap}>
      <button
        className="btn-icon"
        aria-haspopup="menu"
        aria-expanded={open}
        title={t("canvas.display_hint")}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{t("canvas.display")}</span>
        <IconChevronDown />
      </button>
      {open && (
        <div className="menu display-menu" role="menu" aria-label={t("canvas.display")}>
          {options.map((option, i) => (
            <button
              key={option.key}
              ref={i === 0 ? first : undefined}
              role="menuitemcheckbox"
              aria-checked={option.on}
              className="menu-item menu-check"
              onClick={() => option.set(!option.on)}
            >
              <span className="menu-tick" aria-hidden="true">
                {option.on && <IconCheck />}
              </span>
              <strong>{option.label}</strong>
              <span>{option.hint}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Flow() {
  const { t } = useTranslation();
  const flow = useReactFlow();
  const constructs = useStore((s) => s.constructs);
  const paths = useStore((s) => s.paths);
  const moderations = useStore((s) => s.moderations);
  const covariances = useStore((s) => s.covariances);
  const layout = useStore((s) => s.layout);
  const selected = useStore((s) => s.selectedConstruct);
  const selection = useStore((s) => s.selectedConstructs);
  const selectedPath = useStore((s) => s.selectedPath);
  const results = useStore((s) => s.results);
  const resultVariants = useStore((s) => s.resultVariants);
  const activeVariant = useStore((s) => s.activeVariant);
  const variantCount = useStore((s) => s.variants.length);
  const canvasCommand = useStore((s) => s.canvasCommand);
  const currentRuns = useCurrentResults();
  const hasData = useStore((s) => s.dataset !== null);
  const tool = useStore((s) => s.tool);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const fitRequest = useStore((s) => s.fitRequest);
  const visible = useStore((s) => s.view === "model");
  const actions = useStore((s) => s);
  const [showResults, setShowResults] = useState(true);
  const [showColors, setShowColors] = useFlag(COLORS_KEY, true);
  const [showLabels, setShowLabels] = useFlag(LABELS_KEY, true);
  const columnLabels = useStore((s) => s.dataset?.options?.column_labels);
  const [snap, setSnap] = useState(false);
  const appTheme = useSyncExternalStore(subscribeTheme, readTheme);
  // One hue per construct, by its place in the model, so renaming keeps the colour.
  const palette = useMemo(() => {
    const map = new Map<string, ConstructColors>();
    if (!showColors) return map;
    constructs.forEach((construct, i) => map.set(construct.id, constructColors(hueAt(i), appTheme)));
    return map;
  }, [constructs, showColors, appTheme]);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  // Zoom to the whole model when asked (auto-group, tidy up). If the canvas is hidden at that
  // moment it has no size, so the fit waits until it is shown again.
  const fitted = useRef(0);
  useEffect(() => {
    if (!visible || fitted.current === fitRequest) return;
    const timer = setTimeout(() => {
      fitted.current = fitRequest;
      // The whole model, always: a clipped diagram hides paths. The wheel zooms in.
      void flow.fitView({ padding: 0.08, maxZoom: 1.6, duration: 200 });
    }, 80);
    return () => clearTimeout(timer);
  }, [fitRequest, visible, flow]);

  // Diagram zoom from the View menu or Ctrl+plus/minus/0.
  const handled = useRef(0);
  useEffect(() => {
    if (!visible || !canvasCommand || handled.current === canvasCommand.seq) return;
    handled.current = canvasCommand.seq;
    if (canvasCommand.kind === "zoom-in") void flow.zoomIn({ duration: 150 });
    else if (canvasCommand.kind === "zoom-out") void flow.zoomOut({ duration: 150 });
    else void flow.fitView({ padding: 0.12, maxZoom: 1.6, duration: 200 });
  }, [canvasCommand, visible, flow]);

  useEffect(() => {
    if (!visible) return;
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return;
      const key = event.key.toLowerCase();
      if (event.ctrlKey && key === "z" && !event.shiftKey) {
        event.preventDefault();
        void actions.undo();
      } else if (event.ctrlKey && (key === "y" || (key === "z" && event.shiftKey))) {
        event.preventDefault();
        void actions.redo();
      } else if (event.ctrlKey && (key === "=" || key === "+")) {
        event.preventDefault();
        actions.canvas("zoom-in");
      } else if (event.ctrlKey && key === "-") {
        event.preventDefault();
        actions.canvas("zoom-out");
      } else if (event.ctrlKey && key === "0") {
        event.preventDefault();
        actions.canvas("fit");
      } else if (!event.ctrlKey && !event.altKey && key === "v") {
        actions.setTool("select");
      } else if (!event.ctrlKey && !event.altKey && key === "j") {
        actions.setTool("path");
      } else if (key === "escape") {
        actions.setTool("select");
      } else if (key === "f2" && useStore.getState().selectedConstruct) {
        actions.setEditing(useStore.getState().selectedConstruct);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, actions]);

  const overlay = useMemo(
    // Only results of this variant, this model and this data are drawn (lib/currency.ts).
    () => buildOverlay(currentRuns, () => true, constructs),
    [currentRuns, constructs],
  );
  const variantHasResults = results.some(
    (r) => r.kind !== "data.describe" && (resultVariants[r.result_id] ?? activeVariant) === activeVariant,
  );
  const draw = showResults && overlay.source !== null;

  const nodes = useMemo(() => {
    const list: Node[] = [];
    const placed = placeIndicators(constructs, paths, layout);
    for (const construct of constructs) {
      const position = layout[construct.id] ?? { x: 0, y: 0 };
      const r2 = overlay.r2.get(construct.id);
      list.push({
        id: construct.id,
        type: "construct",
        position,
        selected: selection.includes(construct.id),
        width: CONSTRUCT_W,
        height: CONSTRUCT_H,
        data: {
          label: construct.id,
          display: showLabels && construct.label?.trim() ? construct.label.trim() : null,
          colors: palette.get(construct.id) ?? null,
          endogenous: paths.some((path) => path.to === construct.id),
          r2: draw && r2 !== undefined ? formatNumber(r2) : null,
          empty: construct.indicators.length === 0 && !construct.higher_order,
          dropping: dropTarget === construct.id,
        } satisfies ConstructData,
      });
      const spots = placed.get(construct.id) ?? [];
      construct.indicators.forEach((indicator, i) => {
        list.push({
          id: `ind:${indicator}`,
          type: "indicator",
          position: spots[i] ?? position,
          width: INDICATOR_W,
          height: INDICATOR_H,
          // Draggable on its own; the spot is kept as an offset, so it still follows its construct.
          draggable: true,
          selectable: false,
          deletable: false,
          data: {
            label: indicator,
            title: columnLabels?.[indicator] ? `${indicator}: ${columnLabels[indicator]}` : indicator,
            colors: palette.get(construct.id) ?? null,
          } satisfies IndicatorData,
        });
      });
    }
    return list;
  }, [constructs, paths, layout, selection, overlay, draw, dropTarget, palette, showLabels, columnLabels]);

  const edges = useMemo(() => {
    const list: Edge[] = [];
    for (const path of paths) {
      const found = draw ? overlay.paths.get(pathKey(path.from, path.to)) : undefined;
      list.push({
        id: `path:${path.from}>${path.to}`,
        type: "link",
        source: path.from,
        target: path.to,
        selected: selectedPath?.from === path.from && selectedPath.to === path.to,
        className: "path-edge",
        markerEnd: arrowHead(9),
        data: {
          kind: "path",
          text: found
            ? found.p != null
              ? `${formatNumber(found.value)} (${formatNumber(found.p)})`
              : formatNumber(found.value)
            : null,
          // A dashed line is not significant; line weight follows the size of the coefficient.
          dashed: found?.p != null && !isSignificant(found.p, overlay),
          weight: found ? 1.2 + 2.6 * Math.min(1, Math.abs(found.value)) : 1.4,
        } satisfies LinkData,
      });
    }
    // A moderator points at the dependent construct of the path it moderates; the label is the
    // interaction effect "<iv> x <moderator>" (two-stage by default).
    for (const m of moderations) {
      const [iv, dv] = m.path;
      if (!iv || !dv) continue;
      const found = draw ? overlay.paths.get(pathKey(interactionTerm(m), dv)) : undefined;
      list.push({
        id: `mod:${m.id}`,
        type: "link",
        source: m.moderator,
        target: dv,
        className: "moderation-edge",
        selectable: false,
        deletable: false,
        focusable: false,
        markerEnd: arrowHead(8, "var(--moderation)"),
        data: {
          kind: "moderation",
          text: found
            ? `${interactionTerm(m)}: ${formatNumber(found.value)}${found.p != null ? ` (${formatNumber(found.p)})` : ""}`
            : `× ${iv}`,
          dashed: true,
          weight: 1.2,
        } satisfies LinkData,
      });
    }
    // Higher-order construct -> its dimensions (two-stage, Mode A by default).
    for (const construct of constructs) {
      for (const child of construct.higher_order?.children ?? []) {
        const value = draw ? overlay.outer.get(child) : undefined;
        list.push({
          id: `hoc:${construct.id}>${child}`,
          type: "link",
          source: construct.id,
          target: child,
          className: "outer-edge",
          selectable: false,
          deletable: false,
          focusable: false,
          markerEnd: arrowHead(7, "var(--graphite)"),
          data: {
            kind: "outer",
            text: value !== undefined ? formatNumber(value) : null,
            dashed: false,
            weight: 1.2,
          } satisfies LinkData,
        });
      }
    }
    for (const construct of constructs) {
      const formative = construct.mode === "formative";
      const tint = palette.get(construct.id);
      for (const indicator of construct.indicators) {
        const value = draw ? overlay.outer.get(indicator) : undefined;
        list.push({
          id: `outer:${indicator}`,
          type: "link",
          // Reflective: construct -> indicator. Formative: indicator -> construct.
          source: formative ? `ind:${indicator}` : construct.id,
          target: formative ? construct.id : `ind:${indicator}`,
          className: "outer-edge",
          selectable: false,
          deletable: false,
          focusable: false,
          markerEnd: arrowHead(6.5, tint?.line ?? "var(--graphite)"),
          data: {
            kind: "outer",
            text: value !== undefined ? formatNumber(value) : null,
            dashed: false,
            weight: 1,
            ...(tint ? { color: tint.tintLine } : {}),
          } satisfies LinkData,
        });
      }
    }
    const boxes = diagramBoxes(constructs, paths, layout);
    for (const { a, b, arc } of covarianceArcs(constructs, covariances, boxes)) {
      const marker = arrowHead(6, "var(--graphite)");
      list.push({
        id: `cov:${JSON.stringify([a, b])}`,
        type: "link",
        source: `ind:${a}`,
        target: `ind:${b}`,
        className: "covariance-edge",
        selectable: false,
        deletable: false,
        focusable: false,
        markerStart: { ...marker, orient: "auto-start-reverse" },
        markerEnd: marker,
        data: {
          kind: "covariance",
          text: null,
          dashed: false,
          weight: 1,
          arc: arcPath(arc),
        } satisfies LinkData,
      });
    }
    // Paths were pushed first, so they keep their usual spot and the other labels give way.
    const links: LabelledLink[] = [];
    for (const edge of list) {
      const data = edge.data as LinkData;
      if (!data.text) continue;
      const find = (node: string) =>
        node.startsWith("ind:") ? boxes.indicators.get(node.slice(4)) : boxes.constructs.get(node);
      const from = find(edge.source);
      const to = find(edge.target);
      if (!from || !to) continue;
      links.push({
        id: edge.id,
        from,
        to,
        fromShape: edge.source.startsWith("ind:") ? "rect" : "ellipse",
        toShape: edge.target.startsWith("ind:") ? "rect" : "ellipse",
        text: data.text,
        at: LABEL_AT[data.kind],
      });
    }
    const spots = labelSpots(links, boxes);
    return list.map((edge) =>
      spots.has(edge.id) ? { ...edge, data: { ...edge.data, at: spots.get(edge.id) } } : edge,
    );
  }, [constructs, paths, moderations, covariances, layout, overlay, draw, selectedPath, palette]);

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      // Selection changes arrive one node at a time; gather them so Ctrl+click and Shift+drag
      // build up a multi-selection (used by Ratakan).
      let picked: string[] | null = null;
      for (const change of changes) {
        if (change.type === "add" || change.type === "replace") continue;
        if (change.id.startsWith("ind:")) {
          if (change.type === "position" && change.position) {
            actions.moveIndicator(change.id.slice(4), change.position);
          }
          continue;
        }
        if (change.type === "position" && change.position) {
          actions.moveConstruct(change.id, change.position);
        } else if (change.type === "select") {
          picked ??= [...useStore.getState().selectedConstructs];
          const at = picked.indexOf(change.id);
          if (change.selected && at < 0) picked.push(change.id);
          else if (!change.selected && at >= 0) picked.splice(at, 1);
        } else if (change.type === "remove") {
          void actions.removeConstruct(change.id);
        }
      }
      if (picked) actions.setConstructSelection(picked);
    },
    [actions],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      for (const change of changes) {
        if (change.type === "add" || change.type === "replace") continue;
        if (!change.id.startsWith("path:")) continue;
        const [from, to] = change.id.slice(5).split(">");
        if (!from || !to) continue;
        if (change.type === "select") {
          const current = useStore.getState().selectedPath;
          if (change.selected) actions.selectPath({ from, to });
          else if (current && current.from === from && current.to === to) actions.selectPath(null);
        } else if (change.type === "remove") {
          void actions.removePath(from, to);
        }
      }
    },
    [actions],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (connection.source && connection.target) void actions.addPath(connection.source, connection.target);
    },
    [actions],
  );

  function constructUnder(event: DragEvent<HTMLDivElement>): string | null {
    for (const element of document.elementsFromPoint(event.clientX, event.clientY)) {
      const id = (element as HTMLElement).dataset?.constructId;
      if (id !== undefined) return id;
    }
    return null;
  }

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    const target = constructUnder(event);
    setDropTarget((current) => (current === target ? current : target));
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    const raw = event.dataTransfer.getData(DRAG_TYPE);
    setDropTarget(null);
    if (!raw) return;
    event.preventDefault();
    const indicators = JSON.parse(raw) as string[];
    const target = constructUnder(event);
    if (target) {
      void actions.addIndicators(target, indicators);
      return;
    }
    const point = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    void actions.addConstruct(commonName(indicators), indicators, {
      x: point.x - CONSTRUCT_W / 2,
      y: point.y - CONSTRUCT_H / 2,
    });
  }

  async function addEmpty() {
    const pane = document.querySelector(".canvas .react-flow")?.getBoundingClientRect();
    const middle = pane
      ? { x: pane.left + pane.width / 2, y: pane.top + pane.height / 2 }
      : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const point = flow.screenToFlowPosition(middle);
    const taken = Object.entries(useStore.getState().layout)
      .filter(([key]) => !isIndicatorKey(key))
      .map(([, p]) => p);
    // Do not stack new constructs exactly on top of each other.
    const shift = taken.filter((p) => Math.abs(p.x - (point.x - CONSTRUCT_W / 2)) < 30).length * 28;
    const id = await actions.addConstruct(t("canvas.new_name"), [], {
      x: point.x - CONSTRUCT_W / 2 + shift,
      y: point.y - CONSTRUCT_H / 2 + shift,
    });
    actions.setEditing(id);
  }

  function removeSelected() {
    if (selectedPath) void actions.removePath(selectedPath.from, selectedPath.to);
    else if (selected) void actions.removeConstruct(selected);
  }

  async function onNodeContextMenu(event: ReactMouseEvent, node: Node) {
    event.preventDefault();
    if (node.type !== "construct") return;
    const construct = constructs.find((c) => c.id === node.id);
    if (!construct) return;
    actions.selectConstruct(node.id);
    const items: ContextMenuItem[] = [
      { id: "rename", label: t("context.rename") },
      { type: "separator" },
      {
        type: "radio",
        id: "mode:reflective",
        label: t("model.mode.reflective"),
        checked: construct.mode === "reflective",
        enabled: !construct.higher_order,
      },
      {
        type: "radio",
        id: "mode:formative",
        label: t("model.mode.formative"),
        checked: construct.mode === "formative",
        enabled: !construct.higher_order,
      },
      {
        type: "radio",
        id: "mode:single_item",
        label: t("model.mode.single_item"),
        checked: construct.mode === "single_item",
        enabled: !construct.higher_order && construct.indicators.length <= 1,
      },
      { type: "separator" },
      { id: "delete", label: t("context.delete_construct") },
    ];
    const choice = await window.sematrix.showContextMenu(items);
    if (choice === "rename") actions.setEditing(node.id);
    else if (choice === "delete") await actions.removeConstruct(node.id);
    else if (choice?.startsWith("mode:")) {
      await actions.setMode(node.id, choice.slice(5) as ConstructMode);
    }
  }

  async function onEdgeContextMenu(event: ReactMouseEvent, edge: Edge) {
    event.preventDefault();
    if (!edge.id.startsWith("path:")) return;
    const [from, to] = edge.id.slice(5).split(">");
    if (!from || !to) return;
    actions.selectPath({ from, to });
    const choice = await window.sematrix.showContextMenu([
      { id: "reverse", label: t("context.reverse_path") },
      { id: "delete", label: t("context.delete_path") },
    ]);
    if (choice === "reverse" && from !== to) {
      await actions.removePath(from, to);
      await actions.addPath(to, from);
    } else if (choice === "delete") {
      await actions.removePath(from, to);
    }
  }

  async function onPaneContextMenu(event: MouseEvent | ReactMouseEvent) {
    event.preventDefault();
    const { clientX, clientY } = event;
    const choice = await window.sematrix.showContextMenu([
      { id: "add", label: t("context.add_construct"), enabled: hasData },
      { id: "group", label: t("canvas.group"), enabled: hasData },
      { id: "tidy", label: t("canvas.tidy"), enabled: !empty },
      { type: "separator" },
      { id: "fit", label: t("canvas.fit"), enabled: !empty },
      { type: "checkbox", id: "snap", label: t("canvas.snap"), checked: snap },
    ]);
    if (choice === "add") {
      const point = flow.screenToFlowPosition({ x: clientX, y: clientY });
      const id = await actions.addConstruct(t("canvas.new_name"), [], {
        x: point.x - CONSTRUCT_W / 2,
        y: point.y - CONSTRUCT_H / 2,
      });
      actions.setEditing(id);
    } else if (choice === "group") {
      await actions.autoGroup();
    } else if (choice === "tidy") {
      actions.autoLayout();
    } else if (choice === "fit") {
      actions.canvas("fit");
    } else if (choice === "snap") {
      setSnap((v) => !v);
    }
  }

  async function exportDiagram(format: "svg" | "png") {
    const svg = buildDiagramSvg(constructs, paths, layout, draw ? overlay : null, covariances, showLabels);
    if (!svg) return;
    if (format === "svg") {
      await window.sematrix.saveExportFile({
        defaultName: "sematrix-model.svg",
        ext: "svg",
        filterName: "SVG Vector",
        data: svg,
      });
    } else {
      const dataUrl = await svgToPngDataUrl(svg, 2);
      await window.sematrix.saveExportFile({
        defaultName: "sematrix-model.png",
        ext: "png",
        filterName: "PNG Image",
        data: dataUrl,
        isDataUrl: true,
      });
    }
  }

  const empty = constructs.length === 0;

  return (
    <div
      className={`canvas tool-${tool}`}
      onDragOver={onDragOver}
      onDragLeave={() => setDropTarget(null)}
      onDrop={onDrop}
    >
      <div className="toolbar" role="toolbar" aria-label={t("canvas.toolbar")}>
        <div className="segmented" role="group">
          <button
            className={tool === "select" ? "on btn-icon" : "btn-icon"}
            aria-pressed={tool === "select"}
            aria-label={t("canvas.tool_select")}
            title={`${t("canvas.tool_select_hint")} (V)`}
            onClick={() => actions.setTool("select")}
          >
            <IconCursor />
            <span className="narrow-label">{t("canvas.tool_select")}</span>
          </button>
          <button
            className={tool === "path" ? "on btn-icon" : "btn-icon"}
            aria-pressed={tool === "path"}
            aria-label={t("canvas.tool_path")}
            title={`${t("canvas.tool_path_hint")} (J)`}
            onClick={() => actions.setTool("path")}
            disabled={constructs.length < 2}
          >
            <IconPath />
            <span className="narrow-label">{t("canvas.tool_path")}</span>
          </button>
        </div>
        <span className="sep" />
        <button
          className="btn-icon"
          onClick={() => void addEmpty()}
          disabled={!hasData}
          title={t("canvas.add")}
          aria-label={t("canvas.new_name")}
        >
          <IconPlusCircle />
          <span className="tight-label">{t("canvas.new_name")}</span>
        </button>
        <button
          className="btn-icon"
          onClick={() => void actions.autoGroup()}
          disabled={!hasData}
          title={t("canvas.group")}
          aria-label={t("canvas.group_short")}
        >
          <IconGroup />
          <span className="tight-label">{t("canvas.group_short")}</span>
        </button>
        <button
          className="btn-icon"
          onClick={() => actions.autoLayout()}
          disabled={empty}
          title={t("canvas.tidy")}
        >
          <IconLayout />
          <span className="compact-label">{t("canvas.tidy")}</span>
        </button>
        <AlignMenu count={selection.length} />
        <span className="sep" />
        <button
          className="btn-icon-only"
          onClick={() => void actions.undo()}
          disabled={!canUndo}
          title={`${t("canvas.undo")} (Ctrl+Z)`}
          aria-label={t("canvas.undo")}
        >
          <IconUndo />
        </button>
        <button
          className="btn-icon-only"
          onClick={() => void actions.redo()}
          disabled={!canRedo}
          title={`${t("canvas.redo")} (Ctrl+Y)`}
          aria-label={t("canvas.redo")}
        >
          <IconRedo />
        </button>
        <button
          className="btn-icon-only"
          onClick={removeSelected}
          disabled={!selected && !selectedPath}
          title={`${t("canvas.delete")} (Del)`}
          aria-label={t("canvas.delete")}
        >
          <IconTrash />
        </button>
        <button
          className="btn-icon-only"
          onClick={() => actions.canvas("fit")}
          disabled={empty}
          title={`${t("canvas.fit")} (Ctrl+0)`}
          aria-label={t("canvas.fit")}
        >
          <IconFit />
        </button>
        <button
          className={snap ? "btn-icon-only on-soft" : "btn-icon-only"}
          aria-pressed={snap}
          onClick={() => setSnap((v) => !v)}
          title={t("canvas.snap")}
          aria-label={t("canvas.snap")}
        >
          <IconGrid />
        </button>
        <span className="sep" />
        <label className="export-pick" title={t("canvas.export_diagram")}>
          <IconDownload />
          <select
            aria-label={t("canvas.export_diagram")}
            disabled={empty}
            value=""
            onChange={(e) => void exportDiagram(e.target.value === "png" ? "png" : "svg")}
          >
            <option value="" disabled>
              {t("canvas.export_short")}
            </option>
            <option value="svg">SVG</option>
            <option value="png">PNG</option>
          </select>
        </label>
        <span className="grow" />
        <DisplayMenu
          options={[
            {
              key: "results",
              label: t("canvas.show_results"),
              hint: t("canvas.show_results_hint"),
              on: showResults,
              set: setShowResults,
            },
            {
              key: "colors",
              label: t("canvas.show_colors"),
              hint: t("canvas.show_colors_hint"),
              on: showColors,
              set: setShowColors,
            },
            {
              key: "labels",
              label: t("canvas.show_labels"),
              hint: t("canvas.show_labels_hint"),
              on: showLabels,
              set: setShowLabels,
            },
          ]}
        />
      </div>
      {tool === "path" && <p className="canvas-note">{t("canvas.path_mode_hint")}</p>}
      {tool !== "path" && overlay.source === null && !empty && variantHasResults && (
        <p className="canvas-note">{t("canvas.stale")}</p>
      )}
      {tool !== "path" && !empty && !variantHasResults && variantCount > 1 && results.length > 0 && (
        <p className="canvas-note">{t("canvas.variant_not_run")}</p>
      )}
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeDragStart={() => actions.checkpoint()}
        onNodeDoubleClick={(_event, node) => {
          if (node.type === "construct") actions.setEditing(node.id);
        }}
        onPaneClick={() => {
          actions.selectConstruct(null);
          actions.selectPath(null);
        }}
        onNodeContextMenu={(event, node) => void onNodeContextMenu(event, node)}
        onEdgeContextMenu={(event, edge) => void onEdgeContextMenu(event, edge)}
        onPaneContextMenu={(event) => void onPaneContextMenu(event)}
        isValidConnection={(connection) =>
          connection.source !== connection.target &&
          !String(connection.source).startsWith("ind:") &&
          !String(connection.target).startsWith("ind:")
        }
        nodesDraggable={tool === "select"}
        snapToGrid={snap}
        snapGrid={[16, 16]}
        connectionLineType={ConnectionLineType.Straight}
        deleteKeyCode={["Delete", "Backspace"]}
        colorMode={appTheme}
        minZoom={0.2}
        maxZoom={2.5}
        proOptions={{ hideAttribution: true }}
      >
        {/* Plain paper like a journal figure; the dots appear only while snapping, on the same 16px grid. */}
        {snap && <Background variant={BackgroundVariant.Dots} gap={16} size={1.2} />}
        <Controls showInteractive={false} position="bottom-right" />
      </ReactFlow>
      {empty && (
        <div className="canvas-empty">
          {hasData ? (
            <>
              <h2>{t("canvas.empty_title")}</h2>
              <ol>
                <li>{t("canvas.step_1")}</li>
                <li>{t("canvas.step_2")}</li>
                <li>{t("canvas.step_3")}</li>
              </ol>
              <button className="primary-soft btn-icon pointer" onClick={() => void actions.autoGroup()}>
                <IconGroup />
                <span>{t("canvas.group")}</span>
              </button>
            </>
          ) : (
            <h2>{t("canvas.hint_no_data")}</h2>
          )}
        </div>
      )}
    </div>
  );
}

export function Canvas() {
  return (
    <ReactFlowProvider>
      <Flow />
    </ReactFlowProvider>
  );
}
