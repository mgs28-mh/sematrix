// Pure helpers for editing a model. No statistics here.
import type {
  ConstructSpec,
  CovarianceSpec,
  DatasetColumn,
  HypothesisSpec,
  ModelSpec,
  ModelVariant,
  ModerationSpec,
  PathSpec,
} from "../../shared/rpc-types";

/**
 * Group indicators that share a prefix and end in a number (KP1..KP5, comp_1..comp_3) into
 * one reflective construct named after the prefix. Columns without a numbered sibling are left out.
 */
export function autoGroup(columns: DatasetColumn[]): ConstructSpec[] {
  const groups = new Map<string, string[]>();
  for (const column of columns) {
    if (column.type !== "numeric") continue;
    const match = /^(.*?)[\s_.-]*(\d+)$/.exec(column.name);
    const prefix = match?.[1]?.trim();
    if (!prefix) continue;
    const members = groups.get(prefix) ?? [];
    members.push(column.name);
    groups.set(prefix, members);
  }
  const constructs: ConstructSpec[] = [];
  for (const [prefix, indicators] of groups) {
    if (indicators.length >= 2) {
      constructs.push({ id: prefix.toUpperCase(), indicators, mode: "reflective" });
    }
  }
  return constructs;
}

export function toModelSpec(
  constructs: ConstructSpec[],
  paths: PathSpec[],
  moderations: ModerationSpec[] = [],
  hypotheses: HypothesisSpec[] = [],
  covariances: CovarianceSpec[] = [],
): ModelSpec {
  return { version: 1, paradigm: "pls", constructs, paths, covariances, moderations, hypotheses };
}

/** Another variant as the model an analysis compares with: all of it, freed covariances too. */
export function variantModel(
  variant: Pick<ModelVariant, "constructs" | "paths" | "moderations" | "covariances">,
): ModelSpec {
  return toModelSpec(variant.constructs, variant.paths, variant.moderations, [], variant.covariances);
}

/** Mediation routes from -> m1 [-> ...] -> to with 1..4 mediators (graph walk, as the engine). */
export function mediationRoutes(paths: PathSpec[]): string[][] {
  const out: string[][] = [];
  const walk = (route: string[]) => {
    const last = route[route.length - 1];
    for (const p of paths) {
      if (p.from !== last || route.includes(p.to)) continue;
      const next = [...route, p.to];
      if (next.length >= 3) out.push(next);
      if (next.length < 6) walk(next);
    }
  };
  for (const start of new Set(paths.map((p) => p.from))) walk([start]);
  return out;
}

/** H1..Hn for every path (direct) and every moderation, direction positive. */
export function hypothesesFromModel(paths: PathSpec[], moderations: ModerationSpec[]): HypothesisSpec[] {
  const list: HypothesisSpec[] = paths.map((p, i) => ({
    id: `H${i + 1}`,
    type: "direct",
    path: [p.from, p.to],
    direction: "positive",
  }));
  for (const m of moderations) {
    list.push({ id: `H${list.length + 1}`, type: "moderation", moderation: m.id, direction: "positive" });
  }
  return list;
}

/** Keep hypotheses whose path, route or moderation still exists. */
export function pruneHypotheses(
  hypotheses: HypothesisSpec[],
  paths: PathSpec[],
  moderations: ModerationSpec[],
): HypothesisSpec[] {
  const has = (a: string, b: string) => paths.some((p) => p.from === a && p.to === b);
  return hypotheses.filter((h) => {
    if (h.type === "moderation") return moderations.some((m) => m.id === h.moderation);
    const route = h.path ?? [];
    if (route.length < (h.type === "direct" ? 2 : 3)) return false;
    return route.slice(1).every((end, i) => has(route[i] ?? "", end));
  });
}

/** Name of the interaction term in results, as the engine reports it (ModelSpec Moderation.term). */
export function interactionTerm(moderation: ModerationSpec): string {
  return `${moderation.path[0]} x ${moderation.moderator}`;
}

/** Keep only moderations whose path and moderator still exist (after deletes or renames). */
export function pruneModerations(
  moderations: ModerationSpec[],
  constructs: ConstructSpec[],
  paths: PathSpec[],
): ModerationSpec[] {
  const ids = new Set(constructs.map((c) => c.id));
  return moderations.filter(
    (m) =>
      ids.has(m.moderator) &&
      m.moderator !== m.path[0] &&
      m.moderator !== m.path[1] &&
      paths.some((p) => p.from === m.path[0] && p.to === m.path[1]),
  );
}

/** Keep only covariances whose two distinct indicators still belong to the model. */
export function pruneCovariances(
  covariances: CovarianceSpec[],
  constructs: ConstructSpec[],
): CovarianceSpec[] {
  const used = usedIndicators(constructs);
  const seen = new Set<string>();
  const out: CovarianceSpec[] = [];
  for (const cov of covariances) {
    if (cov.a === cov.b || !used.has(cov.a) || !used.has(cov.b)) continue;
    const key = cov.a < cov.b ? `${cov.a}\0${cov.b}` : `${cov.b}\0${cov.a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cov);
  }
  return out;
}

/** Indicators already assigned to a construct. */
export function usedIndicators(constructs: ConstructSpec[]): Set<string> {
  return new Set(constructs.flatMap((construct) => construct.indicators));
}

/** A name that does not collide with existing construct ids. */
export function uniqueId(wanted: string, constructs: ConstructSpec[]): string {
  const taken = new Set(constructs.map((construct) => construct.id));
  const base = wanted.trim() || "K";
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}${n}`)) n += 1;
  return `${base}${n}`;
}
