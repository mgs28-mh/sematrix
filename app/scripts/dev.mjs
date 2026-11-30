// Development runner: compile main/preload, start Vite, then start Electron pointing at it.
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import electron from "electron";
import { createServer } from "vite";

const require = createRequire(import.meta.url);
// TypeScript 7 no longer exports "typescript/bin/tsc"; take the path from its package.json "bin".
const tsPackage = require.resolve("typescript/package.json");
const tsc = path.join(path.dirname(tsPackage), require(tsPackage).bin.tsc);

const compiled = spawnSync(process.execPath, [tsc, "-p", "tsconfig.node.json"], { stdio: "inherit" });
if (compiled.status !== 0) process.exit(compiled.status ?? 1);

const server = await createServer({ configFile: "vite.config.mts" });
await server.listen();
const url = server.resolvedUrls?.local[0];
if (!url) throw new Error("Vite did not report a local URL");

const env = { ...process.env, SEMATRIX_DEV_URL: url };
// Terminals inside VS Code set this, which makes Electron behave like plain Node.
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(String(electron), ["."], { stdio: "inherit", env });
child.on("exit", async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
