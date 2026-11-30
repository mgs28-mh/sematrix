// End-to-end smoke test of the built app: Electron -> sidecar -> R, driven through the real
// renderer store. Writes a JSON report and a screenshot, exits non-zero on failure.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import electron from "electron";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repo = path.resolve(appDir, "..");
const outDir = process.env.SEMATRIX_SMOKE_OUT ?? path.join(repo, ".cache", "smoke");
mkdirSync(outDir, { recursive: true });
const report = path.join(outDir, "report.json");
rmSync(report, { force: true });

const env = {
  ...process.env,
  SEMATRIX_SMOKE: "1",
  SEMATRIX_SMOKE_OUT: outDir,
  SEMATRIX_SMOKE_DATA: path.join(repo, "validation", "datasets", "corp_rep.csv"),
  // Built by scripts/make-example.py; skipped when absent.
  SEMATRIX_SMOKE_EXAMPLE: path.join(repo, "examples", "corporate-reputation.semproj"),
};
// Terminals inside VS Code set this, which makes Electron behave like plain Node.
delete env.ELECTRON_RUN_AS_NODE;

// A covered window is throttled: React Flow then never measures its nodes and draws no edges.
const switches = [
  "--disable-backgrounding-occluded-windows",
  "--disable-renderer-backgrounding",
  "--disable-background-timer-throttling",
];
const run = spawnSync(String(electron), [".", ...switches], {
  cwd: appDir,
  stdio: "inherit",
  timeout: 300_000,
  env,
});

if (!existsSync(report)) {
  console.error(`smoke: no report written (electron exit ${run.status})`);
  process.exit(1);
}
const result = JSON.parse(readFileSync(report, "utf8"));
console.log(JSON.stringify(result, null, 1));
process.exit(result.ok ? 0 : 1);
