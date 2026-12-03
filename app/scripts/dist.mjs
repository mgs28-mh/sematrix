// `npm run dist`: the full installer build of this OS (ADR-061).
// Windows: scripts/build-installer.ps1 (NSIS). macOS: scripts/mac/build-app.sh (.dmg of this Mac's
// architecture). Extra arguments are passed on, e.g. `npm run dist -- -RSource Local`.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scripts = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "scripts");
const extra = process.argv.slice(2);
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const run =
  process.platform === "win32"
    ? spawnSync(
        "powershell",
        [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          path.join(scripts, "build-installer.ps1"),
          ...extra,
        ],
        { stdio: "inherit", env },
      )
    : process.platform === "darwin"
      ? spawnSync("bash", [path.join(scripts, "mac", "build-app.sh"), ...extra], { stdio: "inherit", env })
      : { status: 2, error: new Error(`no installer build for ${process.platform} (docs/22 §3)`) };
if (run.error) console.error(run.error.message);
process.exit(run.status ?? 1);
