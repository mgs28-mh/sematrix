// How to start the engine (Python orchestrator) in development and in the installed app.
// Layout of the installed app: docs/13-packaging-licensing.md.
import path from "node:path";

export interface EngineLaunch {
  command: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
}

export interface EnginePaths {
  packaged: boolean;
  /** Repository root (development) — the folder holding .venv, orchestrator, rworker. */
  repoRoot: string;
  /** Electron's process.resourcesPath (installed app). */
  resourcesPath: string;
  /** The smoke test gets autosave and profile folders of its own. */
  smoke?: boolean;
  /** Folder for app.log and engine.log. */
  logDir: string;
}

export function engineLaunch(paths: EnginePaths, env: NodeJS.ProcessEnv = process.env): EngineLaunch {
  if (!paths.packaged) {
    const own = paths.smoke ? "-smoke" : "";
    return {
      command: env.SEMATRIX_PYTHON ?? path.join(paths.repoRoot, ".venv", "Scripts", "python.exe"),
      args: ["-m", "sematrix"],
      cwd: paths.repoRoot,
      env: {
        SEMATRIX_TMP: path.join(paths.repoRoot, ".cache", "tmp"),
        // Both default to drive C (%LOCALAPPDATA%, %APPDATA%), also without scripts/dev-env.ps1.
        SEMATRIX_WORK: env.SEMATRIX_WORK ?? path.join(paths.repoRoot, ".cache", `work${own}`),
        SEMATRIX_CONFIG: env.SEMATRIX_CONFIG ?? path.join(paths.repoRoot, ".cache", `config${own}`),
        SEMATRIX_LOG_DIR: paths.logDir,
      },
    };
  }
  const res = paths.resourcesPath;
  const rLibrary = path.join(res, "r", "library");
  return {
    command: path.join(res, "orchestrator", "sematrix-engine.exe"),
    args: [],
    cwd: path.join(res, "orchestrator"),
    env: {
      SEMATRIX_RSCRIPT: path.join(res, "r", "bin", "x64", "Rscript.exe"),
      SEMATRIX_RWORKER_DIR: path.join(res, "rworker"),
      // Only the bundled library: never the user's own R packages or profile (docs/13).
      R_LIBS: rLibrary,
      R_LIBS_USER: rLibrary,
      R_LIBS_SITE: rLibrary,
      SEMATRIX_R_VANILLA: "1",
      SEMATRIX_LOG_DIR: paths.logDir,
    },
  };
}
