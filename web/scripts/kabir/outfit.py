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
    xyz,
)
from textiles import uv as pattern


def section(rows, y):
    for a, b in itertools.pairwise(rows):
        if y <= b[0]:
            return [
                mix(x, z, clamp((y - a[0]) / (b[0] - a[0])))
                for x, z in zip(a[1:], b[1:])
            ]
    return rows[-1][1:]


def button(x, y, z, r, group):
    def sample(u, t):
        a = u * TAU
        return (
            (x + r * t * cos(a), y + r * t * sin(a), z + r * 0.42 * (1 - t**4)),
            pattern("snap", 0.5 + 0.47 * t * cos(a), 0.5 - 0.47 * t * sin(a)),
            group,
        )

    gear.grid(10, 2, sample, True)


# Y, half width, front depth and rear depth
body_shape = [
    (872, 190, 137, 146),
    (925, 191, 137, 145),
    (985, 190, 136, 136),
    (1055, 185, 136, 121),
    (1115, 184, 133, 117),
    (1170, 184, 129, 117),
    (1223, 188, 127, 123),
    (1280, 193, 131, 130),
    (1342, 201, 131, 134),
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


def jacket(trucker=False):
    first_button = len(gear.verts)

    def tee(u, t):
        a = (u - 0.5) * TAU
        y = 873 + 628 * t - 38 * max(0, cos(a)) ** 2 * t**9
        w, f, b = section(body_shape, y)
        x = (w - 7) * sin(a) * (1 - 0.32 * t**14)
        z = (f - 9 if cos(a) > 0 else b - 7) * signed(cos(a), 0.77) + 2 * sin(
            35 * t + 2 * a
        )
        z += (14 * t**4 + 7 * exp(-(((y - 1390) / 42) ** 2))) * max(0, cos(a))
        if trucker:
            # Tuck the jersey clear of the deepest compression folds.
            z += 15 * max(0, -cos(a)) * smooth(y, 928, 1000) * smooth(y, 1470, 1350)
            z += 8 * max(0, cos(a)) * smooth(y, 982, 918)
        fit = smooth(t, 0.858, 1)
        x = mix(x, 60 * sin(a), fit)
        z = mix(z, -7 + 63 * cos(a), fit)
        uv = pattern("tee", 0.5 + clamp(x / 176, -0.48, 0.48), 1 - t)
        return (x, y, z), uv, torso(y)

    cloth.grid(32, 22, tee)

    # Rolled ribbing around the scooped crew neck.
    def crew(u, t):
        p, _uv, wt = tee(u, 0.964 + t * 0.036)
        return (
            (p[0] * 1.027, p[1], p[2] * (1.04 + 0.019 * sin(pi * t))),
            pattern("tee", u, 0.97 - 0.025 * t),
            wt,
        )

    cloth.grid(36, 4, crew)
    first_panel = len(cloth.verts)
    for back in (False, True):

        def panel(u, t, back=back):
            a = (u - 0.5) * pi
            y = 890 + 622 * t
            # Continue the chest and back to the same shoulder seam.
            # Round the top over the clavicle before it enters the sleeve.
            start = 1388
            h = min(start, y)
            w, _f, _b = section(body_shape, h)
            x = w * signed(sin(a), 0.82)
            if not back:
                gap = mix(opening(h), 55, smooth(h, 1370, start))
                x = (1 if u >= 0.5 else -1) * mix(gap, w, abs(sin(a)))
            z = surface(x, h, back) * smooth(abs(a), pi / 2, pi / 2 - 0.02)
            if y > start:
                angle = (y - start) / (1512 - start) * pi / 2
                span = abs(2 * u - 1)
                end = 55 + 123 * span
                if back:
                    end = 220 * span if span < 0.25 else 55 + 123 * (span - 0.25) / 0.75
                x = mix(x, (-1 if u < 0.5 else 1) * end, 1 - cos(angle))
                top = 1492 - 0.316 * max(0, end - 55) - 17 * smooth(end, 145, 178)
                y = start + (top - start) * sin(angle)
                z = mix(17 if back else -17, z, cos(angle))
                if not back:
                    z -= 12 * sin(2 * angle) * smooth(abs(x), 148, 98)
            folds = 3.1 * sin(11 * a + 2 * sin(t * 7)) + (2 + 3 * (1 - t)) * sin(
                25 * a + 2 * sin(t * 8)
            )
            folds += 5 * sin(52 * t + 4 * a) * exp(-(((t - 0.21) / 0.14) ** 2))
            if trucker and back:
                # Diagonal pulls converge under the load of the sling.
                folds += 6 * sin(43 * t - 7 * a) * exp(-(((t - 0.24) / 0.18) ** 2))
                folds += 4 * sin(35 * t + 8 * a) * exp(-(((t - 0.67) / 0.17) ** 2))
            taper = smooth(y, 930, 960) * (1 - smooth(y, 1360, 1420))
            z += folds * cos(a) * taper
            x += folds * sin(a) * 0.45 * taper
            uv = (
                pattern("back", u, 1 - t)
                if back
                else pattern("front", abs(2 * u - 1), 1 - t)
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
            z = surface(x, y) + 8 + 2 * sin(u * pi) - 4 * smooth(y, 1390, 1443)
            return (
                (x, y, z),
                pattern("placket", u, 1 - t),
                torso(y),
            )

        cloth.grid(4, 24, placket, s < 0)
        if s < 0:
            for y in range(927, 1390, 96):
                x = -opening(y) - 12
                button(x, y, surface(x, y) + 12, 7, torso(y))

        # Pleated chest pockets with a shaped flap.
        def pocket(u, t, s=s):
            x = s * (78 + 91 * u)
            y = 1218 + 119 * t + 19 * abs(2 * u - 1) * (1 - t)
            return (
                (x, y, surface(x, y) + 9 + 2 * sin(pi * u)),
                pattern("pocket", u, 1 - t),
                torso(y),
            )

        cloth.grid(8, 6, pocket, s < 0)

        def flap(u, t, s=s):
            x = s * (76 + 96 * u)
            y = 1295 + 45 * t + 14 * abs(2 * u - 1) * (1 - t)
            return (x, y, surface(x, y) + 15), pattern("flap", u, 1 - t), torso(y)

        cloth.grid(8, 3, flap, s < 0)
        button(s * 124, 1315, surface(124, 1315) + 16, 7, torso(1315))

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
            # The sling presses the left collar point against the chest.
            if s > 0:
                p.z -= 14 * smooth(u, 0.16, 0.76) * smooth(t, 0.68, 0.98)
            p.y += 8 * u * sin(pi * t)
            if trucker:
                p.y -= 17 * u * smooth(t, 0.54, 0)
                p.z += 5 * u * smooth(t, 0.44, 0)
            p.x *= s
            uv = pattern("collar", u, t)
            return p, uv, torso(p.y)

        cloth.grid(9, 18, collar, s < 0)

        # Close the inside of the stand down to the yoke. The fold and
        # lining share the upper edge even when the head turns away.
        def lining(u, t, collar=collar):
            p, _, _ = collar(0, t * 5 / 9)
            p.y -= u * (56 - 22 * t)
            p.x *= 1 + 0.08 * u
            p.z = p.z * (1 - 0.18 * u) - 13 * u * t
            return p, pattern("collar", 0.03 * u, t), torso(p.y)

        cloth.grid(1, 12, lining, s > 0)

        # Turn the free edge under and put a double line of topstitching
        # along the point. Follow the same skin weights as the cloth.
        def edging(u, t, collar=collar, s=s):
            p, _, group = collar(u, 1)
            p += Vector((-s * 1.5 * t, -2.9 * t, -4 * t))
            return p, pattern("collar", u, 1 - 0.02 * t), group

        cloth.grid(12, 2, edging, s < 0)
        for row in (0.948, 0.969):

            def seam(u, t, row=row, collar=collar):
                p, _, group = collar(u, row + t * 0.008)
                p.z += 0.52
                return p, pattern("collar", u, 0.99 - 0.006 * t), group

            cloth.grid(12, 1, seam, s < 0)

    if trucker:
        # The jacket ends above the jersey. Raise the plackets and snaps
        # with it, reweighting to the new waistline before posing.
        for part, start in ((cloth, 0), (gear, first_button)):
            for i in range(start, len(part.verts)):
                p = part.verts[i]
                y = p.z * 1000
                if y >= 1160:
                    continue
                tee_layer = part is cloth and i < first_panel
                lift = 42 if tee_layer else 59
                gather = smooth(y, 1160, 890)
                p.z += gather * (lift + 5 * sin(29 * p.x + 10 * p.y)) * 0.001
                p.x *= 1 - (0.015 if tee_layer else 0.046) * gather
                p.y *= 1 - (0.02 if tee_layer else 0.054) * gather
                part.bones[i] = torso(p.z * 1000)


def arms(trucker=False):
    sleeve_shape = [
        (115, 31),
        (142, 44),
        (165, 52),
        (188, 62),
        (217, 70),
        (240, 76),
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

        # Keep the entire shoulder and sleeve on a single continuous wrap.
        def sleeve(u, t, s=s):
            a = (u - 0.25) * TAU
            x = 115 + 439 * t
            (r,) = section(sleeve_shape, x)
            fold = 1.5 * sin(4 * a + 5 * t) + 2.4 * cos(6 * a + 7 * t)
            for center, bias, size in (
                (0.39, 1, 3),
                (0.54, -1, 5),
                (0.69, 0.7, 6),
                (0.82, -0.4, 4),
            ):
                d = t - center + 0.061 * bias * cos(a) + 0.021 * sin(3 * a + center * 7)
                fold += size * (
                    exp(-((d / 0.052) ** 2)) - 1.34 * exp(-(((d + 0.043) / 0.031) ** 2))
                )
            r += fold * smooth(t, 0.12, 0.32)
            if trucker:
                # Compression folds where the sleeve is pushed up to the elbow.
                crease = 53 * t + 3.7 * cos(a + 4 * t) + sin(3 * a)
                r += (4.6 * sin(crease) - 1.8 * cos(2 * crease)) * smooth(t, 0.36, 0.72)
                r -= 9 * smooth(t, 0.87, 0.94)
            return (
                (s * x, 1428 + r * sin(a), -30 + r * 1.13 * cos(a)),
                pattern("sleeve", u, t),
                arm_weights(x),
            )

        cloth.grid(20, 34, sleeve, s > 0)

        def cuff(u, t, s=s):
            a = TAU * (u - 0.25)
            x = 503 + 55 * t + 3 * sin(2 * a)
            r = 65 + 5 * sin(pi * t) + 2 * cos(3 * a + t) - 27 * smooth(t, 0.77, 1)
            return (
                (s * x, 1428 + r * sin(a), -30 + 1.07 * r * cos(a)),
                pattern("cuff", u, t),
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
                pattern("arm", u, t),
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
                    pattern("arm", u, 0.77 + 0.23 * t),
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
                pattern("belt", t, u),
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


def sling(hardware=False):
    # Front belt, shoulder pad, side return and short back strap follow
    # identical weights to the corresponding horizontal coat sections.
    path = [
        (-150, 1087, -142),
        (-163, 1044, -92),
        (-194, 1037, -47),
        (-199, 1040, 0),
        (-189, 1050, 66),
        (-148, 1103, 121),
        (-112, 1156, 132),
        (-76, 1203, 137),
        (-34, 1260, 157),
        (12, 1317, 162),
        (55, 1372, 151),
        (100, 1428, 132),
        (134, 1456, 89),
        (141, 1477, 38),
        (141, 1477, -3),
        (139, 1471, -48),
        (132, 1471, -81),
        (123, 1443, -124),
        (109, 1405, -138),
        (95, 1359, -144),
        (80, 1307, -151),
        (61, 1251, -151),
        (55, 1225, -160),
    ]

    if hardware:
        path[0] = (-144, 1089, -123)
        path[1] = (-158, 1044, -83)
        path[2] = (-184, 1037, -43)
        path[3] = (-195, 1040, 0)
        path[21] = (61, 1251, -136)

    def guide(u, i):
        p = Vector(path[i])
        tangent = (
            Vector(path[min(i + 1, len(path) - 1)]) - Vector(path[max(i - 1, 0)])
        ).normalized()
        n = Vector((p.x * 0.32, max(0, p.y - 1420), p.z)).normalized()
        across = tangent.cross(n).normalized()
        pad = 10 <= i <= 17
        p += across * (u - 0.5) * (51 if pad else 39)
        p += n * (2 * sin(pi * u) + 1)
        if 5 <= i <= 12:
            p.z = (
                surface(p.x, p.y)
                + (17 if i in (5, 6, 7) else 9)
                + 10 * smooth(i, 9, 11)
            )
        if i in (10, 11, 12):
            p.z = max(p.z, 127 - 0.58 * max(0, p.y - 1405) - 0.1 * (p.x - 85))
        if 16 <= i < 21:
            clearance = 18 if i == 16 else 12
            if hardware and i >= 17:
                clearance = 5 if i < 20 else 9
            p.z = -surface(p.x, p.y, True) - clearance
        if 12 <= i <= 16:
            # Match the slope of the yoke across the entire pad.
            crest = (1457, 1468, 1472, 1466, 1452)[i - 12]
            p.y = crest - 0.46 * (p.x - 141) + 2 * sin(pi * u)
        return p

    def belt(u, t):
        # Round the change in direction as the pad passes over the collar.
        f = t * (len(path) - 1)
        i = round(f)
        p = guide(u, i)
        if 0 < i < len(path) - 1:
            a = guide(u, i - 1)
            b = guide(u, i + 1)
            p += (a - p) * (0.5 * (i + 0.5 - f) ** 2) + (b - p) * (
                0.5 * (f - i + 0.5) ** 2
            )
        return p, pattern("belt", u, t), torso(p.y)

    first_strap = gear.grid(8, 2 * (len(path) - 1), belt)
    for edge in [0.07, 0.93]:

        def piping(u, t, edge=edge):
            p, _uv, group = belt(edge + u * 0.03, t)
            n = Vector((p.x * 0.34, max(0, p.y - 1420), p.z)).normalized()
            return p + n * 1.1, pattern("belt", 0.11 + 0.01 * u, t), group

        gear.grid(1, 2 * (len(path) - 1), piping)

    if hardware:
        # Raised brass slider around the back strap, with a leather keeper.
        def slider(u, t):
            a = TAU * u
            dx = (25 - 4 * t) * signed(cos(a), 0.34)
            dy = (13 - 4 * t) * signed(sin(a), 0.34)
            p, _, group = belt(0.5 + dx / 39, (19.5 + dy / 54) / 22)
            p.z -= 3 + 2.6 * sin(pi * t)
            return p, pattern("snap", 0.5 + 0.35 * cos(a), 0.5 + 0.35 * sin(a)), group

        gear.grid(20, 3, slider)

        def keeper(u, t):
            p, _, group = belt(1.12 * u - 0.06, (18.3 + 0.36 * t) / 22)
            p.z -= 3.5 * sin(pi * u) + 1.5 * sin(pi * t)
            return p, pattern("belt", u, 0.76 + 0.09 * t), group

        gear.grid(8, 3, keeper)

    # Leather pouch, inset panel and zipper on the biased lower seam.
    def pouch(u, t):
        a = (u - 0.5) * TAU
        l = signed(sin(a), 0.44) * 142 * sin(pi * t) ** 0.22
        h = 158 * (t - 0.5)
        x = 41 + 0.842 * l - 0.54 * h
        y = 1161 - 0.54 * l - 0.842 * h
        z = -139 - 51 * signed(cos(a), 0.61) * sin(pi * t) ** 0.3 + 46 * (x / 180) ** 2
        if hardware:
            z -= 7 * cos(a) * sin(pi * t) + 3 * sin(5 * a + 4 * t) * sin(pi * t)
        uv = pattern("pouch", 0.5 + l / 300, 0.5 + h / 175)
        return (-x, y, z), uv, torso(y)

    first_bag = gear.grid(32, 16, pouch)
    if not hardware:
        return

    def pull(u, t):
        # A flattened loop hangs from the high end of the zip.
        a = TAU * u
        x = 17 + (7 - 3.5 * t) * signed(cos(a), 0.58)
        y = 1208 + (20 - 5 * t) * signed(sin(a), 0.51)
        z = -199 - 2 * sin(pi * t) + 0.37 * (y - 1208)
        return (x, y, z), pattern("snap", 0.5 + 0.34 * cos(a), 0.5 + 0.34 * sin(a)), torso(y)

    gear.grid(16, 3, pull, True)
    # The shoulder pad stays fixed. Ease the last strap sections into
    # the same motion as the pouch, including the zipper hardware.
    sway, bounce = {}, {}
    for i in range(first_strap, len(gear.verts)):
        p = gear.verts[i]
        weight = 1
        if i < first_bag:
            weight = smooth(p.y, 0.06, 0.125) * smooth(p.z, 1.335, 1.245)
        if weight:
            sway[i] = xyz((13, 6 + 42 * p.x, -3)) * weight
            bounce[i] = xyz((2, 17, -10)) * weight
    gear.shapes.update(sway=sway, bounce=bounce)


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

        def jeans(u, t, s=s):
            y = 103 + 863 * t
            a = (u - 0.25) * TAU
            rx, rz = section(leg, y)
            crease = sin(y * 0.146 + sin(a * 3 + 4 * t) * 2) * 4 + 3 * sin(
                5 * a + t * 22
            )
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
            return (s * x, y, z), pattern("leg", u, 1 - t), lower(y)

        denim.grid(22, 49, jeans, s < 0)

        def cargo(u, t, s=s):
            y = 590 + 161 * t + 6 * cos(u * TAU)
            x = 81 + (section(leg, y)[0] + 10 + 5 * smooth(t, 0.73, 0.76)) * (
                1 - 1.48 * (u - 0.5) ** 2
            )
            z = -54 + 114 * u
            return (s * x, y, z), pattern("cargo", u, 1 - t), lower(y)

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
                pattern("boots", u, 1 - y / 181),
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
                (depth,) = section([(72, 136), (83, 109), (99, 83), (122, 63)], y)
                z = depth + 3.6 - 10 * abs(2 * u - 1) ** 2.6
                return (
                    (s * x, y, z),
                    pattern("belt", u, 0.226 + 0.014 * t),
                    weights(side + "Foot", side + "ToeBase", smooth(z, 83, 133)),
                )

            gear.grid(8, 1, lace, s < 0)
