// Main-process log with the rotation of ADR-027: app.log + 4 older files, 10 MB each.
// The engine writes its own engine.log (with R stderr) into the same folder.
import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";

export const LOG_MAX_BYTES = 10 * 1024 * 1024;
export const LOG_FILES = 5;

export class RotatingLog {
  private readonly file: string;

  constructor(
    private readonly dir: string,
    name = "app.log",
    private readonly maxBytes = LOG_MAX_BYTES,
    private readonly files = LOG_FILES,
  ) {
    this.file = path.join(dir, name);
  }

  write(level: "info" | "warn" | "error", message: string): void {
    try {
      mkdirSync(this.dir, { recursive: true });
      this.rotateIfFull();
      appendFileSync(
        this.file,
        `${new Date().toISOString()} main ${level.toUpperCase()} ${message}\n`,
        "utf8",
      );
    } catch {
      // Logging must never take the app down (full disk, locked file).
    }
  }

  private rotateIfFull(): void {
    if (!existsSync(this.file) || statSync(this.file).size < this.maxBytes) return;
    rmSync(`${this.file}.${this.files - 1}`, { force: true });
    for (let i = this.files - 2; i >= 1; i--) {
      if (existsSync(`${this.file}.${i}`)) renameSync(`${this.file}.${i}`, `${this.file}.${i + 1}`);
    }
    renameSync(this.file, `${this.file}.1`);
  }
}
