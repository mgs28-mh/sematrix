"""Sidecar entry point: `python -m semora` speaks JSON-RPC 2.0 (NDJSON) on stdin/stdout."""

from __future__ import annotations

import logging
import sys

from semora.diagnostics import setup_logging
from semora.paths import clean_tmp
from semora.rpc.channel import open_protocol_channel
from semora.rpc.server import Server


def main() -> int:
    channel = open_protocol_channel()
    setup_logging()
    # One engine per app (Electron's single-instance lock), so leftovers are never in use.
    removed = clean_tmp()
    if removed:
        logging.getLogger("semora").info("tmp.cleaned %d leftover job folders", removed)
    server = Server(channel.send)
    try:
        for raw in sys.stdin.buffer:
            line = raw.decode("utf-8", errors="replace").strip()
            if line:
                server.handle_line(line)
            if not server.running:
                break
    finally:
        server.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
