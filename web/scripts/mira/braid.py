"""Swept-back roots, temple wisps and a three-strand plait."""

import random
from math import cos, sin, pi

import numpy as np
from groom import lock_brush
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from model import TAU, skin, smooth, strands, weights, xyz


def hairstyle():
    rng = random.Random(427)
    centre = Vector((0, 1657, 1))
    scalp = BVHTree.FromPolygons(
        [(v.x * 1000, v.z * 1000, -v.y * 1000) for v in skin.verts],
        skin.faces,
        all_triangles=True,
    )
    strands.normals = []
    tuft = lock_brush(centre, rng)

    def swept(a, t, lift):
        # Longitude around the face. Curve each path towards the tie as
        # it rounds the crown, keeping the ears clear of the temple locks.
        start = np.interp(
            abs(a),
            [0, 0.33, 0.65, 0.91, 1.14, 1.38, 1.57, 1.78, 1.96, 2.19, 2.5, pi],
            [0.60, 0.59, 0.65, 0.74, 0.90, 1.02, 1.29, 1.86, 2.07, 2.21, 2.33, 2.47],
        )
        start += 0.015 * sin(9 * a) + 0.012 * sin(17 * a)
        rear = smooth(t, 0.17, 1)
        angle = start + (pi - start) * t
        h = cos(a) * sin(angle) + 0.097 * sin(pi * t) - 0.56 * rear
        ray = Vector((0.78 * sin(a) * sin(angle), h, cos(angle))).normalized()
        p, _, _, _ = scalp.ray_cast(centre, ray, 175)
        # Bridge the ear and graduate into the nape. A hard cut here makes
        # a spike as adjacent samples hit opposite sides of the outer rim.
        side = smooth(abs(ray.x), 0.65, 0.85)
        radius = (p - centre).length
        limit = 74 + 14 * ray.z**2 + 24 * ray.y**2
        p = centre + ray * (radius - max(0, radius - limit) * side)
        lift -= side * (4 + 7 * smooth(ray.y, 0.33, -0.12))
        p += ray * (lift + rear * 9)
        p.x -= 7 * sin(pi * t) * max(0, cos(a))
        return p

    def base(u, t):
        a = (u - 0.5) * TAU
        r = -4 + smooth(t, 0, 0.15) * (
            12 + 0.8 * sin(17 * a + 3 * t) + max(0, cos(a)) * 11 * sin(pi * t) ** 0.5
        )
        p = swept(a, t, r)
        strands.normals.append(xyz(p - centre).normalized())
        return p, (943 + 180 * u, 1005 + 243 * t), "Head"

    strands.grid(64, 18, base)
    for i in range(72):
        a = (i / 72 - 0.5) * TAU + rng.uniform(-0.025, 0.025)
        high = max(cos(a), 0)
        lift = rng.uniform(5.6, 7.8) + high * rng.uniform(6, 8)
        start = rng.uniform(-0.012, 0.045)
        arc = rng.uniform(-0.075, 0.075) + 0.10 * sin(6 * a)
        path = []
        for k in range(10):
            t = k / 9
            bulge = sin(pi * t) ** 0.57
            path.append(
                swept(
                    a + arc * sin(TAU * t) + 0.11 * sin(3 * a) * sin(pi * t),
                    start * (1 - t) + t,
                    -6
                    + bulge * lift
                    + 10 * smooth(t, 0, 0.17)
                    + 6 * sin(TAU * t) * high,
                )
            )
        tuft(path, rng.uniform(7.7, 11.2), rng.uniform(2.2, 3.5), 18, 4, wisps=1)
        if i % 3 == 0:
            fly = [
                p + (p - centre).normalized() * rng.uniform(3.2, 5.2) * sin(pi * k / 9)
                for k, p in enumerate(path)
            ]
            tuft(fly, rng.uniform(0.36, 0.73), 0.42, 12, 3)

    for s in (-1, 1):
        for j in range(7):
            x = rng.uniform(-2, 2)
            path = [
                swept(s * (0.76 + j * 0.047), 0.13, 2),
                swept(s * (0.92 + j * 0.06), 0.055, 4),
                Vector((s * (64 + x), 1683, 55 - j * 3)),
                Vector((s * (73 + x), 1640, 40 - j * 4)),
                Vector((s * (69 + x), 1609 + rng.uniform(-14, 24), 45 - j * 5)),
            ]
            tuft(
                path, 2.55 if j in (2, 5) else 0.7, 1.3 if j in (2, 5) else 0.55, 12, 4
            )
    # Short, uneven roots soften the transition from skin to the swept lengths.
    for j in range(40):
        a = -1.32 + 2.64 * (j + rng.random()) / 40
        start = rng.uniform(0.002, 0.025)
        path = [
            swept(a + 0.045 * sin(t * pi), start + 0.204 * t, h)
            for t, h in [(0, -2), (0.19, 0.9), (0.4, 4), (0.7, 11), (1, 14)]
        ]
        tuft(path, rng.uniform(0.3, 0.87), rng.uniform(0.38, 0.75), 7, 3)
    # Shorter lengths arch away from the part before joining the pulled
    # sections. Their roots and the temple wisps share the same direction.
    for s in (-1, 1):
        for j in range(6):
            a = 0.04 + j * 0.088
            path = [
                swept(
                    s * (a + spread * (0.84 + 0.22 * sin(j * 3 + s))),
                    t + 0.034 + 0.018 * cos(j * 2 + s),
                    h + 2.4 * sin(j * 2 + s) * sin(9 * t),
                )
                for t, spread, h in [
                    (0, 0, -5),
                    (0.036, 0.055, 1),
                    (0.078, 0.19, 9),
                    (0.13, 0.37, 16),
                    (0.20, 0.54, 16),
                    (0.26, 0.66, 13),
                    (0.34, 0.68, 7),
                ]
            ]
            tuft(path, 3.3, 2.0, 10, 4, wisps=1)
    # Asymmetric wisps curl across the temples and tuck behind each ear.
    for side in (-1, 1):
        for j in range(6):
            x = side * (1.29 * j - 2.9)
            # Split a pair of loose lengths from the swept hairline. Let
            # one curl end at the eyebrow and the other fall to the jaw.
            fall = j < (3 if side > 0 else 2)
            spread = 3.6 * sin(j * 4 + side)
            path = [
                swept(0.35 * side, 0.12, 4),
                swept(0.53 * side, 0.048, 5),
                Vector((side * 41 + x, 1705 + side * 5, 84 + spread)),
                Vector((side * (51 + spread * 0.4) + x, 1686, 81 + spread)),
                Vector((side * (60 + spread * 0.6) + x, 1663, 73 + spread)),
                Vector(
                    (
                        side * (70 + spread * 0.6) + x,
                        1632 if fall else 1642 + j * 3,
                        62 - j,
                    )
                ),
            ]
            if fall:
                path.extend(
                    [
                        Vector((side * (65 + j) + x, 1609, 69 + spread * 0.4)),
                        Vector((side * 70 + x, 1586 + side * 4 + j * 5, 63 - 2 * j)),
                        Vector(
                            (
                                side * (65 + spread) + x,
                                1561 + side * 8 + j * 12,
                                58 - 3 * j,
                            )
                        ),
                    ]
                )
            tuft(path, 0.87 if j in (1, 3) else 0.43, 0.49, 23 if fall else 13, 4)
    start = len(strands.verts)
    braid(tuft)
    # Leave the tie planted. Displace all three ropes and their bands
    # together, with most of the swing at the free end.
    sway, bounce = {}, {}
    for i in range(start, len(strands.verts)):
        t = smooth(strands.verts[i].z, 1.566, 1.238)
        if t > 0:
            sway[i] = xyz((59 * t**1.5, 0, 0))
            bounce[i] = xyz((0, 11 * t**2, -39 * t))
    strands.shapes.update(sway=sway, bounce=bounce)


def braid(tuft):
    def bind(p):
        if p.y > 1530:
            return weights("Neck", "Head", smooth(p.y, 1530, 1595))
        return weights("Spine2", "Neck", smooth(p.y, 1460, 1530))

    def axis(t):
        return Vector(
            (
                12 * sin(5 * t) - 34 * t,
                1653 - 371 * t,
                -75 - 80 * smooth(t, 0, 0.58) - 4 * sin(t * 8),
            )
        )

    # Each rope alternates over and under its neighbours at the centre.
    # The figure eight contracts towards the leather tie.
    for k in range(3):

        def plait(u, t):
            a = TAU * 2.68 * t + TAU * k / 3
            size = (1.12 - 0.42 * t - 0.32 * smooth(t, 0.91, 1)) * smooth(t, 0, 0.11)
            p = axis(t) + Vector((19 * sin(a), 0, 9 * sin(2 * a))) * size
            n = Vector((sin(TAU * u), 0, cos(TAU * u)))
            strands.normals.append(xyz(n).normalized())
            p += n * ((14 + 1.4 * cos(3 * TAU * u)) * size)
            return p, (944 + k * 64 + 54 * u, 1004 + 246 * t), bind(p)

        strands.grid(8, 80, plait, True)
    for t0, radius in ((0.121, 23), (0.973, 15)):

        def tie(u, v):
            p = axis(t0 + 0.03 * v)
            n = Vector((sin(TAU * u), 0, cos(TAU * u)))
            p += n * (radius + 1.1 * sin(pi * v))
            strands.normals.append(xyz(n).normalized())
            return p, (948 + 49 * u, 1004 + 11 * v), bind(p)

        strands.grid(18, 6, tie, True)
    for j in range(13):
        a = j / 13 * TAU
        n = Vector((sin(a), 0, cos(a)))
        path = [
            axis(0.96) + n * 6,
            axis(1.02) + n * 9,
            axis(1.074) + n * 14,
            axis(1.09 + 0.045 * cos(7 * a)) + n * 16,
        ]
        tuft(path, 6, 4, 8, 5, bind)
