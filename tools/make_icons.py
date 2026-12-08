"""Erzeugt die PWA-Icons (PNG) ohne externe Abhängigkeiten.

Aufruf:  python tools/make_icons.py
Ergebnis: public/pwa-192.png, public/pwa-512.png, public/pwa-maskable-512.png,
          public/apple-touch-icon.png, public/icon.svg
Motiv: blauer Verlauf mit drei aufsteigenden Balken (Ausgaben-Übersicht).
"""
from __future__ import annotations

import struct
import zlib
from pathlib import Path

PUBLIC = Path(__file__).resolve().parent.parent / "public"

C1 = (0x0B, 0x2E, 0x6F)  # dunkelblau
C2 = (0x1A, 0x56, 0xDB)  # blau
WHITE = (255, 255, 255)
MINT = (0x5E, 0xEA, 0xD4)


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def inside_round_rect(x, y, x0, y0, x1, y1, r):
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def render(size: int, maskable: bool, rounded: bool) -> bytes:
    ss = 4  # Supersampling für Kantenglättung
    # Motiv in normierten Koordinaten (0..1); maskable => kleiner (Safe Zone 80 %)
    scale = 0.62 if maskable else 0.78
    off = (1 - scale) / 2
    bars = [  # x0, y0, x1, y1 (in Motivkoordinaten)
        (0.14, 0.56, 0.34, 0.86, WHITE),
        (0.40, 0.38, 0.60, 0.86, WHITE),
        (0.66, 0.16, 0.86, 0.86, MINT),
    ]
    corner = 0.22 if rounded else 0.0
    rows = []
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(ss):
                for sx in range(ss):
                    x = (px + (sx + 0.5) / ss) / size
                    y = (py + (sy + 0.5) / ss) / size
                    if corner and not inside_round_rect(x, y, 0, 0, 1, 1, corner):
                        continue
                    col = lerp(C1, C2, min(1.0, (x + (1 - y)) / 2 * 1.1))
                    mx, my = (x - off) / scale, (y - off) / scale
                    for (x0, y0, x1, y1, c) in bars:
                        if inside_round_rect(mx, my, x0, y0, x1, y1, 0.05):
                            col = c
                            break
                    acc[0] += col[0]
                    acc[1] += col[1]
                    acc[2] += col[2]
                    acc[3] += 255
            n = ss * ss
            a = acc[3] / n
            if a == 0:
                row += bytes([0, 0, 0, 0])
            else:
                k = acc[3] / 255
                row += bytes([round(acc[0] / k), round(acc[1] / k), round(acc[2] / k), round(a)])
        rows.append(bytes(row))
    return png(size, size, b"".join(rows))


def png(w: int, h: int, raw: bytes) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs><linearGradient id="g" x1="0" y1="1" x2="1" y2="0">
    <stop offset="0" stop-color="#0b2e6f"/><stop offset="1" stop-color="#1a56db"/></linearGradient></defs>
  <rect width="100" height="100" rx="22" fill="url(#g)"/>
  <rect x="21" y="54.7" width="15.6" height="23.4" rx="4" fill="#fff"/>
  <rect x="42.2" y="40.6" width="15.6" height="37.5" rx="4" fill="#fff"/>
  <rect x="63.5" y="23.4" width="15.6" height="54.7" rx="4" fill="#5eead4"/>
</svg>
"""


def main() -> None:
    PUBLIC.mkdir(parents=True, exist_ok=True)
    (PUBLIC / "pwa-192.png").write_bytes(render(192, maskable=False, rounded=True))
    (PUBLIC / "pwa-512.png").write_bytes(render(512, maskable=False, rounded=True))
    (PUBLIC / "pwa-maskable-512.png").write_bytes(render(512, maskable=True, rounded=False))
    (PUBLIC / "apple-touch-icon.png").write_bytes(render(180, maskable=True, rounded=False))
    (PUBLIC / "icon.svg").write_text(SVG, encoding="utf-8")
    print("Icons erzeugt in", PUBLIC)


if __name__ == "__main__":
    main()
