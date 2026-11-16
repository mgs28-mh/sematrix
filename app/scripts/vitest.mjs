// Runs vitest from this app folder with an upper-case drive letter.
// On Windows a cwd such as "d:\project\..." (VS Code terminal, Git Bash) makes vitest load itself
// twice, and every suite then fails with "Cannot read properties of undefined (reading 'config')".
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const upper = (p) => p.replace(/^[a-z]:/, (d) => d.toUpperCase());
const appDir = upper(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."));
const cli = path.join(appDir, "node_modules", "vitest", "vitest.mjs");

const run = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], { cwd: appDir, stdio: "inherit" });
process.exit(run.status ?? 1);
