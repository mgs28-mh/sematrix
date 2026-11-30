import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { engineLaunch } from "./engine";
import { APP_NAME, LEGACY_NAME, isProjectFile, migrateLegacyData } from "./legacyData";
import { RotatingLog } from "./log";
import { DEFAULT_BOUNDS, MIN_HEIGHT, MIN_WIDTH, readWindowState, writeWindowState } from "./windowState";

// <repo>\.cache is git-ignored, so a fresh checkout (CI) does not have it yet.
const cacheDir = path.resolve(__dirname, "..", "..", "..", ".cache");
mkdirSync(cacheDir, { recursive: true });
const scratch = mkdtempSync(path.join(cacheDir, "main-test-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

describe("engineLaunch", () => {
  const base = {
    repoRoot: "D:\\repo",
    resourcesPath: "C:\\Users\\Budi Santoso\\AppData\\Local\\Programs\\SEMatrix\\resources",
    logDir: "L:\\logs",
  };

  it("runs the venv Python with job files in the repo cache during development", () => {
    const launch = engineLaunch({ ...base, packaged: false }, {});
    expect(launch.command).toBe(path.join("D:\\repo", ".venv", "Scripts", "python.exe"));
    expect(launch.args).toEqual(["-m", "sematrix"]);
    expect(launch.env.SEMATRIX_TMP).toBe(path.join("D:\\repo", ".cache", "tmp"));
    expect(launch.env.SEMATRIX_LOG_DIR).toBe("L:\\logs");
    expect(launch.env.SEMATRIX_WORK).toBe(path.join("D:\\repo", ".cache", "work"));
    expect(launch.env.SEMATRIX_CONFIG).toBe(path.join("D:\\repo", ".cache", "config"));
    expect(launch.env.R_LIBS).toBeUndefined();
  });

  it("uses the bundled engine, R and library only, when installed", () => {
    const launch = engineLaunch({ ...base, packaged: true }, {});
    const res = base.resourcesPath;
    expect(launch.command).toBe(path.join(res, "orchestrator", "sematrix-engine.exe"));
    expect(launch.args).toEqual([]);
    expect(launch.env.SEMATRIX_RSCRIPT).toBe(path.join(res, "r", "bin", "x64", "Rscript.exe"));
    expect(launch.env.SEMATRIX_RWORKER_DIR).toBe(path.join(res, "rworker"));
    for (const key of ["R_LIBS", "R_LIBS_USER", "R_LIBS_SITE"]) {
      expect(launch.env[key]).toBe(path.join(res, "r", "library"));
    }
    expect(launch.env.SEMATRIX_R_VANILLA).toBe("1");
    expect(launch.env.SEMATRIX_TMP).toBeUndefined(); // the engine defaults to %LOCALAPPDATA%\SEMatrix\tmp
  });
});

describe("RotatingLog", () => {
  it("keeps at most five files and starts a fresh one when full", () => {
    const dir = path.join(scratch, "logs");
    const log = new RotatingLog(dir, "app.log", 100, 5);
    for (let i = 0; i < 40; i++) log.write("info", `line ${i} ${"x".repeat(40)}`);
    const file = path.join(dir, "app.log");
    expect(existsSync(file)).toBe(true);
    expect(existsSync(`${file}.4`)).toBe(true);
    expect(existsSync(`${file}.5`)).toBe(false);
    expect(readFileSync(file, "utf8")).toContain("line 39");
  });
});

describe("windowState", () => {
  const display = [{ x: 0, y: 0, width: 1920, height: 1080 }];

  it("saves and restores bounds and maximized state", () => {
    const file = path.join(scratch, "win", "state.json");
    writeWindowState(file, { x: 120, y: 80, width: 1440, height: 900, maximized: true });
    expect(readWindowState(file, display)).toEqual({
      x: 120,
      y: 80,
      width: 1440,
      height: 900,
      maximized: true,
    });
  });

  it("falls back to defaults on missing or corrupt files", () => {
    expect(readWindowState(path.join(scratch, "missing.json"), display)).toEqual(DEFAULT_BOUNDS);
    const bad = path.join(scratch, "bad.json");
    writeFileSync(bad, "{not json", "utf8");
    expect(readWindowState(bad, display)).toEqual(DEFAULT_BOUNDS);
  });

  it("drops off-screen coordinates and clamps below minimum size", () => {
    const file = path.join(scratch, "offscreen.json");
    writeWindowState(file, { x: 4000, y: 3000, width: 400, height: 300, maximized: false });
    expect(readWindowState(file, display)).toEqual({
      width: MIN_WIDTH,
      height: MIN_HEIGHT,
      maximized: false,
    });
  });
});

describe("migrateLegacyData (ADR-060)", () => {
  function setup(name: string): { appData: string; local: string } {
    const root = path.join(scratch, name);
    const appData = path.join(root, "Roaming");
    const local = path.join(root, "Local");
    mkdirSync(path.join(appData, LEGACY_NAME), { recursive: true });
    mkdirSync(path.join(local, LEGACY_NAME, "work", "abc"), { recursive: true });
    writeFileSync(path.join(appData, LEGACY_NAME, "team-profile.json"), '{"v":1}');
    writeFileSync(path.join(appData, LEGACY_NAME, "window-state.json"), '{"width":1200}');
    writeFileSync(path.join(local, LEGACY_NAME, "work", "abc", "autosave.semproj"), "x");
    return { appData, local };
  }

  it("copies the profile, window state and work folder once, leaving the old ones", () => {
    const { appData, local } = setup("fresh");
    const copied = migrateLegacyData(appData, local);
    expect(copied).toHaveLength(3);
    expect(readFileSync(path.join(appData, APP_NAME, "team-profile.json"), "utf8")).toBe('{"v":1}');
    expect(existsSync(path.join(appData, APP_NAME, "window-state.json"))).toBe(true);
    expect(existsSync(path.join(local, APP_NAME, "work", "abc", "autosave.semproj"))).toBe(true);
    expect(existsSync(path.join(appData, LEGACY_NAME, "team-profile.json"))).toBe(true);
    expect(migrateLegacyData(appData, local)).toEqual([]);
  });

  it("never overwrites what the new app already wrote", () => {
    const { appData, local } = setup("existing");
    mkdirSync(path.join(appData, APP_NAME), { recursive: true });
    writeFileSync(path.join(appData, APP_NAME, "team-profile.json"), '{"v":2}');
    mkdirSync(path.join(local, APP_NAME, "work"), { recursive: true });
    expect(migrateLegacyData(appData, local)).toEqual([]);
    expect(readFileSync(path.join(appData, APP_NAME, "team-profile.json"), "utf8")).toBe('{"v":2}');
    expect(existsSync(path.join(local, APP_NAME, "work", "abc"))).toBe(false);
  });

  it("does nothing without a SEMora install", () => {
    const root = path.join(scratch, "none");
    expect(migrateLegacyData(path.join(root, "Roaming"), path.join(root, "Local"))).toEqual([]);
  });
});

describe("isProjectFile (ADR-060)", () => {
  it("accepts .smtr and the SEMora .semproj, in any case", () => {
    expect(isProjectFile("C:\\Users\\Budi Santoso\\Dokumen\\studi.smtr")).toBe(true);
    expect(isProjectFile("D:\\lama\\STUDI.SEMPROJ")).toBe(true);
    expect(isProjectFile("D:\\data\\survei.csv")).toBe(false);
    expect(isProjectFile("D:\\data\\studi.smtr.lock")).toBe(false);
  });
});
