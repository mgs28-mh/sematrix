// Starts the built app (run `npm run build` first).
import { spawn } from "node:child_process";
import electron from "electron";

const env = { ...process.env };
// Terminals inside VS Code set this, which makes Electron behave like plain Node.
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(String(electron), ["."], { stdio: "inherit", env });
child.on("exit", (code) => process.exit(code ?? 0));
