// ADR-060: the app was called SEMora up to 0.2.0. Its installer used a different appId, so 0.2.0
// stays installed next to SEMatrix and keeps its own folders. On the first start of an installed
// SEMatrix, copy what the user would miss from the old folders. Copy, never move: 0.2.0 still reads
// them. Chromium's own storage (recent files, theme, language) is not copied; its keys were renamed.
import { cpSync, existsSync } from "node:fs";
import path from "node:path";

export const LEGACY_NAME = "SEMora";
export const APP_NAME = "SEMatrix";

/** Project files: saved as .smtr; .semproj (SEMora 0.2.0, same ZIP format) still opens. */
export const PROJECT_EXT = "smtr";
export const PROJECT_EXTENSIONS = [PROJECT_EXT, "semproj"] as const;

export function isProjectFile(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  return PROJECT_EXTENSIONS.some((ext) => lower.endsWith(`.${ext}`));
}

/** Files under %APPDATA%\<name>: the team profile (docs/13) and the window bounds. */
const ROAMING_FILES = ["team-profile.json", "window-state.json"];

/**
 * Copy the team profile, window bounds and autosaved work from the SEMora folders.
 *
 * Runs only while the SEMatrix folder does not exist yet, so a copy never overwrites anything the
 * new app wrote, and it happens once. Returns the paths copied (for the log). Errors are not thrown:
 * a failed copy only means the user starts with defaults.
 */
export function migrateLegacyData(appData: string, localAppData: string): string[] {
  const copied: string[] = [];
  const copy = (from: string, to: string): void => {
    if (!existsSync(from) || existsSync(to)) return;
    try {
      cpSync(from, to, { recursive: true, errorOnExist: true, force: false });
      copied.push(to);
    } catch {
      // Leave the default in place; the old folder is untouched either way.
    }
  };
  const oldRoaming = path.join(appData, LEGACY_NAME);
  const newRoaming = path.join(appData, APP_NAME);
  if (!existsSync(newRoaming)) {
    for (const file of ROAMING_FILES) copy(path.join(oldRoaming, file), path.join(newRoaming, file));
  }
  const newWork = path.join(localAppData, APP_NAME, "work");
  copy(path.join(localAppData, LEGACY_NAME, "work"), newWork);
  return copied;
}
