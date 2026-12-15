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
            21 + 2 * j + 23 * grain + 7 * np.cos(2.45 * f) + 4 * np.sin(f * 0.6)
        ) * (0.55 + 0.48 * np.sin(t * pi) ** 0.65)
        value -= 6 * np.cos(2 * pi * (u + 0.07 * t))
        value += (
            12
            * np.exp(
                -(((t - 0.27 - j * 0.09 - 0.05 * np.sin(f * 0.26 + j)) / 0.13) ** 2)
            )
            * (0.6 + 0.8 * grain)
        )
        # Scattered light shows through the loose, thinner bundles at the
        # temple. Lift their exposed ends instead of painting a black line.
        if j == 3:
            value = 0.64 * value + 18 + 25 * t**2
        value = np.maximum(6, value)
        sheet[1000:1256, 940 + 64 * j : 1004 + 64 * j, :3] = value[..., None] * [
            0.87 / 255,
            0.89 / 255,
            0.91 / 255,
        ]


def lock_brush(centre, rng):
    # Keep the distribution of fine fibres independent from guide placement.
    jitter = random.Random(129).uniform

    def tuft(path, width, depth, steps=10, segments=6, bind=None, wisps=0):
        # A uniform cubic B-spline relaxes the kinks at guide knots. Extend
        # the endpoints linearly to keep the roots and tips planted.
        pts = list(map(Vector, path))
        pts = [2 * pts[0] - pts[1], *pts, 2 * pts[-1] - pts[-2]]

        def centreline(t):
            s = t * (len(pts) - 3)
            i = min(int(s), len(pts) - 4)
            f = s - i
            a, b, c, d = pts[i : i + 4]
            return (
                a * (1 - f) ** 3
                + b * (4 - 6 * f * f + 3 * f**3)
                + c * (1 + 3 * f + 3 * f * f - 3 * f**3)
                + d * f**3
            ) / 6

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
            # Gently steer the transported frame back against the scalp.
            # A twisted solid lock otherwise presents its edge as a fin.
            tangent = direction.cross(radial)
            if j == 0:
                across = tangent.normalized()
            else:
                across = (across - direction * across.dot(direction)).normalized()
                if across.dot(tangent) > 0:
                    across = (across + tangent * 0.4).normalized()
            up = across.cross(direction)
            p += radial * (min(depth, 2.7) * sin(pi * t) ** 0.7)
            frames.append((p, across, up, radial))
        patch = rng.randrange(4)
        # Keep mip selection comparable on a broad lock and a single wisp.
        # The fourth tile is reserved for the translucent-looking tips.
        span = min(59, 6 * width)
        tile = 3 if width < 1.8 else patch % 3
        column = 942 + tile * 64 + (59 - span) * (patch + 0.5) / 4

        def taper(t):
            return (0.07 + 0.93 * smooth(t, 0, 0.22)) * (
                1 - 0.987 * smooth(t, 0.80 if width < 1.5 else 0.43, 1)
            )

        def section(u, t):
            p, w, n, radial = frames[round(t * steps)]
            radius = taper(t)
            # Put the UV seam underneath the lock, away from the glint.
            a = TAU * (u - (segments // 2) / segments)
            point = p + radius * (w * (width * sin(a)) + n * (depth * cos(a)))
            norm = (w * (sin(a) * depth / width) + n * cos(a)).normalized()
            norm = norm.lerp(radial, 0.71 if width > 2 else 0.82).normalized()
            strands.normals.append(xyz(norm).normalized())
            return (
                point,
                (column + span * u, 1004 + 246 * t),
                bind(point) if bind else "Head",
            )

        strands.grid(segments, steps, section)

        # Narrow, outward facing strips follow the transported frames. Let
        # them cross their parent lock, lift clear, then return at the tip.
        # The solid core remains opaque even when the strips turn edge-on.
        for i in range(wisps):
            lateral = jitter(-0.92, 0.92)
            height = jitter(0.7, 3.8)
            phase = jitter(0, TAU)
            thickness = jitter(0.25, 0.48)
            strand_column = 946 + 3 * 64 + jitter(0, 48)

            def fibre(u, t):
                p, w, n, radial = frames[round(t * steps)]
                roll = lateral + 0.39 * sin(t * TAU + phase)
                crest = taper(t)
                offset = width * roll * crest + (2 * u - 1) * thickness * (
                    0.06 + sin(pi * t) ** 0.55
                )
                rise = depth * cos(roll) * crest + height * sin(pi * t) * sin(
                    5 * t + phase
                )
                pos = p + w * offset + n * rise
                strands.normals.append(xyz(radial).normalized())
                return pos, (strand_column + 2 * u, 1004 + 246 * t), "Head"

            strands.grid(1, steps, fibre)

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
                    p = at(s * az, e, h)
                    # Break up the outline at the nape. Carry the longest
                    # locks below the hairline, clear of the neck and collar.
                    fall = rear * smooth(t, 0.54, 1)
                    p.y -= fall * (19 + 8 * sin(7 * j + s) - 10 * tier)
                    p.z += fall * (7 + 4 * cos(4 * j))
                    p.x += s * fall * (5 + 5 * sin(3 * j))
                    points.append(p)
                tuft(points, uniform(6.3, 9.1), uniform(2.4, 4.7), 8, 4)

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
        tuft(points, uniform(7, 12), uniform(3.4, 5.1), 9, 5, wisps=1)

    # A long S wave across the forehead and a shorter return on the part side.
    # Guides are in head space, growing from inside the roots. Split off
    # a few much smaller secondary locks at different points on each wave.
    def sweep(a, b, count, spread):
        for i in range(count):
            f = (i + uniform(-0.27, 0.27)) / (count - 1)
            lift = uniform(-2.5, 2.5)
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
                p.z -= 4 * sin(pi * t) * sin(pi * f)
                p.y += 12 * sin(pi * t) * sin(pi * f) + 2 * sin(pi * t) * cos(10 * f)
                if k == 0:
                    p.z -= 7
                guide.append(p)
            tuft(guide, uniform(7.3, 11.5), uniform(4.3, 6.5), 18, 5, wisps=2)
            if i % 2 == 0:
                second = []
                for k, p in enumerate(guide):
                    t = k / (len(guide) - 1)
                    q = p + (p - centre).normalized() * (
                        3.3 * sin(pi * t) + t * uniform(0.3, 2.5)
                    )
                    q += Vector(
                        (2 * cos(phase), 2 * sin(phase), 4 * sin(t * 6 + phase))
                    )
                    second.append(q)
                tuft(second, uniform(1.1, 2.1), 1.1, 12, 3)

    sweep(
        [
            (8, 1708, 77),
            (2, 1725, 84),
            (-14, 1734, 92),
            (-34, 1730, 94),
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
        3,
    )
    sweep(
        [
            (14, 1712, 77),
            (30, 1722, 85),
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
        3,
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
            (x + 4, 1744 + 15 * f, z - 9),
            (x - 1, 1754 + 7 * f, z - 25),
            (x - 14, 1759 + 5 * f, z - 41),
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
            wisps=2,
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
            (8, 1713, 76),
            (-11, 1723, 99),
            (-31, 1724, 104),
            (-43, 1710, 99),
            (-48, 1690, 95),
            (-51, 1672, 83),
        ],
        [
            (34, 1712, 69),
            (43, 1711, 90),
            (49, 1706, 91),
            (51, 1690, 88),
            (55, 1677, 79),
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
            (-80, 1714, 38),
            (-83, 1718, 28),
        ],
        [
            (-10, 1714, 76),
            (-26, 1718, 99),
            (-38, 1713, 100),
            (-41, 1696, 96),
            (-44, 1684, 95),
            (-48, 1679, 86),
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
            (73, 1716, 39),
            (78, 1709, 25),
        ],
    ]:
        for j in range(4):
            offset = Vector((uniform(-2, 2), uniform(-1, 1), uniform(-2, 2)))
            points = [
                Vector(p)
                + offset
                + Vector(
                    (
                        uniform(-1, 1),
                        uniform(-1, 1),
                        uniform(-1, 1) - 9 * smooth(p[2], 62, 99),
                    )
                )
                for p in guide
            ]
            tuft(
                points,
                1.18 if j == 0 else uniform(0.32, 0.69),
                0.82 if j == 0 else 0.4,
                14,
                3,
                wisps=1 if j == 0 else 0,
            )
