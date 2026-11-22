// Column level and role from the import preview (docs/06, W5.1). No statistics here.
import type { ColumnSetting, DatasetColumn } from "../../shared/rpc-types";

export type ColumnRoles = Record<string, ColumnSetting>;
export type ColumnKind = ColumnSetting["kind"];
export type ColumnRole = ColumnSetting["role"];

export const KINDS: ColumnKind[] = ["numeric", "ordinal", "category", "id"];

/** What a level suggests: numbers measure, categories describe the respondents, ids do neither. */
export function roleForKind(kind: ColumnKind, column: DatasetColumn): ColumnRole {
  if (kind === "id") return "ignore";
  if (kind === "category") return "demographic";
  return column.type === "numeric" ? "indicator" : "ignore";
}

/** Text cannot be an indicator: every analysis needs numbers. */
export function rolesFor(column: DatasetColumn): ColumnRole[] {
  return column.type === "numeric"
    ? ["indicator", "demographic", "group", "ignore"]
    : ["demographic", "group", "ignore"];
}

export function defaultKind(column: DatasetColumn): ColumnKind {
  return column.kind ?? (column.type === "numeric" ? "numeric" : "category");
}

/**
 * The preview's starting point. The profile picker on the Data screen edits `demographics`
 * directly, so that list decides who is demographic once it has been set.
 */
export function initialRoles(
  columns: DatasetColumn[],
  saved: ColumnRoles,
  demographics: string[] | null,
): ColumnRoles {
  return Object.fromEntries(
    columns.map((column) => {
      const kind = saved[column.name]?.kind ?? defaultKind(column);
      let role = saved[column.name]?.role ?? roleForKind(kind, column);
      if (demographics?.includes(column.name)) role = "demographic";
      else if (demographics && role === "demographic") role = "ignore";
      return [column.name, { kind, role }];
    }),
  );
}

/** Can the column be used as an indicator? Without a confirmed preview every numeric column can. */
export function isIndicator(column: DatasetColumn, roles: ColumnRoles): boolean {
  return column.type === "numeric" && (roles[column.name]?.role ?? "indicator") === "indicator";
}

/** What Statistik deskriptif describes without a model, once the columns are confirmed. */
export function indicatorNames(columns: DatasetColumn[], roles: ColumnRoles): string[] | null {
  if (Object.keys(roles).length === 0) return null;
  return columns.filter((column) => isIndicator(column, roles)).map((column) => column.name);
}
