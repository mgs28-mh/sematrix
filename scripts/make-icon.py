"""Draw the SEMatrix app icon (no dependencies): app/build-resources/icon.ico + icon.png.

The mark is a small path model: two latent constructs (ovals, as SEM diagrams draw them) with
arrows into a third, in white on the brand teal (#0e6b5f, styles.css --teal), on a rounded
square. Each size is
rasterised separately with 4x4 supersampling, so small sizes stay crisp. electron-builder picks
up build-resources/icon.ico for the exe, the installer and the shortcuts.

    .venv\\Scripts\\python scripts\\make-icon.py
"""

from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "app" / "build-resources"
SIZES = (16, 24, 32, 48, 64, 128, 256)
TEAL = (14, 107, 95)
WHITE = (255, 255, 255)

# Mark in a 16-unit design space: ovals (cx, cy, rx, ry) and arrows (start, tip).
OVALS = [(3.6, 4.0, 2.9, 1.9), (3.6, 12.0, 2.9, 1.9), (12.6, 8.0, 2.9, 2.1)]
ARROWS = [((5.9, 5.3), (9.85, 7.25)), ((5.9, 10.7), (9.85, 8.75))]
HEAD_LEN, HEAD_HALF = 2.3, 1.45  # arrowhead length and half width, design units
MARK_BOX = (0.7, 2.1, 15.5, 13.9)  # x0, y0, x1, y1 of the mark


def _in_triangle(px: float, py: float, tri: list[tuple[float, float]]) -> bool:
    (x1, y1), (x2, y2), (x3, y3) = tri
    d1 = (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2)
    d2 = (px - x3) * (y2 - y3) - (x2 - x3) * (py - y3)
    d3 = (px - x1) * (y3 - y1) - (x3 - x1) * (py - y1)
    neg = d1 < 0 or d2 < 0 or d3 < 0
    pos = d1 > 0 or d2 > 0 or d3 > 0
    return not (neg and pos)


def _seg_dist(px: float, py: float, a: tuple[float, float], b: tuple[float, float]) -> float:
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def _in_round_rect(x: float, y: float, size: float, radius: float) -> bool:
    cx = min(max(x, radius), size - radius)
    cy = min(max(y, radius), size - radius)
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius


def render(size: int) -> bytes:
    """RGBA pixels, row by row."""
    radius = size * 0.22
    mark_w = MARK_BOX[2] - MARK_BOX[0]
    mark_h = MARK_BOX[3] - MARK_BOX[1]
    scale = size * 0.72 / max(mark_w, mark_h)
    off_x = (size - mark_w * scale) / 2 - MARK_BOX[0] * scale
    off_y = (size - mark_h * scale) / 2 - MARK_BOX[1] * scale
    # Strokes get relatively thicker at small sizes so they do not vanish.
    stroke = (1.5 if size <= 32 else 1.2) * scale / 2

    def pt(p: tuple[float, float]) -> tuple[float, float]:
        return (p[0] * scale + off_x, p[1] * scale + off_y)

    ovals = [
        (cx * scale + off_x, cy * scale + off_y, rx * scale, ry * scale) for cx, cy, rx, ry in OVALS
    ]
    shafts = []
    heads = []
    for start, tip in ARROWS:
        s, e = pt(start), pt(tip)
        length = math.hypot(e[0] - s[0], e[1] - s[1])
        ux, uy = (e[0] - s[0]) / length, (e[1] - s[1]) / length
        base = (e[0] - ux * HEAD_LEN * scale, e[1] - uy * HEAD_LEN * scale)
        half = HEAD_HALF * scale
        heads.append(
            [
                e,
                (base[0] - uy * half, base[1] + ux * half),
                (base[0] + uy * half, base[1] - ux * half),
            ]
        )
        shafts.append((s, (base[0] + ux * 0.3 * scale, base[1] + uy * 0.3 * scale)))
    n = 4
    out = bytearray()
    for py in range(size):
        for px in range(size):
            bg = mark = 0
            for sy in range(n):
                for sx in range(n):
                    x = px + (sx + 0.5) / n
                    y = py + (sy + 0.5) / n
                    if not _in_round_rect(x, y, size, radius):
                        continue
                    bg += 1
                    if (
                        any(
                            ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1
                            for cx, cy, rx, ry in ovals
                        )
                        or any(_seg_dist(x, y, a, b) <= stroke for a, b in shafts)
                        or any(_in_triangle(x, y, tri) for tri in heads)
                    ):
                        mark += 1
            total = n * n
            if bg == 0:
                out += b"\x00\x00\x00\x00"
                continue
            w = mark / bg
            rgb = [round(TEAL[i] * (1 - w) + WHITE[i] * w) for i in range(3)]
            out += bytes([*rgb, round(255 * bg / total)])
    return bytes(out)


def png(size: int, rgba: bytes) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
        )

    stride = size * 4
    raw = b"".join(b"\x00" + rgba[y * stride : (y + 1) * stride] for y in range(size))
    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def ico(images: list[tuple[int, bytes]]) -> bytes:
    """ICO with PNG-compressed entries (supported since Windows Vista)."""
    head = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    entries = b""
    blobs = b""
    for size, data in images:
        dim = 0 if size >= 256 else size
        entries += struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(data), offset)
        offset += len(data)
        blobs += data
    return head + entries + blobs


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    pngs = [(s, png(s, render(s))) for s in SIZES]
    (OUT / "icon.ico").write_bytes(ico(pngs))
    (OUT / "icon.png").write_bytes(pngs[-1][1])
    print(f"wrote {OUT / 'icon.ico'} ({len(SIZES)} sizes) and icon.png (256 px)")


if __name__ == "__main__":
    main()
