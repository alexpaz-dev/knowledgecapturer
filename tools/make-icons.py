#!/usr/bin/env python3
"""Genera los iconos PNG de la app sin dependencias: icons/icon-192, icon-512 e icon-maskable-512.

Uso: python3 -I tools/make-icons.py
Dibuja una bandeja de entrada con una flecha sobre fondo violeta, con bordes suavizados.
"""
import math, os, struct, zlib

BG = (0x6D, 0x28, 0xD9)
FG = (0xFF, 0xFF, 0xFF)
STROKE = 0.065
# Glifo en coordenadas 0..1: bandeja (con su hendidura) y flecha hacia abajo
SEGMENTS = [
    ((0.22, 0.56), (0.22, 0.80)), ((0.22, 0.80), (0.78, 0.80)), ((0.78, 0.80), (0.78, 0.56)),
    ((0.22, 0.62), (0.38, 0.62)), ((0.38, 0.62), (0.44, 0.70)), ((0.44, 0.70), (0.56, 0.70)),
    ((0.56, 0.70), (0.62, 0.62)), ((0.62, 0.62), (0.78, 0.62)),
    ((0.50, 0.16), (0.50, 0.52)), ((0.37, 0.40), (0.50, 0.53)), ((0.63, 0.40), (0.50, 0.53)),
]


def clamp(x):
    return max(0.0, min(1.0, x))


def segment_distance(px, py, a, b):
    (ax, ay), (bx, by) = a, b
    dx, dy = bx - ax, by - ay
    t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)


def rounded_square_distance(px, py, r):
    qx, qy = abs(px - 0.5) - (0.5 - r), abs(py - 0.5) - (0.5 - r)
    return math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r


def render(size, maskable):
    pixel = 1.0 / size
    # En el icono maskable el glifo va más pequeño, dentro de la zona segura (círculo de radio 0,4)
    scale, offset = (0.66, 0.17) if maskable else (0.86, 0.07)
    rows = []
    for y in range(size):
        row = bytearray(b"\x00")  # filtro PNG «None»
        for x in range(size):
            u, v = (x + 0.5) * pixel, (y + 0.5) * pixel
            bg_alpha = 1.0 if maskable else clamp(0.5 - rounded_square_distance(u, v, 0.22) / pixel)
            gu, gv = (u - offset) / scale, (v - offset) / scale
            d = min(segment_distance(gu, gv, a, b) for a, b in SEGMENTS) * scale
            fg_alpha = clamp(0.5 - (d - STROKE * scale / 2) / pixel)
            rgb = (round(BG[i] * (1 - fg_alpha) + FG[i] * fg_alpha) for i in range(3))
            row += bytes((*rgb, round(255 * bg_alpha)))
        rows.append(bytes(row))
    return png(size, size, b"".join(rows))


def png(width, height, raw):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)  # 8 bits, RGBA
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def main():
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")
    os.makedirs(out, exist_ok=True)
    for name, size, maskable in (("icon-192.png", 192, False), ("icon-512.png", 512, False), ("icon-maskable-512.png", 512, True)):
        with open(os.path.join(out, name), "wb") as f:
            f.write(render(size, maskable))
        print("icons/" + name)


if __name__ == "__main__":
    main()
