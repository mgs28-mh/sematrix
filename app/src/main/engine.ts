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
      command: env.SEMORA_PYTHON ?? path.join(paths.repoRoot, ".venv", "Scripts", "python.exe"),
      args: ["-m", "semora"],
      cwd: paths.repoRoot,
      env: {
        SEMORA_TMP: path.join(paths.repoRoot, ".cache", "tmp"),
        // Both default to drive C (%LOCALAPPDATA%, %APPDATA%), also without scripts/dev-env.ps1.
        SEMORA_WORK: env.SEMORA_WORK ?? path.join(paths.repoRoot, ".cache", `work${own}`),
        SEMORA_CONFIG: env.SEMORA_CONFIG ?? path.join(paths.repoRoot, ".cache", `config${own}`),
        SEMORA_LOG_DIR: paths.logDir,
      },
    };
  }
  const res = paths.resourcesPath;
  const rLibrary = path.join(res, "r", "library");
  return {
    command: path.join(res, "orchestrator", "semora-engine.exe"),
    args: [],
    cwd: path.join(res, "orchestrator"),
    env: {
      SEMORA_RSCRIPT: path.join(res, "r", "bin", "x64", "Rscript.exe"),
      SEMORA_RWORKER_DIR: path.join(res, "rworker"),
      // Only the bundled library: never the user's own R packages or profile (docs/13).
      R_LIBS: rLibrary,
      R_LIBS_USER: rLibrary,
      R_LIBS_SITE: rLibrary,
      SEMORA_R_VANILLA: "1",
      SEMORA_LOG_DIR: paths.logDir,
    },
  };
}
