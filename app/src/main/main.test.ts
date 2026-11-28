import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { engineLaunch } from "./engine";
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
    resourcesPath: "C:\\Users\\Budi Santoso\\AppData\\Local\\Programs\\SEMora\\resources",
    logDir: "L:\\logs",
  };

  it("runs the venv Python with job files in the repo cache during development", () => {
    const launch = engineLaunch({ ...base, packaged: false }, {});
    expect(launch.command).toBe(path.join("D:\\repo", ".venv", "Scripts", "python.exe"));
    expect(launch.args).toEqual(["-m", "semora"]);
    expect(launch.env.SEMORA_TMP).toBe(path.join("D:\\repo", ".cache", "tmp"));
    expect(launch.env.SEMORA_LOG_DIR).toBe("L:\\logs");
    expect(launch.env.SEMORA_WORK).toBe(path.join("D:\\repo", ".cache", "work"));
    expect(launch.env.SEMORA_CONFIG).toBe(path.join("D:\\repo", ".cache", "config"));
    expect(launch.env.R_LIBS).toBeUndefined();
  });

  it("uses the bundled engine, R and library only, when installed", () => {
    const launch = engineLaunch({ ...base, packaged: true }, {});
    const res = base.resourcesPath;
    expect(launch.command).toBe(path.join(res, "orchestrator", "semora-engine.exe"));
    expect(launch.args).toEqual([]);
    expect(launch.env.SEMORA_RSCRIPT).toBe(path.join(res, "r", "bin", "x64", "Rscript.exe"));
    expect(launch.env.SEMORA_RWORKER_DIR).toBe(path.join(res, "rworker"));
    for (const key of ["R_LIBS", "R_LIBS_USER", "R_LIBS_SITE"]) {
      expect(launch.env[key]).toBe(path.join(res, "r", "library"));
    }
    expect(launch.env.SEMORA_R_VANILLA).toBe("1");
    expect(launch.env.SEMORA_TMP).toBeUndefined(); // the engine defaults to %LOCALAPPDATA%\SEMora\tmp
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
