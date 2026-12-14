"""Facial sections, orbital folds, ear cartilage and swept locks."""

import itertools
import random
from math import cos, exp, pi, sin

import numpy as np
from mathutils import Vector
from model import TAU, clamp, hair, mix, sides, signed, skin, smooth, strands, weights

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
    (678, 21, 77, 15, 0),
    (681, 2, 62, 19, 0),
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


def stubble(sample, rows):
    """Grow tapered hairs from the actual cheek, chin and upper lip triangles."""
    rng = random.Random(202)
    pick = rng.uniform
    # Choose follicles by surface area. The lip and nose loops are much
    # closer together than those along the lower jaw.
    patches = []
    areas = []
    for j, v in enumerate(rows):
        if v < 468:
            break
        for i in range(8, 88):
            quad = [
                Vector(sample((i + a) / 96, (j + b) / (len(rows) - 1))[0])
                for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))
            ]
            for a, b, c in ((quad[0], quad[1], quad[2]), (quad[0], quad[2], quad[3])):
                cross = (b - a).cross(c - a)
                if cross.length < 0.001:
                    continue
                patches.append((a, b, c, cross.normalized()))
                areas.append(cross.length)
    count = 0
    for a, b, c, n in rng.choices(patches, weights=areas, k=40000):
        f, g = rng.random(), rng.random()
        if f + g > 1:
            f, g = 1 - f, 1 - g
        p = a + (b - a) * f + (c - a) * g
        x, y, z = p
        s = 1 if x > 0 else -1
        r = abs(x)
        if z < 0 or (z < 32 and r < 49):
            continue
        lip = z > 84 and r < 34 and 1580 < y < 1597
        if lip:
            density = (
                smooth(y, 1579, 1586) * (1 - smooth(y, 1590, 1596)) * smooth(r, 0, 6)
            )
        elif z > 74 and r < 35:
            density = (1 - smooth(y, 1549, 1568)) + 0.7 * (1 - smooth(r, 4, 16)) * exp(
                -(((y - 1559) / 5) ** 2)
            )
        else:
            line = 1576 + 23 * smooth(r, 31, 68) + 33 * exp(-(((z - 36) / 16) ** 2))
            density = smooth(line - y, -11, 11) * (
                1 - smooth(z, 76, 87) * (1 - smooth(r, 27, 39))
            )
        if density < rng.random():
            continue
        down = Vector(
            (
                s * pick(0.22, 0.86) if lip else -s * pick(0.08, 0.49),
                -1,
                pick(-0.15, 0.35),
            )
        )
        along = (down - n * down.dot(n)).normalized()
        grow = (along + n * pick(0.29, 0.92)).normalized()
        transverse = n.cross(grow).normalized()
        width = (transverse + n * pick(-0.64, 0.64)) * pick(0.085, 0.195)
        length = pick(0.9, 2.4) if not lip else pick(1.2, 2.6)
        hair.bristle(p - n * 0.07, width, p + grow * length)
        count += 1
        if count >= 7000:
            break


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
        y += (3 + (13 - 9 * smooth(v, 634, 681)) * (1 - c)) * smooth(v, 580, 681)
        # Flatten only the central portrait. Past the cheekbones, unwrap
        # around the head so a profile has its own texels through the nape.
        b = abs(a)
        distance = mix(r / S, 105 + 126 * (b - 0.83), smooth(b, 0.76, 0.98))
        uvx = 1996 + distance * (1 if x >= 0 else -1)
        uvy = v
        z -= 9 * (1 - c * c) * smooth(v, 530, 675) * smooth(c, 0.21, -0.24)
        # The underside of the chin slopes back into the throat.
        y += 7 * smooth(b, 0.78, 1.67) * smooth(v, 547, 651)
        z += f * (
            2.7 * exp(-(((v - 583) / 22) ** 2)) - 1.8 * exp(-(((v - 614) / 12) ** 2))
        )
        lid = clamp(1 - ((r - 31.7) / 15.8) ** 2)
        closure = f * lid * smooth(v, 424, 437) * (1 - smooth(v, 456, 467))
        dy = clamp((v - 452) * S, -7.4, 2.2) * closure * (1 - smooth(r, 38, 43))
        if closure:
            z += 0.3 * lid * exp(-(((v - 438) / 3) ** 2))
        return (x, y, z), (uvx, uvy), "Head", (0, dy, abs(dy) * 0.17)

    skin.grid(96, len(rows) - 1, sample)
    stubble(sample, rows)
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

        # The pinna is a recessed shell, tipped out from the skull. Shape
        # its rim, antihelix and bowl in lateral coordinates, not by a front
        # projection through both surfaces of the ear.
        def ear(u, t, s=s):
            a = u * TAU
            r = sin(pi * t)
            h = r * cos(a)
            q = r * sin(a)
            y = 1628 + 30 * h + 2.6 * q - 3 * q * q
            z = 4 - 5 * h + (15 + 3.7 * h) * q - 4 * sin(3 * h) * q * q
            bowl = exp(-(((q - 0.25) / 0.46) ** 2) - ((h + 0.065) / 0.45) ** 2)
            ridge = exp(
                -(((q + 0.23 - 0.37 * h) / 0.22) ** 2) - ((h - 0.14) / 0.47) ** 2
            )
            rim = exp(-(((r - 0.85) / 0.121) ** 2))
            if t <= 0.5:
                x = (
                    80
                    - 6 * q
                    + 2 * h
                    + 4 * rim
                    + 3 * ridge
                    - 4 * bowl
                    + 3 * exp(-(((h - 0.46 - 0.27 * q) / 0.11) ** 2) - (q / 0.52) ** 2)
                )
            else:
                x = 64 + 17 * r**5 - 6 * q + 2 * h
            return (s * x, y, z), (1770 + 48 * q, 842 - 73 * h), "Head"

        skin.grid(32, 24, ear, s < 0)

        # Antihelix branches into two crura inside the upper rim.
        def cartilage(u, t, s=s):
            a = TAU * u
            h = -0.51 + 1.09 * t
            q = 0.24 - 0.64 * sin(pi * t)
            r = 2.7 * sin(pi * t) ** 0.52
            return (
                (
                    s * (81.6 - 6 * q + r * cos(a)),
                    1628 + 30 * h,
                    4 - 5 * h + 15 * q + r * sin(a),
                ),
                (1770 + 42 * q, 842 - 73 * h),
                "Head",
            )

        skin.grid(6, 14, cartilage, s < 0)

    # A sloping shoulder saddle, narrowing below the mandible and rounding
    # out behind the ears. Move the throat with the neck and keep the base
    # attached to the chest as the head turns.
    def neck(u, t):
        a = TAU * (u - 0.5)
        c = cos(a)
        y = 1426 + 176 * t
        flare = (1 - smooth(t, 0.02, 0.51)) ** 1.31
        radius = 43 + 9 * smooth(t, 0.6, 1) + 53 * flare
        tendon = exp(-(((abs(a) - (0.28 + 1.22 * t)) / 0.21) ** 2)) * sin(pi * t)
        x = (radius + 2.7 * tendon) * sin(a)
        z = -8 + (45 + 27 * flare + 2.8 * tendon + 11 * smooth(t, 0.66, 1)) * c
        z += 4 * exp(-((a / 0.27) ** 2) - ((t - 0.52) / 0.145) ** 2)
        z -= 3 * smooth(t, 0.38, 0.72) + 4 * smooth(t, 0.68, 1)
        uv = (982 + 294 * (u - 0.5), 1504 - 165 * t)
        bone = weights("Spine2", "Neck", smooth(t, 0.26, 0.73))
        if t > 0.73:
            bone = weights("Neck", "Head", smooth(t, 0.73, 1))
        return (x, y, z), uv, bone

    skin.grid(48, 18, neck)


def hairstyle():
    """Sweep layered, cutout locks from the part, with independently curling tips."""
    rng = random.Random(919)
    rand = rng.uniform
    centre = Vector((0, 1655, 0))

    def lock(guide, width, loose=False, steps=12):
        points = list(map(Vector, guide))
        # Ease control points at tight turns so the locks arc over the crest.
        points = (
            [points[0]]
            + [(a + 5 * b + c) / 7 for a, b, c in zip(points, points[1:], points[2:])]
            + [points[-1]]
        )

        def point(t):
            q = t * (len(points) - 1)
            i = min(int(q), len(points) - 2)
            f = q - i
            a, b, c, d = (
                points[max(0, i - 1)],
                points[i],
                points[i + 1],
                points[min(i + 2, len(points) - 1)],
            )
            return b + 0.5 * f * (
                (c - a) + f * ((2 * a - 5 * b + 4 * c - d) + f * (3 * (b - c) + d - a))
            )

        frames = []
        twist = rand(-0.32, 0.32)
        for j in range(steps + 1):
            t = j / steps
            p = point(t)
            tangent = (point(min(t + 0.004, 1)) - point(max(t - 0.004, 0))).normalized()
            across = tangent.cross(p - centre).normalized()
            if frames and frames[-1][1].dot(across) < 0:
                across.negate()
            normal = across.cross(tangent)
            frames.append((p, across, normal))
        reverse = rng.randrange(2)

        def tuft(u, t):
            p, w, n = frames[round(t * steps)]
            f = 2 * u - 1
            scale = (
                width
                * (0.12 + 0.92 * smooth(t, 0, 0.27))
                * (1 - 0.8 * smooth(t, 0.54, 1))
            )
            p = p + scale * (w * f + n * (0.26 * (1 - f * f) + twist * f * sin(t * pi)))
            return (
                p,
                (942 + 128 * loose + 123 * (1 - u if reverse else u), 1002 + 251 * t),
                "Head",
            )

        strands.grid(2 if loose else 3, steps, tuft)

    # Follow the actual skull sections from crown to nape. Stagger the
    # shorter outer layer and curve each end away from the underlying wave.
    for tier, count in enumerate((46, 39, 33)):
        for i in range(count):
            a = 1.07 + (TAU - 2.14) * (i + rand(-0.45, 0.45)) / (count - 1)
            rear = smooth(min(a, TAU - a), 1.56, 2.45)
            low = 1661 - 92 * rear + rand(-10, 10)
            start = (1754, 1741, 1710)[tier] + rand(-7, 5)
            end = low + (0, 34, 3)[tier] + rand(-6, 10)
            phase = rand(0, TAU)
            sweep = rand(0.12, 0.30) * (1 if a < pi else -1)
            guide = []
            for j in range(7):
                t = j / 6
                y = mix(start, end, t)
                r, front, back, _ = profile(max(227, 446 + (1646 - y) / S))
                angle = a + sweep * (t - 0.54) + 0.145 * sin(6 * t + phase)
                c = cos(angle)
                depth = (front + back) / 2 + (front - back) / 2 * signed(
                    c, 0.68 if c > 0 else 1
                )
                lift = -4 + (8 + 3 * tier + rand(-2, 4)) * sin(pi * t) ** 0.64
                lift += smooth(t, 0.6, 1) * rand(4, 10 if tier else 7)
                guide.append(
                    (
                        (r + lift) * sin(angle),
                        y,
                        depth + lift * c - 6 * rear * smooth(t, 0.65, 1),
                    )
                )
            lock(guide, rand(8, 14) if tier < 2 else rand(4, 9), tier == 2, 10)

    # Each wave has its own crest, direction and fall. Leave air between
    # the swept fringe and the next wave instead of lofting a solid volume.
    waves = [
        [
            (13, 1709, 88),
            (-2, 1725, 105),
            (-27, 1729, 110),
            (-44, 1722, 106),
            (-49, 1704, 95),
            (-50, 1688, 87),
            (-55, 1677, 84),
        ],
        [
            (14, 1711, 91),
            (3, 1739, 102),
            (-17, 1746, 111),
            (-44, 1736, 105),
            (-60, 1717, 90),
            (-72, 1712, 70),
            (-80, 1710, 48),
        ],
        [
            (23, 1716, 84),
            (17, 1745, 99),
            (-4, 1761, 93),
            (-30, 1758, 94),
            (-53, 1737, 87),
            (-72, 1729, 65),
            (-83, 1724, 39),
        ],
        [
            (30, 1717, 72),
            (26, 1743, 82),
            (9, 1765, 79),
            (-17, 1770, 63),
            (-43, 1761, 61),
            (-66, 1743, 45),
            (-79, 1731, 22),
        ],
        [
            (35, 1716, 49),
            (30, 1748, 55),
            (12, 1771, 46),
            (-15, 1773, 31),
            (-47, 1765, 19),
            (-66, 1743, 3),
            (-69, 1721, -25),
        ],
        [
            (40, 1715, 34),
            (32, 1745, 27),
            (9, 1766, 14),
            (-16, 1771, -6),
            (-38, 1760, -33),
            (-54, 1744, -56),
            (-65, 1723, -61),
        ],
        [
            (16, 1706, 86),
            (31, 1723, 99),
            (48, 1719, 92),
            (55, 1700, 84),
            (58, 1673, 76),
        ],
        [
            (25, 1713, 81),
            (42, 1739, 86),
            (62, 1731, 76),
            (70, 1704, 63),
            (82, 1691, 37),
            (89, 1698, 16),
        ],
        [
            (28, 1708, 62),
            (41, 1745, 66),
            (60, 1742, 54),
            (78, 1723, 39),
            (80, 1702, 11),
            (87, 1694, -13),
        ],
        [
            (37, 1711, 35),
            (45, 1748, 33),
            (64, 1742, 17),
            (76, 1721, -1),
            (79, 1699, -30),
            (69, 1683, -52),
        ],
    ]
    for k, wave in enumerate(waves):
        for i in range(10):
            loose = i >= 6
            x = rand(-7, 7)
            y = rand(-5, 3)
            z = rand(-6, 6)
            guide = []
            for j, (a, b, c) in enumerate(wave):
                if k not in (5, 9):
                    other = waves[k + 1]
                    pos = j * (len(other) - 1) / (len(wave) - 1)
                    idx = min(int(pos), len(other) - 2)
                    target = Vector(other[idx]).lerp(Vector(other[idx + 1]), pos - idx)
                    a, b, c = Vector((a, b, c)).lerp(
                        target, (i % 6) / 6 if not loose else (i - 6) / 4
                    )
                if j == 0:
                    b += 9
                    c -= 14
                t = j / (len(wave) - 1)
                lift = sin(pi * t) * rand(1, 6) if loose else 0
                if k in (2, 3, 4) and j in (3, 4):
                    lift += 2.5 * sin(k * 2 + i * 0.61)
                tip = smooth(t, 0.58, 1)
                guide.append(
                    (
                        a + x + rand(-2, 2) + tip * rand(-8, 8),
                        b + y + lift + tip * rand(-10, 9),
                        c + z + 0.4 * lift + tip * rand(-6, 6),
                    )
                )
            lock(guide, rand(3, 8) if loose else rand(9, 14), loose, 15)

    for s in (-1, 1):
        for i in range(23):
            f = i / 22
            x = rand(-3, 4)
            y = 1717 - 51 * f + rand(-6, 6)
            z = 67 - 36 * f
            lock(
                [
                    (s * (42 + 16 * f), y - 2, z - 12),
                    (s * (61 + 9 * f), y + 7, z + 2),
                    (s * (74 + x), y + 2, z - 9),
                    (s * (80 + x), y - 6, z - 26),
                    (s * (82 + x), y + 1, z - 52),
                    (s * (71 + x), y + rand(-5, 14), z - 75),
                ],
                rand(7, 13),
                i % 3 == 0,
                10,
            )
        for i in range(14):
            f = i / 13
            lock(
                [
                    (s * (27 + 21 * f), 1740 - 30 * f, 36 + 30 * f),
                    (s * (45 + 16 * f), 1756 - 38 * f, 26 + 34 * f),
                    (s * (63 + 15 * f), 1742 - 34 * f, 15 + 22 * f),
                    (s * (76 + 8 * f), 1719 - 22 * f, -8 + 19 * f),
                    (s * rand(74, 85), 1698 - 25 * f, -31),
                    (s * rand(62, 78), rand(1670, 1707), -56),
                ],
                rand(6, 13),
                i % 3 == 0,
                11,
            )
        for i in range(13):
            z = rand(32, 53)
            x = rand(68, 73)
            lock(
                [
                    (s * 55, 1696, z - 16),
                    (s * 73, 1676, z),
                    (s * x, 1658, z - 6),
                    (s * (x - 3), rand(1628, 1650), z - 14),
                ],
                rand(3, 7),
                i % 2 == 0,
                8,
            )
    # Crown whorl swept back and slightly across the centre line.
    for i in range(24):
        f = (i - 12) / 12
        x = 54 * f
        h = 22 * f * f + rand(-4, 4)
        lock(
            [
                (x * 0.6, 1742 - h, 36),
                (x * 0.8, 1767 - h, 22),
                (x, 1771 - h, -6),
                (x + 6, 1764 - h, -36),
                (x + 2, 1747 - h, -66),
                (x - 6, 1729 - h, -90),
                (x - 8, rand(1690, 1715) - h, -102 + 16 * f * f),
            ],
            rand(7, 13),
            i % 2 == 0,
            11,
        )

    # Shorter hairs inside the high wave run back from the temple so
    # the roots remain covered even when seen edge-on.
    for i in range(15):
        f = i / 14
        x = (f - 0.5) * 87
        h = (2 * f - 1) ** 2 * 15 + rand(-4, 2)
        lock(
            [
                (x * 0.76, 1713 - h * 0.4, 68),
                (x, 1735 - h * 0.6, 95),
                (x - 3, 1748 - h, 91),
                (x - 7, 1759 - h, 68),
                (x, 1765 - h, 41),
                (x + 9, 1761 - h, 15),
                (x + 15, 1740 - h, -8),
            ],
            rand(10, 14),
            False,
            10,
        )

    # Loose curls separate from the main wave over the forehead, brush
    # out past the temple and turn back in at the ends.
    for i in range(11):
        x = rand(-8, 7)
        h = rand(-5, 6)
        lock(
            [
                (10, 1716, 81),
                (-7, 1719 + h, 105),
                (-25 + x, 1722 + h, 110),
                (-42 + x, 1716 + h, 101),
                (-49 + x, 1704, 95),
                (-50 + x, 1682 + h, 91),
                (-58 + x, 1670 + h, 85),
            ],
            rand(3, 7),
            i % 3 != 0,
            13,
        )
    for i in range(10):
        f = i / 9
        h = rand(-4, 4)
        lock(
            [
                (23, 1736, 54),
                (10, 1761 + h, 65 - 25 * f),
                (-19, 1773 + h, 63 - 42 * f),
                (-44, 1758 + h, 60 - 50 * f),
                (-63, 1740 + h, 49 - 66 * f),
                (-82, 1736 + h, 31 - 59 * f),
                (-87, 1744 + h, 18 - 52 * f),
            ],
            rand(0.65, 1.9),
            True,
            14,
        )
    for s in (-1, 1):
        for i in range(5):
            h = rand(-3, 5)
            x = rand(50, 56)
            lock(
                [
                    (s * 32, 1717, 75),
                    (s * 46, 1721 + h, 94),
                    (s * x, 1704 + h, 90),
                    (s * (x + 4), 1687 + h, 85),
                    (s * (x + 3), rand(1665, 1684), 82),
                ],
                rand(0.9, 2.6),
                True,
                10,
            )
