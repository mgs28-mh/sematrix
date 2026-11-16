"""Protocol channel for the sidecar (ADR-017): stdout carries only JSON-RPC lines."""

from __future__ import annotations

import json
import os
import threading
from typing import Any


class Channel:
    """Thread-safe writer of one JSON object per line to a file descriptor."""

    def __init__(self, fd: int) -> None:
        self._fd = fd
        self._lock = threading.Lock()

    def send(self, message: dict[str, Any]) -> None:
        line = json.dumps(message, ensure_ascii=True, allow_nan=False, separators=(",", ":"))
        with self._lock:
            os.write(self._fd, (line + "\n").encode("ascii"))


def open_protocol_channel() -> Channel:
    """Keep the real stdout for the protocol and point fd 1 at stderr.

    After this, a stray `print` in any library ends up in the log, never in the protocol.
    """
    protocol_fd = os.dup(1)
    os.dup2(2, 1)
    return Channel(protocol_fd)
