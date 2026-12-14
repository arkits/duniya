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
        if c < 0:
            z -= 9 * (1 - c * c) * smooth(v, 530, 675)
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
        flare = (1 - smooth(t, 0.0, 0.54)) ** 1.55
        radius = 54 + 4 * smooth(t, 0.54, 1) + 36 * flare
        tendon = exp(-(((abs(a) - (0.28 + 1.22 * t)) / 0.21) ** 2)) * sin(pi * t)
        x = (radius + 2.2 * tendon + 3 * exp(-(((t - 0.36) / 0.15) ** 2))) * sin(a)
        z = -8 + (59 + 18 * flare + 3 * tendon) * c
        z += 4 * exp(-((a / 0.27) ** 2) - ((t - 0.52) / 0.145) ** 2)
        z -= 8 * smooth(t, 0.38, 0.72) + 6 * smooth(t, 0.68, 1)
        uv = (982 + 294 * (u - 0.5), 1504 - 165 * t)
        bone = weights("Spine2", "Neck", smooth(t, 0.26, 0.73))
        if t > 0.73:
            bone = weights("Neck", "Head", smooth(t, 0.73, 1))
        return (x, y, z), uv, bone

    skin.grid(48, 18, neck)


def hairstyle():
    """Comb overlapping locks from a right-hand part. Each UV strip runs
    along a lock, so individual fibres stay aligned around its bends."""
    rand = random.Random(847).uniform
    centroid = Vector((0, 1651, 0))

    def scalp(a, t):
        b = abs(a)
        edge = (
            1720
            - 6 * cos(4 * a)
            - 55 * smooth(b, 0.53, 1.25)
            - 28 * exp(-(((b - 1.13) / 0.14) ** 2))
            - 99 * smooth(b, 1.53, 2.22)
        )
        angle = np.arccos((edge - 1652) / 111) * t
        k = sin(angle)
        return Vector(
            (
                78 * k * sin(a),
                1652 + 111 * cos(angle),
                (
                    112
                    + 4 * smooth(cos(a), 0.45, 1)
                    - 20 * smooth(b, 1.8, 2.6) * smooth(t, 0.52, 1)
                )
                * k
                * cos(a),
            )
        )

    hair.grid(
        44,
        17,
        lambda u, t: (
            scalp((u - 0.5) * TAU, 1 - t),
            (956 + 219 * u, 1008 + 230 * t),
            "Head",
        ),
    )

    def comb(path, width, depth, *, wisps=1, steps=13):
        # Smooth centreline. Use the same frame for the main lock and its
        # wisps, keeping those fine hairs rooted even on a tight turn.
        path = [Vector(p) for p in path]

        def curve(t):
            n = len(path) - 1
            i = min(int(t * n), n - 1)
            f = t * n - i
            a, b, c, d = path[max(i - 1, 0)], path[i], path[i + 1], path[min(i + 2, n)]
            return b + 0.5 * f * (
                (c - a) + f * ((2 * a - 5 * b + 4 * c - d) + f * (3 * (b - c) + d - a))
            )

        frames = []
        drift = rand(-0.45, 0.45)
        for j in range(steps + 1):
            t = j / steps
            p = curve(t)
            tangent = (curve(min(t + 0.005, 1)) - curve(max(0, t - 0.005))).normalized()
            across = tangent.cross(p - centroid).normalized()
            if frames and frames[-1][1].dot(across) < 0:
                across.negate()
            normal = across.cross(tangent)
            frames.append((p, across, normal, tangent))

        start = rand(948, 1090)

        def bundle(u, t):
            p, w, n, _ = frames[round(t * steps)]
            angle = (u - 0.5) * 2.95 + drift * sin(t * pi)
            r = (0.09 + 0.91 * smooth(t, 0, 0.27)) * (1 - 0.997 * smooth(t, 0.48, 1))
            p = p + r * (w * width * sin(angle) + n * depth * cos(angle))
            return p, (start + u * min(95, 11 * width), 1005 + 242 * t), "Head"

        hair.grid(3 if width > 4 else 2, steps, bundle)
        for _ in range(wisps):
            bias = rand(-0.96, 0.96)
            lift = rand(0.2, 3.9)
            spread = rand(-5, 5)
            fine = rand(0.10, 0.31)
            phase = rand(0, 2 * pi)

            def filament(
                u, t, bias=bias, lift=lift, spread=spread, fine=fine, phase=phase
            ):
                p, w, n, tangent = frames[round(t * steps)]
                r = sin(pi * t) ** 0.8
                p = p + w * (
                    width * bias * r + spread * t * t + fine * (u - 0.5) * (2 - t)
                )
                p += n * ((depth + lift + 0.71 * sin(phase + 8 * t)) * r + 1.4 * t * t)
                p += tangent * (lift * t * t)
                return p, (start + 20 + 3 * u, 1018 + 190 * t), "Head"

            hair.grid(1, steps, filament)

    # Crown and nape. Alternate shallow waves to vary the silhouette
    # without the regular radial ridges of a cap.
    for i in range(56):
        s = 1 if i % 2 else -1
        a = 1.17 + (i // 2) / 27 * 2.1
        phase = rand(0, 2 * pi)
        start = rand(0.02, 0.21)
        end = rand(1.03, 1.18)
        path = []
        for q in [0, 0.17, 0.34, 0.51, 0.67, 0.84, 1]:
            p = scalp(
                s * (a - 0.32 + 0.42 * q + 0.106 * sin(phase + 6 * q)),
                mix(start, end, q),
            )
            p += (p - centroid).normalized() * (
                rand(3, 8) * sin(pi * q)
                - 3.4
                + 3.8 * sin(pi * q) ** 2 * (1 - smooth(q, 0.35, 0.66))
            )
            p.y -= 3 * (1 - smooth(q, 0, 0.28))
            path.append(p)
        comb(path, rand(6, 11), rand(3, 6), steps=13)

    # Stagger the quiff in depth. Distinct guides for the loose low curl,
    # long central wave and short return around the part avoid aligned tips.
    guides = [
        (
            8,
            [
                (-18, 1705, 88),
                (-23, 1717, 104),
                (-38, 1723, 106),
                (-51, 1714, 97),
                (-55, 1697, 86),
                (-53, 1681, 82),
            ],
        ),
        (
            10,
            [
                (10, 1705, 87),
                (3, 1722, 103),
                (-15, 1734, 108),
                (-36, 1731, 105),
                (-57, 1714, 91),
                (-70, 1703, 66),
                (-75, 1697, 46),
            ],
        ),
        (
            11,
            [
                (17, 1709, 87),
                (13, 1732, 99),
                (-6, 1749, 102),
                (-31, 1751, 92),
                (-51, 1740, 83),
                (-67, 1720, 60),
                (-74, 1714, 36),
            ],
        ),
        (
            9,
            [
                (24, 1709, 77),
                (28, 1738, 90),
                (12, 1761, 83),
                (-18, 1769, 73),
                (-46, 1756, 65),
                (-61, 1738, 42),
                (-71, 1718, 22),
            ],
        ),
        (
            10,
            [
                (26, 1712, 58),
                (31, 1746, 62),
                (15, 1765, 52),
                (-16, 1770, 34),
                (-41, 1768, 20),
                (-57, 1747, 2),
                (-65, 1724, -18),
            ],
        ),
        (
            8,
            [
                (41, 1713, 42),
                (27, 1741, 31),
                (10, 1766, 8),
                (-16, 1768, -12),
                (-44, 1753, -28),
                (-55, 1724, -55),
            ],
        ),
        (
            9,
            [
                (13, 1698, 81),
                (29, 1718, 94),
                (46, 1719, 91),
                (59, 1705, 82),
                (64, 1684, 68),
                (67, 1665, 56),
            ],
        ),
        (
            11,
            [
                (23, 1707, 80),
                (40, 1737, 83),
                (55, 1731, 77),
                (68, 1715, 64),
                (80, 1700, 41),
                (83, 1693, 18),
                (78, 1687, 0),
            ],
        ),
        (
            9,
            [
                (25, 1705, 51),
                (38, 1746, 53),
                (59, 1739, 44),
                (78, 1715, 31),
                (79, 1706, 7),
                (80, 1690, -22),
            ],
        ),
        (
            8,
            [
                (19, 1711, 33),
                (35, 1746, 25),
                (53, 1748, 14),
                (74, 1729, 5),
                (79, 1714, -20),
                (68, 1694, -39),
            ],
        ),
    ]
    for index, (count, guide) in enumerate(guides):
        for i in range(count):
            f = i / (count - 1)
            x = rand(-6, 6)
            y = rand(-4, 3)
            # Fill from this guide toward its neighbour, with the roots
            # tucked against the head rather than exposed in silhouette.
            other = guides[index + 1][1] if index not in (5, 9) else guide
            path = []
            for j, here in enumerate(guide):
                v = j * (len(other) - 1) / (len(guide) - 1)
                k = min(int(v), len(other) - 2)
                target = Vector(other[k]).lerp(Vector(other[k + 1]), v - k)
                a, b, c = Vector(here).lerp(target, f * 0.95)
                if j == 0:
                    c -= 10
                    b += 6
                if j < 2 and index in (3, 4, 5, 8, 9):
                    b -= 6
                if j == len(guide) - 1 and index not in (0, 6):
                    a *= 0.89
                    b -= 7
                path.append(
                    (a + x + rand(-1.4, 1.4), b + y + rand(-2, 2), c + rand(-3, 3))
                )
            comb(path, rand(4, 8), rand(1.7, 4), wisps=2, steps=15)

    for s in [-1, 1]:
        # Brush the sides back above the ears, tapering down to sideburns.
        for i in range(20):
            f = i / 19
            x = rand(-3, 3)
            z = 67 - 28 * f
            y = 1714 - 51 * f + rand(-5, 5)
            comb(
                [
                    (s * (47 + 17 * f), y - 7, z - 13),
                    (s * (62 + 10 * f), y + 5, z + 2),
                    (s * (76 + x), y + 1, z - 9),
                    (s * (81 + x), y - 2, z - 32),
                    (s * (79 + x), y + 6, z - 57),
                    (s * (70 + x), y + 7, z - 73),
                ],
                rand(5, 9),
                rand(3, 5),
                steps=11,
            )
        for i in range(9):
            # Cross from the high wave into the shorter comb above the ear.
            f = i / 8
            comb(
                [
                    (s * (29 + 20 * f), 1752 - 36 * f, 45 + 15 * f),
                    (s * (48 + 18 * f), 1752 - 40 * f, 34 + 17 * f),
                    (s * (64 + 14 * f), 1740 - 43 * f, 19 + 12 * f),
                    (s * (72 + 9 * f), 1718 - 28 * f, -10),
                    (s * (71 + 6 * f), 1695 - 19 * f, -33),
                    (s * 64, 1676, -59),
                ],
                rand(4, 7),
                3.5,
                steps=11,
            )
        for i in range(9):
            x = rand(70, 75)
            z = rand(32, 51)
            comb(
                [
                    (s * 67, 1695, z - 4),
                    (s * 74, 1677, z),
                    (s * x, 1650, z - 5),
                    (s * (x - 3), rand(1615, 1639), z - 14),
                ],
                rand(1, 3.5),
                1.4,
                steps=8,
            )
        for i in range(7):
            x = rand(46, 54)
            comb(
                [
                    (s * 28, 1720, 79),
                    (s * (x - 5), 1721, 90),
                    (s * x, 1706, 89),
                    (s * (x + 1), rand(1673, 1699), 86),
                ],
                rand(0.4, 1.45),
                0.8,
                steps=10,
            )

    # Continue the sweep over the part and down the back of the crown.
    for i in range(13):
        f = (i - 6) / 6
        x = 53 * f
        h = 21 * f * f + rand(-2, 3)
        comb(
            [
                (x * 0.64, 1743 - h, 44),
                (x * 0.82, 1763 - h, 24),
                (x, 1769 - h, -7),
                (x + 3, 1763 - h, -40),
                (x, 1748 - h, -69),
                (x * 0.88, 1723 - h, -94),
                (x * 0.76, 1684 - h, -99),
            ],
            rand(7, 11),
            rand(3, 6),
            steps=12,
        )

    # Break up the crest where the top wave meets the shorter sides.
    for s in (-1, 1):
        for i in range(5):
            f = i / 4
            comb(
                [
                    (s * 26, 1740, 65 - 25 * f),
                    (s * 43, 1749 - 11 * f, 65 - 30 * f),
                    (s * 62, 1740 - 17 * f, 50 - 26 * f),
                    (s * 76, 1725 - 20 * f, 24 - 19 * f),
                    (s * 76, 1710 - 17 * f, -5 - 20 * f),
                    (s * 64, 1691, -33 - 16 * f),
                ],
                rand(5, 9),
                rand(2, 5),
                steps=11,
            )
