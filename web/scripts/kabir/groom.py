"""Fort haircut. Tapered solid locks, short at the ears, swept from a broken part."""

import random
from math import cos, pi, sin

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from model import TAU, mix, skin, smooth, strands, xyz


def bake_hair(sheet):
    # Four variations of *opaque* fibre colour. A mip averages the grain
    # without changing the silhouette or opening holes through to the sky.
    rng = np.random.default_rng(55)
    y, x = np.mgrid[0:256, 0:64]
    t = y / 255
    for j in range(4):
        u = (x % 64) / 64
        wave = 2.8 * np.sin(t * 7 + j) + 1.3 * np.sin(t * 15 + 3 * j)
        f = x + wave + 0.85 * np.sin(x * 0.24 + t * 6)
        grain = np.interp(f % 64, np.arange(65), rng.uniform(-1, 1, 65))
        value = (
            25 + 3 * j + 16 * grain + 4 * np.cos(2.45 * f) + 3 * np.sin(f * 0.6)
        ) * (0.55 + 0.48 * np.sin(t * pi) ** 0.65)
        value += 7 * np.cos(2 * pi * (u + 0.07 * t))
        value += (
            15
            * np.exp(-(((t - 0.39 - 0.05 * np.sin(f * 0.26 + j)) / 0.14) ** 2))
            * (0.7 + 0.45 * grain)
        )
        value = np.maximum(8, value)
        sheet[1000:1256, 940 + 64 * j : 1004 + 64 * j, :3] = value[..., None] * [
            1 / 255,
            0.88 / 255,
            0.79 / 255,
        ]


def lock_brush(centre, rng):
    def tuft(path, width, depth, steps=10, segments=6, bind=None):
        # Catmull-Rom centreline with an elliptical section. Transport the
        # width axis along the centreline so a curl never flips inside out.
        pts = list(map(Vector, path))

        def centreline(t):
            s = t * (len(pts) - 1)
            i = min(int(s), len(pts) - 2)
            f = s - i
            a, b, c, d = (
                pts[max(0, i - 1)],
                pts[i],
                pts[i + 1],
                pts[min(i + 2, len(pts) - 1)],
            )
            return b + 0.5 * f * (
                (c - a) + f * ((2 * a - 5 * b + 4 * c - d) + f * (3 * (b - c) + d - a))
            )

        frames = []
        for j in range(steps + 1):
            t = j / steps
            p = centreline(t)
            direction = (
                centreline(min(1, t + 0.004)) - centreline(max(0, t - 0.004))
            ).normalized()
            radial = p - centre
            radial.x *= 1.35
            radial.normalize()
            if j == 0:
                across = direction.cross(radial).normalized()
            else:
                across = (across - direction * across.dot(direction)).normalized()
            up = across.cross(direction)
            frames.append((p, across, up, radial))
        patch = rng.randrange(4)

        def section(u, t):
            p, w, n, radial = frames[round(t * steps)]
            radius = (0.04 + 0.96 * smooth(t, 0, 0.29)) * (
                1 - 0.987 * smooth(t, 0.38, 1)
            )
            a = TAU * u
            point = p + radius * (w * (width * sin(a)) + n * (depth * cos(a)))
            norm = (w * (sin(a) * depth / width) + n * cos(a)).normalized()
            norm = norm.lerp(radial, 0.51 if width > 2 else 0.73).normalized()
            strands.normals.append(xyz(norm).normalized())
            return (
                point,
                (942 + 64 * patch + 59 * u, 1004 + 246 * t),
                bind(point) if bind else "Head",
            )

        strands.grid(segments, steps, section)

    return tuft


def hairstyle():
    rng = random.Random(963)
    uniform = rng.uniform
    centre = Vector((0, 1657, 2))
    strands.normals = []
    # Cast against Kabir's finished head so the roots track his actual
    # hairline. The arm and clothing meshes are built after this step.
    scalp = BVHTree.FromPolygons(
        [(v.x * 1000, v.z * 1000, -v.y * 1000) for v in skin.verts],
        skin.faces,
        all_triangles=True,
    )

    def at(a, e, height):
        ray = Vector((0.79 * sin(a) * cos(e), sin(e), cos(a) * cos(e))).normalized()
        p, _, _, _ = scalp.ray_cast(centre, ray, 180)
        return p + ray * height

    tuft = lock_brush(centre, rng)

    # Short oblique growth from the parietal ridge, curving around
    # the ears. Stagger the nape instead of drawing a single hem.
    for s in (-1, 1):
        for tier, count in enumerate((26, 18)):
            for j in range(count):
                a = mix(1.01, pi, (j + uniform(-0.22, 0.22)) / (count - 1))
                rear = smooth(a, 1.8, 2.46)
                start = uniform(0.58, 0.87) + 0.20 * tier
                end = uniform(-0.03, 0.11) - 0.71 * rear + 0.28 * tier
                drift = uniform(0.28, 0.54) * (1 - 0.89 * rear)
                roll = uniform(-0.06, 0.06)
                points = []
                for k in range(7):
                    t = k / 6
                    az = a - drift * (1 - t) + roll * sin(TAU * t) + 0.17 * rear * t * t
                    e = mix(start, end, t)
                    h = -3 * (1 - t) + (2 + 3 * tier) + sin(pi * t) * uniform(5, 8)
                    if k == 6:
                        h += uniform(-2, 4) - 6 * rear
                    points.append(at(s * az, e, h))
                tuft(points, uniform(6.3, 9.1), uniform(2.4, 4.7), 9, 5)

    # Crown whorl. Splay outwards from behind the part, turning into
    # the shorter back layers. Keep the two halves at different heights.
    for i in range(26):
        a = mix(1.2, TAU - 1.2, i / 25) + uniform(-0.04, 0.04)
        offset = uniform(-0.15, 0.15)
        peak = uniform(8, 16)
        points = []
        for k in range(7):
            t = k / 6
            e = mix(1.53 + offset, 0.33 + offset, t)
            h = -4 + peak * sin(pi * t) ** 0.85 + 8 * t
            p = at(a + 0.39 * (1 - t) + 0.09 * sin(TAU * t), e, h)
            p.x += 13 * (1 - t)
            points.append(p)
        tuft(points, uniform(7, 12), uniform(3.4, 6.1), 10)

    # A long S wave across the forehead and a shorter return on the part side.
    # Guides are in head space, growing from inside the roots. Split off
    # a few much smaller secondary locks at different points on each wave.
    def sweep(a, b, count, spread):
        for i in range(count):
            f = (i + uniform(-0.27, 0.27)) / (count - 1)
            lift = uniform(-5, 5)
            phase = uniform(0, TAU)
            guide = []
            for k, (v, w) in enumerate(zip(a, b)):
                t = k / (len(a) - 1)
                p = Vector(v).lerp(Vector(w), f)
                p += Vector(
                    (
                        uniform(-2, 2),
                        lift * sin(t * pi) + 2 * sin(t * 7 + phase),
                        spread * sin(t * 5 + phase),
                    )
                )
                p.z -= 13 * sin(pi * t) * sin(pi * f)
                p.y += 6 * sin(pi * t) * sin(pi * f) + 3 * sin(pi * t) * cos(10 * f)
                if k == 0:
                    p.y -= 6
                guide.append(p)
            tuft(guide, uniform(6.3, 10.5), uniform(3.8, 6.5), 15)
            if i % 2 == 0:
                second = []
                for k, p in enumerate(guide):
                    t = k / (len(guide) - 1)
                    q = p + (p - centre).normalized() * (
                        3.8 * sin(pi * t) + t * uniform(1, 4)
                    )
                    q += Vector(
                        (2 * cos(phase), 2 * sin(phase), 4 * sin(t * 6 + phase))
                    )
                    second.append(q)
                tuft(second, uniform(1.4, 2.8), 1.3, 12, 4)

    sweep(
        [
            (8, 1708, 77),
            (-4, 1720, 92),
            (-16, 1730, 102),
            (-34, 1729, 99),
            (-49, 1717, 89),
            (-59, 1702, 68),
            (-71, 1695, 46),
            (-78, 1702, 32),
        ],
        [
            (25, 1739, 7),
            (20, 1758, 6),
            (-3, 1762, -6),
            (-34, 1755, -20),
            (-56, 1749, -17),
            (-73, 1730, -29),
            (-80, 1718, -46),
            (-74, 1712, -58),
        ],
        20,
        5,
    )
    sweep(
        [
            (14, 1712, 77),
            (30, 1719, 90),
            (48, 1712, 82),
            (57, 1699, 74),
            (65, 1689, 61),
            (72, 1683, 48),
            (76, 1688, 37),
        ],
        [
            (15, 1736, 6),
            (32, 1752, 2),
            (54, 1748, -9),
            (70, 1730, -18),
            (73, 1714, -28),
            (79, 1705, -42),
            (73, 1695, -53),
        ],
        13,
        4,
    )

    # Follow the ridge backwards and turn into the longer wave. The part
    # narrows behind the hairline rather than running straight to the crown.
    for j in range(12):
        f = j / 11
        x = 15 - 31 * f
        z = 86 - 54 * f
        guide = [
            (x - 6, 1706 + 36 * f, z - 10),
            (x + 2, 1728 + 24 * f, z + 1),
            (x + 7, 1746 + 15 * f, z - 8),
            (x + 2, 1758 + 7 * f, z - 23),
            (x - 14, 1759 + 5 * f, z - 39),
            (x - 38, 1752 - 3 * f, z - 58),
            (x - 54, 1746 - 13 * f, z - 74),
        ]
        if j > 8:
            guide = [(a + 11, b - 5, c - 6) for a, b, c in guide]
        tuft(
            [(a + uniform(-2, 2), b + uniform(-2, 2), c) for a, b, c in guide],
            uniform(6, 9),
            uniform(3.8, 5.5),
            12,
            5,
        )

    # Overlap the roots of the shorter return along the part.
    for j in range(6):
        z = 84 - 11 * j
        y = 1710 + 6 * j
        tuft(
            [
                (14, y - 9, z - 12),
                (21, y + 9, z - 2),
                (31, y + 15, z + 1),
                (44, y + 13, z - 3),
                (57, y + 3, z - 11),
                (64, y - 4, z - 25),
            ],
            6.8,
            3.8,
            10,
            5,
        )

    # Lift smaller waves away from the forehead and let their tips double
    # back out of the main sweep. Keep flyaways grouped at the same roots.
    for guide in [
        [
            (10, 1704, 86),
            (-11, 1718, 103),
            (-31, 1721, 102),
            (-43, 1710, 99),
            (-46, 1691, 95),
            (-54, 1676, 83),
        ],
        [
            (35, 1700, 73),
            (43, 1711, 90),
            (51, 1706, 89),
            (54, 1690, 86),
            (59, 1678, 79),
        ],
        [
            (16, 1734, 43),
            (-3, 1753, 55),
            (-28, 1754, 59),
            (-53, 1749, 57),
            (-69, 1740, 46),
            (-78, 1745, 35),
        ],
        [
            (-21, 1730, 82),
            (-43, 1749, 82),
            (-61, 1740, 71),
            (-73, 1720, 57),
            (-84, 1714, 38),
            (-86, 1718, 28),
        ],
        [
            (-10, 1711, 86),
            (-26, 1716, 98),
            (-38, 1711, 96),
            (-41, 1696, 96),
            (-44, 1684, 95),
            (-51, 1677, 86),
        ],
        [
            (15, 1710, 70),
            (12, 1734, 91),
            (-3, 1744, 90),
            (-29, 1742, 84),
            (-57, 1742, 68),
            (-72, 1744, 59),
        ],
        [
            (19, 1740, 13),
            (9, 1762, 19),
            (-21, 1764, 23),
            (-37, 1764, 19),
            (-54, 1761, 6),
        ],
        [
            (33, 1731, 39),
            (51, 1737, 48),
            (69, 1725, 44),
            (76, 1709, 39),
            (82, 1707, 25),
        ],
    ]:
        for j in range(4):
            offset = Vector((uniform(-3, 3), uniform(-2, 2), uniform(-3, 3)))
            points = [
                Vector(p)
                + offset
                + Vector((uniform(-1, 1), uniform(-1, 1), uniform(-1, 1)))
                for p in guide
            ]
            tuft(
                points,
                2 if j == 0 else uniform(0.38, 0.96),
                1.2 if j == 0 else 0.45,
                12,
                4,
            )
