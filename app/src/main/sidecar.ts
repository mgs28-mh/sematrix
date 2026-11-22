// Spawns the Python orchestrator and speaks JSON-RPC 2.0 over its stdin/stdout (NDJSON).
import { type ChildProcessWithoutNullStreams, spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import type { RpcFailure, RpcNotification, RpcReply } from "../shared/rpc-types";
import type { EngineLaunch } from "./engine";

interface Pending {
  resolve: (reply: RpcReply) => void;
}

export class Sidecar {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private nextId = 0;
  private readonly pending = new Map<number, Pending>();
  private exitListener: (() => void) | null = null;
  private stopping = false;
  private listener: ((notification: RpcNotification) => void) | null = null;

  constructor(
    private readonly launch: EngineLaunch,
    private readonly log: (level: "info" | "warn" | "error", message: string) => void = () => {},
  ) {}

  start(): void {
    if (this.proc) return;
    this.stopping = false;
    const { command, args, cwd, env } = this.launch;
    this.log("info", `starting engine: ${command} ${args.join(" ")}`);
    const proc = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env },
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.proc = proc;
    createInterface({ input: proc.stdout }).on("line", (line) => this.onLine(line));
    createInterface({ input: proc.stderr }).on("line", (line) => console.error(`[sidecar] ${line}`));
    // Writing to a process that just died emits EPIPE here; the exit handler reports it.
    proc.stdin.on("error", (error) => this.log("warn", `engine stdin: ${error.message}`));
    proc.on("error", (error) => {
      this.log("error", `could not start the engine: ${error.message}`);
      if (this.proc !== proc || proc.pid !== undefined) return;
      this.proc = null;
      this.failAll(`could not start the engine: ${error.message}`);
      this.exitListener?.();
    });
    proc.on("exit", (code) => {
      if (this.proc !== proc) return;
      this.proc = null;
      this.log(code === 0 ? "info" : "error", `engine exited with code ${code ?? "unknown"}`);
      this.failAll(`the engine stopped (exit code ${code ?? "unknown"})`);
      if (!this.stopping) this.exitListener?.();
    });
  }

  onNotification(listener: (notification: RpcNotification) => void): void {
    this.listener = listener;
  }

  /** Called when the engine stops without `stop()`. */
  onUnexpectedExit(listener: () => void): void {
    this.exitListener = listener;
  }

  call(method: string, params: Record<string, unknown> = {}): Promise<RpcReply> {
    const proc = this.proc;
    if (!proc) {
      return Promise.resolve(this.failure("ENGINE_NOT_RUNNING", "the engine is not running"));
    }
    const id = ++this.nextId;
    return new Promise((resolve) => {
      this.pending.set(id, { resolve });
      // JSON.stringify escapes nothing above ASCII, so encode explicitly as UTF-8.
      proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`, "utf8");
    });
  }

  /** Ask the engine to stop; kill it with its children (R worker, PSOCK nodes) if it does not. */
  async stop(): Promise<void> {
    const proc = this.proc;
    if (!proc) return;
    this.stopping = true;
    const exited = new Promise<void>((resolve) => proc.once("exit", () => resolve()));
    void this.call("engine.shutdown");
    proc.stdin.end();
    const timeout = new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), 8000));
    if ((await Promise.race([exited, timeout])) === "timeout" && proc.pid !== undefined) {
      spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { windowsHide: true });
    }
  }

  private onLine(line: string): void {
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(line) as Record<string, unknown>;
    } catch {
      this.log("warn", `non-protocol line on stdout: ${line.slice(0, 200)}`);
      return;
    }
    if (typeof message.method === "string") {
      this.listener?.(message as unknown as RpcNotification);
      return;
    }
    const id = message.id;
    if (typeof id !== "number") return;
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    if (message.error) {
      const error = message.error as { code: number; message: string; data?: Record<string, unknown> };
      pending.resolve({
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          dataCode: typeof error.data?.code === "string" ? error.data.code : undefined,
          detail: typeof error.data?.detail === "string" ? error.data.detail : null,
        },
      });
    } else {
      pending.resolve({ ok: true, result: message.result });
    }
  }

  private failure(dataCode: string, message: string): { ok: false; error: RpcFailure } {
    return { ok: false, error: { code: -32000, message, dataCode } };
  }

  private failAll(message: string): void {
    for (const pending of this.pending.values()) {
      pending.resolve(this.failure("ENGINE_NOT_RUNNING", message));
    }
    this.pending.clear();
  }
}
