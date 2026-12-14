"""Facial sections, orbital folds, ear cartilage and swept locks."""

import itertools
import random
from math import cos, exp, pi, sin

import numpy as np
from mathutils import Vector
from model import TAU, clamp, hair, mix, sides, signed, skin, smooth, weights

# Reference row, half breadth, front plane, occipital plane, nasal bridge relief.
sections = [
    (227, 9, 15, -18, 0),
    (238, 34, 52, -50, 0),
    (265, 59, 79, -83, 0),
    (308, 72, 97, -98, 0),
    (350, 75, 102, -101, 0),
    (397, 74, 103, -98, 0),
    (425, 73, 100, -96, 3),
    (446, 73, 98, -94, 8),
    (475, 74, 97, -91, 15),
    (503, 73, 96, -83, 25),
    (522, 72, 95, -77, 31),
    (529, 71, 95, -74, 29),
    (538, 70, 96, -69, 16),
    (544, 69, 96, -64, 4),
    (554, 68, 97, -60, 0),
    (573, 66, 99, -50, 0),
    (586, 64, 98, -40, 0),
    (601, 61, 97, -33, 0),
    (619, 56, 94, -30, 0),
    (639, 50, 94, -17, 0),
    (655, 42, 92, 6, 0),
    (670, 31, 86, 18, 0),
    (678, 21, 77, 25, 0),
    (681, 2, 62, 39, 0),
]
S = 0.508


def profile(v):
    for a, b in itertools.pairwise(sections):
        if v <= b[0]:
            return [mix(p, q, (v - a[0]) / (b[0] - a[0])) for p, q in zip(a[1:], b[1:])]
    return sections[-1][1:]


def relief(x, v, nose):
    r = abs(x)

    def bulge(cx, cy, w, h):
        return exp(-(((r - cx) / w) ** 2) - ((v - cy) / h) ** 2)

    # Nasal dorsum, lobule, alae and the notch under each nostril.
    depth = nose * exp(-((x / (9.6 + 3.3 * smooth(v, 468, 523))) ** 2))
    depth += 12 * bulge(15, 525, 5.3, 13) - 4 * bulge(12, 535, 4, 5)
    depth += 2.5 * bulge(0, 519, 7, 9) - 1.6 * bulge(0, 557, 2.4, 10)
    # Brow ridge, orbit, globe, zygomatic arch and submalar hollow.
    depth += 2 * bulge(30, 417, 26, 13) - 3.2 * bulge(33, 449, 26, 24)
    depth += 6.1 * bulge(32, 445, 13.8, 14) + 5.4 * bulge(46, 486, 19, 31)
    depth -= 4.2 * bulge(51, 543, 13, 36) + 3.6 * bulge(32, 583, 13, 23)
    depth += (
        4.6 * bulge(7, 577, 18, 7)
        + 5 * bulge(0, 596, 21, 8)
        - 2 * bulge(0, 586, 28, 2.5)
        + 2.2 * bulge(0, 643, 21, 15)
    )
    return depth


def face():
    # More loops near eyes, lips and nasal tip. Pull four rows around each
    # eye into a curved aperture and close them onto a common lash line.
    rows = [
        681,
        678,
        674,
        670,
        664,
        655,
        648,
        639,
        628,
        619,
        609,
        605,
        601,
        596,
        591,
        587,
        585,
        581,
        577,
        573,
        566,
        559,
        554,
        548,
        544,
        540,
        538,
        535,
        532,
        529,
        525,
        522,
        518,
        513,
        508,
        503,
        495,
        486,
        478,
        470,
        465,
        460,
        457,
        454,
        450,
        446,
        442,
        438,
        435,
        432,
        428,
        425,
        420,
        414,
        407,
        397,
        385,
        370,
        350,
        330,
        308,
        284,
        265,
        250,
        238,
        227,
    ]

    def sample(u, t):
        v = rows[round(t * (len(rows) - 1))]
        width, front, back, nose = profile(v)
        # Spend two thirds of the loops between the ears.
        a = (u - 0.5) * 1.5 * pi
        a += (1 if a > 0 else -1) * max(0, abs(a) - pi / 2)
        x = width * sin(a)
        c = cos(a)
        z = (front + back) / 2 + (front - back) / 2 * signed(c, 0.68 if c > 0 else 1)
        r = abs(x)
        f = smooth(c, 0, 0.55)
        z += f * (0.54 * relief(x, v, nose) + 0.29 * nose * exp(-((x / 10) ** 2)))
        y = 1646 + (446 - v) * S
        # Raise the angle of the mandible relative to the chin.
        y += (3 + 13 * (1 - c)) * smooth(v, 580, 681)
        # Keep the UVs inside the edge of the face when turning the corner.
        limit = min(138, width / S * 0.982)
        uvx = 2166 + clamp(x / S, -limit, limit)
        uvy = max(v, 314 + 70 * smooth(r, 47, 71))
        if c < 0.45:
            # Continue the temple into the sideburn and beard, clear of the
            # ear on the sheet. Leave some width in UV space for the side.
            uvy = min(618, max(412, uvy))
            rim = mix(114, 102, smooth(v, 485, 545)) - 21 * smooth(v, 590, 635)
            ux = mix(abs(uvx - 2166), rim + 16 * c, smooth(c, 0.45, 0.12))
            uvx = 2166 + ux * (1 if x >= 0 else -1)
            if c < 0:
                z = mix(z, z - 9 * (1 - c * c), smooth(v, 530, 675))
        lid = clamp(1 - ((r - 31.7) / 15.8) ** 2)
        closure = f * lid * smooth(v, 424, 437) * (1 - smooth(v, 456, 467))
        dy = clamp((v - 452) * S, -7.4, 2.2) * closure * (1 - smooth(r, 38, 43))
        if closure:
            z += 0.3 * lid * exp(-(((v - 438) / 3) ** 2))
        return (x, y, z), (uvx, uvy), "Head", (0, dy, abs(dy) * 0.17)

    skin.grid(96, len(rows) - 1, sample)
    for s, _ in sides:

        def lash(u, t, _=_, s=s):
            r = 18 + 27 * u
            v = 450 - 12 * sin(pi * u) ** 0.83 + 1.8 * t - 2 * u
            a = 0.5 + s * np.arcsin(r / 73) / (1.5 * pi)
            (x, _y, z), _, _, _ = sample(a, 47 / (len(rows) - 1))
            return (
                (x, 1646 + (446 - v) * S, z + 0.35),
                (955, 1275),
                "Head",
                (0, -6.4 * sin(pi * u) ** 1.65, 1),
            )

        hair.grid(12, 1, lash, flip=s > 0)

        def ear(u, t, s=s):
            a = u * TAU
            w = sin(pi * t) ** 0.51
            x = 69 + 16 * w * sin(a) + 2 * t
            y = 1598 + 59 * t
            z = 9 + 18 * w * cos(a) - 4 * t + 4 * sin(2 * a) * w
            if cos(a) > 0:
                z -= 5 * exp(-(((x - 77) / 5) ** 2)) * w
            return (
                (s * x, y, z),
                (2165 + s * (151 + 9 * w * sin(a)), 530 - 97 * t),
                "Head",
            )

        skin.grid(16, 14, ear, flip=s < 0)

        def helix(u, t, s=s):
            a = -0.41 + 4.16 * t
            k = 2.3 * cos(TAU * u)
            x = 75 + (6 + k) * sin(a) + 1.2 * cos(a)
            y = 1627 + (24 + k) * cos(a)
            z = 12 + 4 * sin(TAU * u) + 7 * sin(a) + 4 * cos(a)
            return (
                (s * x, y, z),
                (2166 + s * (156 + 4 * sin(a)), 482 - 40 * cos(a)),
                "Head",
            )

        skin.grid(6, 18, helix, s < 0)

    # Sternomastoid ridges and the widening transition into the clavicles.
    def neck(u, t):
        a = TAU * (u - 0.5)
        radius = 55 + 43 * (1 - t) ** 4 + 5 * t + 3.5 * cos(4 * a + 2 * t) * sin(pi * t)
        y = 1411 + 193 * t
        z = (radius + 8) * cos(a) + mix(-3, -10, t)
        v = 762 - 93 * t - 8 * (1 - cos(a))
        return (
            (radius * sin(a), y, z),
            (2164 + 77 * sin(a), min(761, v)),
            weights("Spine2", "Neck", smooth(t, 0, 0.65)),
        )

    skin.grid(32, 12, neck)


def hairstyle():
    rng = random.Random(118)
    rand = rng.uniform

    def cap(a, t):
        b = abs(a)
        edge = (
            1723
            - 3 * cos(5 * a)
            - 13 * smooth(b, 0.43, 0.86)
            - 44 * smooth(b, 0.84, 1.31)
            - 27 * exp(-(((b - 1.14) / 0.125) ** 2))
            - 79 * smooth(b, 1.49, 2.39)
        )
        theta = np.arccos(clamp((edge - 1654) / 123, -1, 1)) * t
        k = sin(theta)
        return Vector(
            (
                81 * k * sin(a),
                1654 + 123 * cos(theta),
                -2 + (116 - 26 * smooth(t, 0.58, 1) * smooth(b, 1.7, 2.6)) * k * cos(a),
            )
        )

    hair.grid(
        36,
        13,
        lambda u, t: (
            cap(TAU * (u - 0.5), 1 - t),
            (2050 + 34 * u, 275 + 23 * t),
            "Head",
        ),
    )

    def lock(knots, width, height, twist, fine=False):
        path = [Vector(p) for p in knots]

        def spline(t):
            n = len(path) - 1
            i = min(n - 1, int(t * n))
            f = t * n - i
            a, b, c, d = path[max(0, i - 1)], path[i], path[i + 1], path[min(n, i + 2)]
            return b + 0.5 * f * (
                (c - a) + f * ((2 * a - 5 * b + 4 * c - d) + f * (3 * (b - c) + d - a))
            )

        shift = rand(0, 92)

        def strand(u, t):
            p = spline(t)
            tangent = (
                spline(min(t + 0.005, 1)) - spline(max(t - 0.005, 0))
            ).normalized()
            out = (p - Vector((0, 1650, 0))).normalized()
            w = tangent.cross(out).normalized()
            normal = w.cross(tangent)
            arc = (u - 0.5) * 3.65 + twist * (t - 0.5)
            falloff = (0.15 + 0.85 * smooth(t, 0, 0.26)) * (
                1 - 0.99 * smooth(t, 0.42, 1)
            )
            p += (w * width * sin(arc) + normal * height * cos(arc)) * falloff
            px, py, _pz = p
            h = 446 - (py - 1646) * 1.87
            if path[1].z > 47 and path[1].y > 1702:
                uv = (
                    2165 + clamp(1.73 * px, -130, 130),
                    clamp(h, 209 + abs(px) * 0.81, 283 + max(0, abs(px) - 47) * 2.6),
                )
            elif path[2].z < -29:
                uv = (
                    601 - 0.676 * px,
                    clamp(333 - (py - 1646) * 0.72, 244 + 0.3 * abs(px), 352),
                )
            else:
                uv = 952 + shift + 135 * u, 1008 + 235 * t
            return p, uv, "Head"

        hair.grid(2 if fine else 5, 11 if fine else 14, strand)

    for s in [-1, 1]:
        for i in range(31):
            a = 0.98 + 2.25 * (i / 31)
            start = rand(0.08, 0.33)
            path = []
            for t in [0, 0.25, 0.5, 0.75, 1]:
                p = cap(
                    s * (a - 0.13 + 0.27 * t + 0.13 * sin(5 * t)),
                    mix(start, rand(0.96, 1.015), t),
                )
                p += (p - Vector((0, 1650, 0))).normalized() * (
                    sin(pi * t) * rand(2, 8) - 2
                )
                path.append(p)
            lock(path, rand(9, 15), rand(3, 6), rand(-0.8, 0.8))
        for i in range(15):
            f = i / 15
            h = rand(-5, 7) - 8 * f
            z = 69 - 91 * f
            if s == -1:
                path = [
                    (13 - 13 * f, 1701, z - 17),
                    (8 - 18 * f, 1736 + h, z + 9),
                    (-17, 1765 + h, z + 6),
                    (-44, 1755 + h, z - 3),
                    (-61, 1727 + h, z - 19),
                    (-72, 1701 + h, z - 43),
                    (-75, 1676 + h, z - 69),
                ]
            else:
                path = [
                    (20, 1705, z - 8),
                    (34, 1731 + h, z + 2),
                    (53, 1734 + h, z - 2),
                    (70, 1711 + h, z - 12),
                    (78, 1687 + h, z - 33),
                    (75, 1674 + h, z - 61),
                ]
            path = [(x + rand(-4, 4), y, z0 + rand(-3, 3)) for x, y, z0 in path]
            lock(path, rand(8, 14), rand(4, 8), rand(-0.82, 0.82))
            if i % 2 == 0:
                lock(
                    [(x - 2, y + 4, z0 + 3) for x, y, z0 in path],
                    rand(0.36, 1.2),
                    0.7,
                    0,
                    True,
                )
        for i in range(17):
            a = 0.66 + i * 0.055
            path = [
                cap(s * (a + q), t)
                for q, t in [
                    (0, 1),
                    (0.05, 0.82),
                    (0.27, 0.74),
                    (0.46, 0.85),
                    (0.5, 0.99),
                ]
            ]
            lock(path, rand(5, 10), rand(3, 6), 0)
        # Swept temple locks cover the transition over the ears.
        for i in range(12):
            z = 60 - i * 5
            lock(
                [
                    (s * 54, 1722, z),
                    (s * 70, 1702, z + 4),
                    (s * 76, 1673, z),
                    (s * 74, 1664, z - 18),
                    (s * 69, 1652, z - 43),
                ],
                8,
                4,
                0,
            )
        # Fine hair at the sideburns, combed behind the ears.
        for i in range(9):
            x = 70 + rand(1, 4)
            z = 49 - rand(0, 9)
            lock(
                [
                    (s * 64, 1697, z),
                    (s * 75, 1675, z),
                    (s * x, 1648, z - 5),
                    (s * (x - 5), 1625 + rand(-9, 8), z - 18),
                ],
                rand(2, 4),
                1.3,
                0,
                True,
            )

    # Sweep a continuous wave up from the roots, then bend it back into the
    # crown. Parallel grooves follow the part and break up the highlight.
    def wave(u, t):
        a = (u - 0.5) * 2.73
        k = sin(a)
        f = sin(pi * t)
        x = (73 + 8 * f) * k - 13 * f * (1 - k * k)
        crest = 1777 - 56 * k * k - 9 * k - 11 * exp(-(((k - 0.44) / 0.13) ** 2))
        root = (
            1716
            - 6 * cos(5 * a)
            - 53 * abs(k) ** 4
            + 1.1 * cos(21 * a)
            + 0.85 * sin(59 * a)
        )
        y = root + (crest - root) * sin(t * 2.19)
        z = 91 + 26 * sin(4.32 * t) - 93 * t**3
        z *= cos(a) ** 0.79
        z -= 8 * exp(-(((k - 0.35) / 0.11) ** 2)) * f
        groove = (
            0.93 * sin(27 * a - 5 * t)
            + 0.52 * sin(61 * a + 2 * t)
            + 0.27 * cos(108 * a - 5 * t)
        ) * f
        z += groove * cos(2 * t)
        y += groove * sin(2 * t)
        v = 446 - (y - 1646) * 1.91
        v = clamp(
            v, 194 + abs(x) * 0.56 + max(0, x) * 0.28, 293 + max(0, abs(x) - 47) * 2.9
        )
        return (x, y, z), (2166 + 1.81 * x, v), "Head"

    hair.grid(86, 20, wave)
    for i in range(22):
        u = rand(0.12, 0.88)
        path = []
        for t in [0, 0.17, 0.35, 0.56, 0.75, 0.92]:
            p = Vector(wave(u - 0.07 * t, t)[0])
            p.y += sin(pi * t) * rand(-1, 1.7)
            p.z += sin(pi * t) * rand(0.3, 2)
            path.append(p)
        lock(path, rand(0.25, 0.61), 0.35, 0, True)
    for s in [-1, 1]:
        # The temporal planes blend into the hairline over the upper ear.
        def temple(u, t, s=s):
            a = 0.62 + 1.15 * u
            b = (0.95 - 0.5 * t) + 0.1 * sin(pi * u) * (1 - t)
            p = cap(a * s, b)
            p.x += s * 2 * sin(pi * t)
            p.z += 12 * (1 - u) * sin(pi * t)
            return p, (2166 + s * (122 + 18 * u), 378 - 102 * t - 16 * u), "Head"

        hair.grid(16, 10, temple, s < 0)
        for i in range(7):
            x = rand(45, 54)
            lock(
                [
                    (s * 31, 1732, 78),
                    (s * x, 1724, 83),
                    (s * (x + 5), 1704, 76),
                    (s * (x + 1), rand(1678, 1695), 76),
                ],
                rand(0.3, 1.4),
                0.5,
                0,
                True,
            )
