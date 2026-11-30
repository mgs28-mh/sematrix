// Recently opened or saved projects, per Windows user. A convenience: losing it loses nothing.
const KEY = "sematrix.recent";
const LIMIT = 6;

export function readRecent(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter((p): p is string => typeof p === "string") : [];
  } catch {
    return [];
  }
}

export function rememberRecent(path: string): void {
  // Snapshots and the bundled example are not the user's projects.
  if (/autosave\.(smtr|semproj)$/i.test(path)) return;
  try {
    const next = [path, ...readRecent().filter((p) => p !== path)].slice(0, LIMIT);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable: the app works without the list.
  }
}
