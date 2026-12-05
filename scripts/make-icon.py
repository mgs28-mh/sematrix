"""Draw the SEMatrix app icon (no dependencies): app/build-resources/icon.ico, icon.icns, icon.png.

The mark is the isometric S from the brand sheet (ADR-060, site/assets/logo.svg): an upper arm
and a lower arm drawn right to left, one thick diagonal between them, and a node on every joint.
It sits in blue on a white rounded square with a faint edge, so it reads on light and dark
taskbars. Each size is rasterised separately with 4x4 supersampling; at 32 px and below the arms
get thicker so they do not vanish. electron-builder picks up build-resources/icon.ico for the exe,
the installer, the shortcuts and the file associations, and icon.icns for the macOS app and its
documents (ADR-061).

    .venv\\Scripts\\python scripts\\make-icon.py
"""

from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "app" / "build-resources"
SIZES = (16, 24, 32, 48, 64, 128, 256)
# icns entry types holding PNG data, by pixel size; @2x types reuse the larger image (Apple TN2166).
ICNS_TYPES = {
    16: [b"icp4"],
    32: [b"icp5", b"ic11"],
    64: [b"icp6", b"ic12"],
    128: [b"ic07"],
    256: [b"ic08", b"ic13"],
    512: [b"ic09", b"ic14"],
}

# Brand colors (site/styles.css): arms and small nodes, the diagonal's gradient, the joint nodes.
WHITE = (255, 255, 255)
EDGE = (205, 216, 240)
ARM = (31, 79, 216)
BAR_FROM = (18, 56, 184)
BAR_TO = (53, 118, 255)
NODE = (26, 74, 216)
JOINT = (12, 42, 143)

# Mark in the 100 x 104 design space of logo.svg.
ARMS = [((89, 30), (50, 8)), ((50, 8), (11, 30)), ((89, 74), (50, 96)), ((50, 96), (11, 74))]
BAR = ((11, 30), (89, 74))
NODES = [(50, 8), (89, 30), (11, 74), (50, 96)]
JOINTS = [(11, 30), (89, 74)]
MARK_BOX = (1.5, -1.5, 98.5, 105.5)  # x0, y0, x1, y1 including node radii


Point = tuple[float, float]


def _seg(px: float, py: float, a: Point, b: Point) -> Point:
    """Distance from p to segment ab, and the position t (0..1) of the nearest point."""
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy)), t


def _in_round_rect(x: float, y: float, x0: float, x1: float, radius: float) -> bool:
    cx = min(max(x, x0 + radius), x1 - radius)
    cy = min(max(y, x0 + radius), x1 - radius)
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius


def _mix(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[float, float, float]:
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def _mark_color(x: float, y: float, small: bool) -> tuple[float, float, float] | None:
    """Color of the mark at design point (x, y), topmost layer first; None outside it."""
    for cx, cy in JOINTS:
        if math.hypot(x - cx, y - cy) <= (11 if small else 9.5):
            return JOINT
    for cx, cy in NODES:
        if math.hypot(x - cx, y - cy) <= (9 if small else 7.5):
            return NODE
    dist, t = _seg(x, y, *BAR)
    if dist <= (10 if small else 8.5):
        return _mix(BAR_FROM, BAR_TO, t)
    half_arm = 5.5 if small else 3.5
    if any(_seg(x, y, a, b)[0] <= half_arm for a, b in ARMS):
        return ARM
    return None


def render(size: int, inset_ratio: float = 0.0) -> bytes:
    """RGBA pixels, row by row.

    macOS Dock icons use ~824/1024 of the canvas (inset_ratio = 100 / 1024) so they match
    Apple's squircle grid instead of looking oversized next to system icons.
    """
    small = size <= 32
    inset = size * inset_ratio
    inner = size - 2 * inset
    radius = inner * 0.22
    edge = max(0.75, inner * 0.012)
    mark_w = MARK_BOX[2] - MARK_BOX[0]
    mark_h = MARK_BOX[3] - MARK_BOX[1]
    scale = inner * (0.80 if small else 0.70) / max(mark_w, mark_h)
    off_x = (size - mark_w * scale) / 2 - MARK_BOX[0] * scale
    off_y = (size - mark_h * scale) / 2 - MARK_BOX[1] * scale
    n = 4
    out = bytearray()
    for py in range(size):
        for px in range(size):
            covered = 0
            acc = [0.0, 0.0, 0.0]
            for sy in range(n):
                for sx in range(n):
                    x = px + (sx + 0.5) / n
                    y = py + (sy + 0.5) / n
                    if not _in_round_rect(x, y, inset, size - inset, radius):
                        continue
                    covered += 1
                    color: tuple[float, float, float] | tuple[int, int, int]
                    if not _in_round_rect(x, y, inset + edge, size - inset - edge, radius - edge):
                        color = EDGE
                    else:
                        mx, my = (x - off_x) / scale, (y - off_y) / scale
                        color = _mark_color(mx, my, small) or WHITE
                    acc[0] += color[0]
                    acc[1] += color[1]
                    acc[2] += color[2]
            if covered == 0:
                out += b"\x00\x00\x00\x00"
                continue
            rgb = [round(c / covered) for c in acc]
            out += bytes([*rgb, round(255 * covered / (n * n))])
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


def icns(images: dict[int, bytes]) -> bytes:
    """Apple icon file: a header, then one (type, length, PNG) entry per type."""
    body = b"".join(
        kind + struct.pack(">I", 8 + len(images[size])) + images[size]
        for size, kinds in ICNS_TYPES.items()
        for kind in kinds
    )
    return b"icns" + struct.pack(">I", 8 + len(body)) + body


MAC_INSET = 100 / 1024  # Apple HIG macOS icon grid: 824x824 art in 1024x1024 canvas


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    pngs = [(s, png(s, render(s))) for s in SIZES]
    (OUT / "icon.ico").write_bytes(ico(pngs))
    (OUT / "icon.png").write_bytes(pngs[-1][1])
    mac = {s: png(s, render(s, MAC_INSET)) for s in ICNS_TYPES}
    (OUT / "icon.icns").write_bytes(icns(mac))
    print(f"wrote {OUT / 'icon.ico'} ({len(SIZES)} sizes), icon.icns and icon.png (256 px)")


if __name__ == "__main__":
    main()
