"""Surface-rooted facial hair and swept locks."""

import itertools
import random
from math import cos, exp, pi, sin

from mathutils import Vector
from model import TAU, clamp, hair, mix, signed, smooth, strands

# Skull guide for the hair. Height, half breadth, front and back in mm.
sections = [
    (1757, 9, 15, -18),
    (1752, 34, 52, -50),
    (1738, 59, 79, -83),
    (1716, 72, 97, -98),
    (1695, 75, 102, -101),
    (1671, 74, 103, -98),
    (1657, 73, 100, -96),
    (1646, 73, 98, -94),
    (1631, 74, 97, -91),
    (1617, 73, 96, -83),
    (1607, 72, 95, -77),
    (1596, 69, 96, -64),
    (1581, 66, 99, -50),
    (1567, 61, 97, -33),
    (1548, 50, 94, -17),
]


def profile(y):
    for a, b in itertools.pairwise(sections):
        if y >= b[0]:
            return [
                mix(p, q, clamp((y - a[0]) / (b[0] - a[0])))
                for p, q in zip(a[1:], b[1:])
            ]
    return sections[-1][1:]


def face():
    from anatomy import binding, head

    rng = random.Random(202)
    pick = rng.uniform
    patches, areas = [], []
    for triangle in head():
        a, b, c = map(Vector, triangle)
        if a.y > 1630 or a.y < 1524 or a.z < 15 or abs(a.x) > 69:
            continue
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
        if z < 19 or y < 1528 or (z < 41 and r < 49):
            continue
        lip = z > 84 and r < 29 and 1581 < y < 1595 - 0.01 * r * r
        if lip:
            density = (
                smooth(y, 1579, 1586)
                * (1 - smooth(y + 0.01 * r * r, 1589, 1596))
                * smooth(r, 0, 6)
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
        width = (transverse + n * pick(-0.64, 0.64)) * pick(0.096, 0.22)
        length = pick(0.9, 2.4) if not lip else pick(1.35, 2.9)
        hair.bristle(p - n * 0.07, width, p + grow * length)
        hair.bones[-3:] = [binding(x, y, z)] * 3
        count += 1
        if count >= 7000:
            break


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
                r, front, back = profile(y)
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
