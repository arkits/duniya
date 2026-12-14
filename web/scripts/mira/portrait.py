"""Colaba portrait. Coordinates in the shared tailoring rest space, before fitting."""

from math import pi, sin
from pathlib import Path

import numpy as np
from anatomy import head
from complexion import bake_eyes
from model import hair, smooth
from textiles import line, smooth as ramp, swatch


def shape(points, eye):
    x, y, z = points.T
    d = abs(x)

    def area(a, b, w, h):
        return line(d - a, w) * line(y - b, h) * np.clip((z - 40) / 36, 0, 1)

    # Raised malar plane, tapered jaw and rounded chin. Adjust the cornea
    # together with the orbital rim to keep the lower lid seated.
    jaw = line(y - 1638, 34) * np.clip((z + 34) / 63, 0, 1)
    cheek = area(46, 1704, 23, 19)
    lips = area(0, 1655, 31, 14)
    nose = area(0, 1693, 17, 16)
    orbit = area(32, 1725, 23, 16)
    ear = np.clip((d - 68) / 14, 0, 1) * line(y - 1702, 38)
    X = x * (1.003 - 0.01 * jaw + 0.058 * cheek + 0.065 * lips - 0.095 * ear)
    X += np.sign(x) * (31 - d) * 0.108 * orbit
    Y = 1646 + 0.939 * (y - 1726) + 1.6 * nose + 1.45 * lips + 0.16 * (y - 1656) * lips
    if not eye:
        Y -= 1.57 * area(30, 1731, 15, 6)
        Y += 0.94 * area(43, 1726, 7, 8)
        Y += 0.23 * area(31, 1718, 14, 5)
        Y += 1.7 * area(29, 1658, 11, 12)
    Z = z - 18 + 2.7 * cheek + 1.75 * orbit + 4 * ear
    Z -= 6.8 * area(18, 1750, 36, 17) + 7 * nose + 2.1 * lips
    Z += 2.1 * area(14, 1682, 8, 9) - 2 * area(0, 1675, 25, 9)
    Z += 5 * np.clip(-z / 65, 0, 1)
    throat = np.clip((1608 - y) / 25, 0, 1)
    X *= 1 - 0.245 * throat
    Z += throat * (10 - 0.29 * z)
    Y -= 44 * np.clip((1582 - y) / 29, 0, 1)
    base = np.clip((1516 - Y) / 66, 0, 1) ** 1.45
    X *= 1 + 0.34 * base
    Z += base * (0.51 * np.maximum(0, Z) + 8)
    # Smooth the nape into the collar instead of flaring out above it.
    nape = np.clip((-Z - 32) / 25, 0, 1) * np.clip((1580 - Y) / 42, 0, 1)
    Z += nape * 11
    return np.column_stack([X, Y, Z])


def lid(x, y, z):
    d = abs(x)
    amount = (
        smooth(d, 12, 18)
        * smooth(d, 49, 43)
        * smooth(abs(y - 1646), 12, 7)
        * smooth(z, 73, 80)
    )
    crease = 1643.8 + 2.8 * smooth(d, 31, 45)
    return (0, (crease - y) * amount, amount * max(0, 92 - 0.026 * (d - 30) ** 2 - z))


def lashes(s):
    def edge(u, t):
        d = 16.3 + 29.3 * u
        y = 1643.1 + 3.2 * u + 4.85 * sin(pi * u) ** 0.9
        z = np.interp(d, [16, 22, 28, 34, 40, 46], [88, 91, 92, 91, 88, 83])
        p = (s * d, y + t * (1.05 * sin(pi * u) + 0.6 * u), z + 1.32 * t)
        return p, (955, 1275), "Head", lid(*p)

    hair.grid(26, 2, edge, s < 0)
    for j in range(20):

        def lash(u, t):
            (x, y, z), uv, _, delta = edge(0.15 + j * 0.042 + 0.018 * u, 0.86)
            return (
                (x + s * t * (1 + j * 0.055), y + 1.2 * t * t, z + 2.7 * t),
                uv,
                "Head",
                delta,
            )

        hair.grid(1, 1, lash, s < 0)


def face():
    head(shape, lid, lashes)


def paint_face(sheet):
    bake_eyes(sheet, radius=0.964, lift=1.89)
    sheet[758:902, 1684:1828, :3] *= 0.82
    pigment = swatch(Path(__file__).with_name("skin.png"))
    j, i = np.mgrid[2:710, 1586:2400]
    x = (i - 1596) / 0.78 - 512
    y = (j - 12) / 0.67
    d = abs(x)
    h, w = pigment.shape[:2]
    rows = np.clip(y * h / 1024, 0, h - 1).astype(int)
    cols = np.clip((x + 512) * w / 1024, 0, w - 1).astype(int)
    rgb = pigment[rows, cols] * [0.92, 1.015, 1.09]
    # Warm occlusion below the jaw, muted lip corners and lash roots.
    shade = (
        1
        - 0.16 * line(y - 635, 54) * line(d, 140)
        - 0.12 * line(y - 536, 8) * line(d, 44)
    )
    shade -= 0.32 * line(y - 318, 15) * line(d - 92, 48)
    shade -= 0.21 * line(y - 495, 4) * line(d, 64)
    shade -= 0.115 * line(y - 337, 6) * line(d - 92, 45)
    shade -= 0.18 * line(y - 284, 12) * line(d - 90, 58)
    rgb *= shade[..., None]
    noise = np.random.default_rng(43).normal(size=y.shape)
    edge = (
        192
        + 4 * np.sin(x * 0.066)
        + 57 * ramp((d - 96) / 102)
        + 67 * ramp((d - 190) / 51)
    )
    edge += 44 * line(d - 241, 13) + 104 * ramp((d - 336) / 90) - 63 * line(d - 304, 38)
    roots = ramp((edge - y + 5 * noise + 19) / 44)
    rgb += ([0.088, 0.064, 0.054] - rgb) * roots[..., None]
    sheet[2:710, 1586:2400, :3] = rgb
