// Per-OS file names, folders and process handling (ADR-061). The only main-process module that
// branches on the platform; Python has the same split in orchestrator/sematrix/sysdirs.py.
import { spawnSync } from "node:child_process";
import path from "node:path";

export type Os = NodeJS.Platform;

export const isWindows = (os: Os): boolean => os === "win32";
export const isMac = (os: Os): boolean => os === "darwin";

/** path functions of the target OS, so tests check both layouts on any machine. */
export const pathFor = (os: Os): typeof path.posix => (isWindows(os) ? path.win32 : path.posix);

/** Python of the development venv. */
export function venvPython(repoRoot: string, os: Os): string {
  return isWindows(os)
    ? path.win32.join(repoRoot, ".venv", "Scripts", "python.exe")
    : path.posix.join(repoRoot, ".venv", "bin", "python");
}

/** The PyInstaller engine inside the installed app (docs/13). */
export function bundledEngine(resources: string, os: Os): string {
  const p = pathFor(os);
  return p.join(resources, "orchestrator", isWindows(os) ? "sematrix-engine.exe" : "sematrix-engine");
}

/** The portable R inside the installed app (scripts/build-r-portable.ps1, scripts/mac/build-r-portable.sh). */
export function bundledRscript(resources: string, os: Os): string {
  const p = pathFor(os);
  return isWindows(os)
    ? p.join(resources, "r", "bin", "x64", "Rscript.exe")
    : p.join(resources, "r", "bin", "Rscript");
}

/**
 * Logs of the installed app (ADR-027): %APPDATA%\SEMatrix\logs on Windows,
 * ~/Library/Logs/SEMatrix on macOS. `appData` is Electron's app.getPath("appData").
 */
export function installedLogDir(appData: string, home: string, os: Os): string {
  return isMac(os)
    ? path.posix.join(home, "Library", "Logs", "SEMatrix")
    : pathFor(os).join(appData, "SEMatrix", "logs");
}

/** Child processes of `root` (all generations) in the output of `ps -A -o pid= -o ppid=`. */
export function descendants(psOutput: string, root: number): number[] {
  const children = new Map<number, number[]>();
  for (const line of psOutput.split("\n")) {
    const [pid, ppid] = line.trim().split(/\s+/).map(Number);
    if (pid === undefined || ppid === undefined || !Number.isInteger(pid) || !Number.isInteger(ppid)) {
      continue;
    }
    const list = children.get(ppid) ?? [];
    list.push(pid);
    children.set(ppid, list);
  }
  const found: number[] = [];
  const queue = [root];
  while (queue.length > 0) {
    const next = queue.shift() as number;
    for (const child of children.get(next) ?? []) {
      if (found.includes(child) || child === root) continue;
      found.push(child);
      queue.push(child);
    }
  }
  return found;
}

/**
 * Kill a process with every descendant (engine, R worker, PSOCK nodes). Windows: taskkill /T.
 * POSIX: the R worker leads its own process group, so walk the tree instead of one group.
 */
export function killTree(pid: number, os: Os = process.platform): void {
  if (isWindows(os)) {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true });
    return;
  }
  const ps = spawnSync("ps", ["-A", "-o", "pid=", "-o", "ppid="], { encoding: "utf8" });
  const tree = ps.status === 0 ? descendants(ps.stdout, pid) : [];
  // Children first would let a parent restart them; stop the parent, then the rest.
  for (const target of [pid, ...tree]) {
    try {
      process.kill(target, "SIGKILL");
    } catch {
      // Already gone.
    }
  }
}
