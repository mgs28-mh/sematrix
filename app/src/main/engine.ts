// How to start the engine (Python orchestrator) in development and in the installed app.
// Layout of the installed app: docs/13-packaging-licensing.md.
import { type Os, bundledEngine, bundledRscript, pathFor, venvPython } from "./platform";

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

export function engineLaunch(
  paths: EnginePaths,
  env: NodeJS.ProcessEnv = process.env,
  os: Os = process.platform,
): EngineLaunch {
  const p = pathFor(os);
  if (!paths.packaged) {
    const own = paths.smoke ? "-smoke" : "";
    return {
      command: env.SEMATRIX_PYTHON ?? venvPython(paths.repoRoot, os),
      args: ["-m", "sematrix"],
      cwd: paths.repoRoot,
      env: {
        SEMATRIX_TMP: p.join(paths.repoRoot, ".cache", "tmp"),
        // Both default to the user's folders (drive C on Windows), also without scripts/dev-env.
        SEMATRIX_WORK: env.SEMATRIX_WORK ?? p.join(paths.repoRoot, ".cache", `work${own}`),
        SEMATRIX_CONFIG: env.SEMATRIX_CONFIG ?? p.join(paths.repoRoot, ".cache", `config${own}`),
        SEMATRIX_LOG_DIR: paths.logDir,
      },
    };
  }
  const res = paths.resourcesPath;
  const rLibrary = p.join(res, "r", "library");
  return {
    command: bundledEngine(res, os),
    args: [],
    cwd: p.join(res, "orchestrator"),
    env: {
      SEMATRIX_RSCRIPT: bundledRscript(res, os),
      SEMATRIX_RWORKER_DIR: p.join(res, "rworker"),
      // Only the bundled library: never the user's own R packages or profile (docs/13).
      R_LIBS: rLibrary,
      R_LIBS_USER: rLibrary,
      R_LIBS_SITE: rLibrary,
      SEMATRIX_R_VANILLA: "1",
      SEMATRIX_LOG_DIR: paths.logDir,
    },
  };
}
