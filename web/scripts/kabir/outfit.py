"""Tailoring, accessories and articulated hands for the Fort outfit."""

import itertools
from math import cos, exp, pi, sin

from mathutils import Vector
from model import (
    TAU,
    clamp,
    cloth,
    denim,
    digits,
    gear,
    mix,
    sides,
    signed,
    skin,
    smooth,
    torso,
    weights,
)


def section(rows, y):
    for a, b in itertools.pairwise(rows):
        if y <= b[0]:
            return [
                mix(x, z, clamp((y - a[0]) / (b[0] - a[0])))
                for x, z in zip(a[1:], b[1:])
            ]
    return rows[-1][1:]


def button(x, y, z, r, group, uv, part=gear):
    def sample(u, t):
        a = u * TAU
        return (
            (x + r * t * cos(a), y + r * t * sin(a), z + r * 0.42 * (1 - t**4)),
            (uv[0] + r * t * 0.67 * cos(a), uv[1] - r * t * 0.67 * sin(a)),
            group,
        )

    part.grid(10, 2, sample, True)


# Y, half width, front depth and rear depth
body_shape = [
    (872, 186, 136, 146),
    (925, 188, 132, 145),
    (985, 182, 116, 132),
    (1080, 170, 100, 111),
    (1154, 174, 107, 111),
    (1223, 182, 115, 119),
    (1280, 190, 127, 128),
    (1342, 201, 130, 134),
    (1395, 206, 111, 124),
    (1438, 213, 89, 109),
    (1465, 175, 70, 88),
    (1497, 104, 57, 71),
    (1512, 59, 51, 65),
]


def opening(y):
    return 45 + 34 * smooth(y, 1300, 1480) + 37 * (1 - smooth(y, 890, 1200))


def surface(x, y, back=False):
    width, f, b = section(body_shape, y)
    return (b if back else f) * max(0.002, 1 - (abs(x) / width) ** 2.45) ** 0.41


def jacket():
    def tee(u, t):
        a = (u - 0.5) * TAU
        y = 873 + 628 * t - 38 * max(0, cos(a)) ** 2 * t**9
        w, f, b = section(body_shape, y)
        x = (w - 7) * sin(a) * (1 - 0.32 * t**14)
        z = (f - 9 if cos(a) > 0 else b - 7) * signed(cos(a), 0.77) + 2 * sin(
            35 * t + 2 * a
        )
        z += 14 * max(0, cos(a)) * t**4
        fit = smooth(t, 0.858, 1)
        x = mix(x, 68 * sin(a), fit)
        z = mix(z, -6 + 67 * cos(a), fit)
        uv = (
            (1585 + clamp(x * 0.57, -46, 46), 1300 - 347 * t)
            if cos(a) > 0
            else (595 + x * 0.46, 839 - 5 * t)
        )
        return (x, y, z), uv, torso(y)

    cloth.grid(36, 24, tee)

    # Rolled ribbing around the scooped crew neck.
    def crew(u, t):
        p, _uv, wt = tee(u, 0.964 + t * 0.036)
        return (
            (p[0] * 1.027, p[1], p[2] * (1.04 + 0.019 * sin(pi * t))),
            (2166 + 61 * sin(TAU * (u - 0.5)), 824 - 12 * t),
            wt,
        )

    cloth.grid(36, 4, crew)
    for back in (False, True):

        def panel(u, t, back=back):
            a = (u - 0.5) * pi
            y = 890 + 622 * t
            w, _f, _b = section(body_shape, y)
            x = w * signed(sin(a), 0.82)
            if not back:
                gap = mix(opening(y), 55, smooth(y, 1370, 1500))
                x = (1 if u >= 0.5 else -1) * mix(gap, w, abs(sin(a)))
            z = surface(x, y, back) * smooth(abs(a), pi / 2, pi / 2 - 0.02)
            if not back:
                z -= 21 * smooth(y, 1432, 1495) * (1 - abs(sin(a)))
            folds = 3.1 * sin(11 * a + 2 * sin(t * 7)) + (2 + 3 * (1 - t)) * sin(
                25 * a + 2 * sin(t * 8)
            )
            folds += 5 * sin(52 * t + 4 * a) * exp(-(((t - 0.21) / 0.14) ** 2))
            taper = smooth(y, 930, 960) * (1 - smooth(y, 1380, 1470))
            z += folds * cos(a) * taper
            x += folds * sin(a) * 0.45 * taper
            if back:
                uv = (
                    602
                    - mix(clamp(0.506 * x, -119, 119), a * 77, smooth(y, 1350, 1430)),
                    818 - 427 * t,
                )
            else:
                uv = (
                    1354
                    + mix(clamp(x * 0.61, -117, 117), a * 77, smooth(y, 1350, 1430)),
                    841 - 425 * t,
                )
            return (x, y, -z if back else z), uv, torso(y)

        if back:
            cloth.grid(32, 30, panel, True)
        else:
            for s, _ in sides:
                cloth.grid(
                    16,
                    30,
                    lambda u, t, s=s: panel(0.5 + s * (0.00001 + 0.49999 * u), t),
                    s < 0,
                )
    for s, _ in sides:
        # Turned front placket with a double seam and raised metal snaps.
        def placket(u, t, s=s):
            y = 890 + 567 * t - 13 * u * t**5
            x = s * (opening(y) + 31 * u - 3 - 25 * smooth(y, 1360, 1443))
            z = surface(x, y) + 8 + 2 * sin(u * pi) + 6 * smooth(y, 1390, 1443)
            return (
                (x, y, z),
                (1391 + 7 * u, 778 - 137 * t),
                torso(y),
            )

        cloth.grid(4, 24, placket, s < 0)
        for y in range(927, 1390, 96):
            x = -opening(y) - 12
            button(x, y, surface(x, y) + 12, 7, torso(y), (1434, 544))

        # Pleated chest pockets with a shaped flap.
        def pocket(u, t, s=s):
            x = s * (78 + 91 * u)
            y = 1218 + 119 * t + 19 * abs(2 * u - 1) * (1 - t)
            return (
                (x, y, surface(x, y) + 9 + 2 * sin(pi * u)),
                (1396 + 67 * u, 622 - 96 * t),
                torso(y),
            )

        cloth.grid(8, 6, pocket, s < 0)

        def flap(u, t, s=s):
            x = s * (76 + 96 * u)
            y = 1295 + 45 * t + 14 * abs(2 * u - 1) * (1 - t)
            return (x, y, surface(x, y) + 15), (1395 + 71 * u, 557 - 33 * t), torso(y)

        cloth.grid(8, 3, flap, s < 0)

        # A single rolled leaf on each side, from centre back to the
        # point. Each section joins the inner fold to its turned hem.
        sections = [
            ((0, 1543, -72), (0, 1484, -102)),
            ((32, 1540, -64), (52, 1483, -99)),
            ((51, 1534, -47), (85, 1481, -81)),
            ((56, 1528, -19), (106, 1473, -53)),
            ((55, 1521, 11), (116, 1465, -9)),
            ((54, 1506, 41), (118, 1458, 43)),
            ((55, 1492, 67), (117, 1448, 78)),
            ((55, 1476, 83), (119, 1439, 96)),
            ((55, 1459, 94), (122, 1431, 104)),
            ((54, 1448, 104), (124, 1435, 109)),
        ]

        def collar(u, t, s=s, sections=sections):
            i = min(len(sections) - 2, int(t * (len(sections) - 1)))
            f = t * (len(sections) - 1) - i
            inner, outer = (
                Vector(a).lerp(Vector(b), f)
                for a, b in zip(sections[i], sections[i + 1])
            )
            p = inner.lerp(outer, u)
            roll = sin(pi * u) * (3 + 3 * t) + 1.4 * sin(2 * pi * u) * t
            p.x += roll * sin(pi * t)
            p.z -= roll * cos(pi * t)
            p.y -= (4 * sin(pi * u) + 5 * u) * t**4
            p.x *= s
            uv = (2305 + 5 * t + (25 + 44 * t) * u, 723 + 82 * t - 6 * u)
            return p, uv, torso(p.y)

        cloth.grid(9, 18, collar, s < 0)

        # Close the inside of the stand down to the yoke. The fold and
        # lining share the upper edge even when the head turns away.
        def lining(u, t, collar=collar):
            p, _, _ = collar(0, t * 5 / 9)
            p.y -= u * (56 - 22 * t)
            p.x *= 1 + 0.08 * u
            p.z = p.z * (1 - 0.18 * u) - 13 * u * t
            return p, (593 + 52 * t, 415 + 39 * u), torso(p.y)

        cloth.grid(1, 12, lining, s > 0)

        # Turn the free edge under and put a double line of topstitching
        # along the point. Follow the same skin weights as the cloth.
        def edging(u, t, collar=collar, s=s):
            p, _, group = collar(u, 1)
            p += Vector((-s * 1.5 * t, -2.9 * t, -4 * t))
            return p, (2315 + 61 * u, 809 + 4 * t), group

        cloth.grid(12, 2, edging, s < 0)
        for row in (0.948, 0.969):

            def seam(u, t, row=row, collar=collar):
                p, _, group = collar(u, row + t * 0.008)
                p.z += 0.52
                return p, (2320 + 48 * u, 804 + t), group

            cloth.grid(12, 1, seam, s < 0)


def arms():
    sleeve_shape = [
        (131, 61),
        (162, 80),
        (203, 82),
        (240, 77),
        (282, 73),
        (352, 65),
        (412, 62),
        (450, 68),
        (468, 64),
        (489, 65),
        (519, 60),
        (546, 55),
        (554, 47),
    ]
    for s, side in sides:

        def arm_weights(x, side=side):
            if x < 175:
                return weights("Spine2", side + "Shoulder", smooth(x, 106, 170))
            if x < 300:
                return weights(side + "Shoulder", side + "Arm", smooth(x, 175, 251))
            return weights(side + "Arm", side + "ForeArm", smooth(x, 402, 537))

        def sleeve(u, t, back, s=s):
            a = (u - 0.5) * pi + (pi if back else 0)
            x = 131 + 423 * t
            (r,) = section(sleeve_shape, x)
            ripple = sin(56 * t + 2 * sin(a * 2 + 5 * t)) * (
                1.5 + 3.1 * smooth(t, 0.33, 0.71)
            )
            r += ripple + 2.7 * cos(6 * a + 5 * t)
            y = 1428 + r * sin(a)
            z = -30 + r * 1.13 * cos(a)
            uv = 848 + 145 * (u + (1 if back else 0)), 410 + 382 * t
            return (s * x, y, z), uv, arm_weights(x)

        for back in (False, True):
            cloth.grid(10, 34, lambda u, t, back=back: sleeve(u, t, back), s > 0)

        def cuff(u, t, s=s):
            a = TAU * u
            x = 503 + 55 * t + 3 * sin(2 * a)
            r = 65 + 5 * sin(pi * t) + 2 * cos(3 * a + t) - 27 * smooth(t, 0.77, 1)
            return (
                (s * x, 1428 + r * sin(a), -30 + 1.07 * r * cos(a)),
                (1547 + 23 * sin(a), 690 + 24 * t),
                arm_weights(x),
            )

        cloth.grid(20, 6, cuff, s > 0)

        def forearm(u, t, s=s, side=side):
            x = 529 + 275 * t
            a = TAU * u
            h, d = section(
                [
                    (529, 47, 51),
                    (566, 42, 47),
                    (607, 39, 44),
                    (666, 31, 37),
                    (711, 24, 29),
                    (741, 24, 40),
                    (775, 19, 46),
                    (793, 14, 39),
                    (804, 5, 23),
                ],
                x,
            )
            y = 1428 + h * sin(a)
            z = -30 + d * cos(a) + 3 * t
            group = weights(side + "ForeArm", side + "Hand", smooth(x, 685, 742))
            return (
                (s * x, y, z),
                (1181 - 17 * t + 12 * sin(a), 734 + 73 * min(1, t * 1.48)),
                group,
            )

        skin.grid(16, 20, forearm, s > 0)
        for finger, path in digits.items():

            def digit(u, t, finger=finger, path=path, s=s, side=side):
                i = min(2, int(t * 3))
                x, y, z = [mix(a, b, t * 3 - i) for a, b in zip(path[i], path[i + 1])]
                r = (
                    (13 if finger == "Thumb" else 10.4)
                    * (1 - 0.25 * t)
                    * (1 - 0.96 * smooth(t, 0.84, 1))
                )
                bone = side + "Hand" + finger
                prev = side + "Hand" if i == 0 else bone + str(i)
                return (
                    (s * x, y + r * sin(u * TAU), z + r * cos(u * TAU)),
                    (1168 + 6 * sin(u * TAU), 768 + 31 * t),
                    weights(prev, bone + str(i + 1), smooth(t * 3 - i, 0, 0.53)),
                )

            skin.grid(8, 10, digit, s > 0)

        def band(u, t, s=s, side=side):
            a = TAU * u
            r = 32 + 2 * sin(pi * t)
            return (
                (
                    s * (680 + (26 if s > 0 else 13) * t),
                    1428 + r * sin(a),
                    -30 + (r + 4) * cos(a),
                ),
                (1540 + 8 * sin(a), 816 + 9 * t),
                side + "ForeArm",
            )

        gear.grid(20, 3, band, s > 0)

    def dial(u, t):
        a = TAU * u
        r = 25 * t
        return (
            (693 + r * cos(a), 1466 - 11 * t**9, -30 + r * sin(a)),
            (2186 + r * 2.1 * cos(a), 1085 + r * 2.1 * sin(a)),
            "LeftForeArm",
        )

    gear.grid(28, 5, dial)


def sling():
    # Front belt, shoulder pad, side return and short back strap follow
    # identical weights to the corresponding horizontal coat sections.
    path = [
        (-155, 1044, -85),
        (-183, 1037, -42),
        (-187, 1040, 0),
        (-179, 1050, 63),
        (-148, 1103, 99),
        (-112, 1156, 119),
        (-76, 1203, 137),
        (-34, 1260, 157),
        (12, 1317, 162),
        (55, 1372, 151),
        (118, 1428, 116),
        (132, 1465, 79),
        (141, 1492, 38),
        (141, 1502, -3),
        (139, 1493, -48),
        (132, 1471, -81),
        (123, 1443, -124),
        (109, 1405, -138),
        (95, 1359, -144),
        (80, 1307, -151),
        (61, 1251, -151),
    ]

    def belt(u, t):
        i = round(t * (len(path) - 1))
        p = Vector(path[i])
        tangent = (
            Vector(path[min(i + 1, len(path) - 1)]) - Vector(path[max(i - 1, 0)])
        ).normalized()
        n = Vector((p.x * 0.32, max(0, p.y - 1420), p.z)).normalized()
        across = tangent.cross(n).normalized()
        pad = 10 <= i <= 16
        p += across * (u - 0.5) * (59 if pad else 39)
        p += n * (2 * sin(pi * u) + 1)
        if i >= 4 and i <= 11:
            p.z = (
                surface(p.x, p.y)
                + (17 if i in (4, 5, 6, 9) else 12)
                + 10 * smooth(i, 8, 10)
            )
        if i in (9, 10, 11):
            p.z = max(p.z, 118 - 0.55 * (p.y - 1395) - 0.19 * (p.x - 85))
        if i >= 15:
            p.z = -surface(p.x, p.y, True) - (18 if i == 15 else 12)
        if 11 <= i <= 14:
            p.y -= 13
        return p, (835 + 77 * u, 998 + 202 * t), torso(p.y)

    gear.grid(8, len(path) - 1, belt)
    for edge in [0.07, 0.93]:

        def piping(u, t, edge=edge):
            p, _uv, group = belt(edge + u * 0.03, t)
            n = Vector((p.x * 0.34, max(0, p.y - 1420), p.z)).normalized()
            return p + n * 1.1, (2376 + u * 2, 731 + 25 * t), group

        gear.grid(1, len(path) - 1, piping)

    # Leather pouch, inset panel and zipper on the biased lower seam.
    def pouch(u, t):
        a = (u - 0.5) * TAU
        l = signed(sin(a), 0.44) * 142 * sin(pi * t) ** 0.22
        h = 158 * (t - 0.5)
        x = 41 + 0.842 * l - 0.54 * h
        y = 1161 - 0.54 * l - 0.842 * h
        z = -139 - 51 * signed(cos(a), 0.61) * sin(pi * t) ** 0.3 + 46 * (x / 180) ** 2
        uv = 1963 + l * 0.77 - 0.47 * h, 1316 + l * 0.47 + 0.77 * h
        return (-x, y, z), uv, torso(y)

    gear.grid(32, 16, pouch)


def legs():
    leg = [
        (103, 62, 74),
        (129, 66, 80),
        (175, 62, 80),
        (233, 61, 75),
        (349, 61, 78),
        (429, 63, 69),
        (500, 66, 72),
        (552, 68, 79),
        (638, 75, 91),
        (726, 81, 99),
        (796, 85, 105),
        (874, 92, 112),
        (966, 91, 105),
    ]
    for s, side in sides:

        def lower(y, side=side):
            if y < 230:
                return weights(side + "Foot", side + "Leg", smooth(y, 64, 161))
            if y < 700:
                return weights(side + "Leg", side + "UpLeg", smooth(y, 433, 563))
            return weights(side + "UpLeg", "Hips", smooth(y, 808, 966))

        def jeans(u, t, back, s=s):
            y = 103 + 863 * t
            a = (u - 0.5) * pi + (pi if back else 0)
            rx, rz = section(leg, y)
            crease = sin(y * 0.146 + sin(a * 2.6) * 2) * 4 + 3 * sin(5 * a + t * 22)
            crease *= (
                0.28 + exp(-(((y - 487) / 86) ** 2)) + exp(-(((y - 170) / 76) ** 2))
            )
            x = 81 + (rx + crease) * sin(a)
            z = (
                10
                - 28 * (1 - smooth(y, 107, 509))
                - 12 * smooth(y, 507, 895)
                + (rz + crease) * cos(a)
            )
            if not back:
                uv = 1359 + s * (81 + sin(a) * 42 + 25 * (1 - t)), 1352 - 491 * t
            else:
                uv = 600 - s * (77 + sin(a) * 42 + 31 * (1 - t)), 1366 - 513 * t
            return (s * x, y, z), uv, lower(y)

        for back in (False, True):
            denim.grid(11, 49, lambda u, t, back=back: jeans(u, t, back), s < 0)

        def cargo(u, t, s=s):
            y = 590 + 161 * t + 6 * cos(u * TAU)
            x = 81 + (section(leg, y)[0] + 10 + 5 * smooth(t, 0.73, 0.76)) * (
                1 - 1.48 * (u - 0.5) ** 2
            )
            z = -54 + 114 * u
            return (s * x, y, z), (458 + 24 * u, 1055 - 107 * t), lower(y)

        denim.grid(6, 8, cargo, s > 0)

        # Rounded toe box, welt, tread and quarter. The forefoot bends
        # independently during push-off without dragging the heel with it.
        def boot(u, t, s=s, side=side):
            a = (u - 0.5) * TAU
            y, w, d, c = [
                (0, 54, 131, 53),
                (4, 57, 134, 53),
                (18, 58, 135, 53),
                (21, 60, 135, 53),
                (25, 61, 136, 53),
                (29, 58, 133, 53),
                (31, 57, 132, 53),
                (42, 57, 131, 53),
                (56, 56, 128, 50),
                (65, 54, 116, 43),
                (72, 54, 103, 33),
                (83, 53, 90, 19),
                (99, 53, 77, 6),
                (122, 53, 69, -6),
                (149, 54, 64, -11),
                (181, 52, 59, -11),
            ][round(t * 15)]
            x = 81 + w * signed(sin(a), 0.72) * (1 + 0.08 * cos(a))
            z = c + d * signed(cos(a), 0.75)
            return (
                (s * x, y, z),
                (1480 + 31 * sin(a), 1449 - min(86, y * 0.94)),
                weights(side + "Foot", side + "ToeBase", smooth(z, 83, 133)),
            )

        gear.grid(24, 15, boot, s < 0)

        def sole(u, t, s=s):
            (x, _y, z), _uv, g = boot(u, 0)
            return (mix(s * 81, x, t), 0, mix(53, z, t)), (952, 1274), g

        gear.grid(24, 2, sole, s < 0)
        for j in range(4):

            def lace(u, t, j=j, s=s, side=side):
                x = 81 + (u - 0.5) * 62
                y = 74 + j * 11 + 4 * t + 6 * u
                z = 137 - j * 17 - 19 * (2 * u - 1) ** 2
                return (s * x, y, z), (1921 + 12 * u, 1288 + 2 * t), side + "Foot"

            gear.grid(8, 1, lace, s < 0)
