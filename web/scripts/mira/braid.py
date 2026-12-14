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
        start += 0.019 * sin(9 * a) + 0.009 * sin(17 * a)
        rear = smooth(t, 0.17, 1)
        angle = start + (pi - start) * t
        h = cos(a) * sin(angle) + 0.097 * sin(pi * t) - 0.56 * rear
        ray = Vector((0.78 * sin(a) * sin(angle), h, cos(angle))).normalized()
        p, _, _, _ = scalp.ray_cast(centre, ray, 175)
        # Bridge over the ear instead of wrapping its outer rim.
        if abs(ray.x) > 0.78 and -0.28 < ray.z < 0.43:
            p = centre + ray * min((p - centre).length, 76 + 8 * abs(ray.z))
        p += ray * (lift + rear * 9)
        p.x -= 7 * sin(pi * t) * max(0, cos(a))
        return p

    def base(u, t):
        a = (u - 0.5) * TAU
        r = -4 + smooth(t, 0, 0.132) * (
            10 + 1.9 * sin(34 * a + 3 * t) + max(0, cos(a)) * 11 * sin(pi * t) ** 0.5
        )
        p = swept(a, t, r)
        strands.normals.append(xyz(p - centre).normalized())
        return p, (943 + 244 * u, 1005 + 243 * t), "Head"

    strands.grid(80, 22, base)
    for i in range(72):
        a = (i / 72 - 0.5) * TAU + rng.uniform(-0.025, 0.025)
        high = max(cos(a), 0)
        lift = rng.uniform(4.2, 8.4) + high * rng.uniform(3, 11)
        start = rng.uniform(-0.007, 0.074)
        arc = rng.uniform(-0.085, 0.085)
        path = []
        for k in range(10):
            t = k / 9
            bulge = sin(pi * t) ** 0.57
            path.append(
                swept(
                    a + arc * sin(TAU * t),
                    start * (1 - t) + t,
                    -6
                    + bulge * lift
                    + 10 * smooth(t, 0, 0.17)
                    + 4 * sin(TAU * t) * high,
                )
            )
        tuft(path, rng.uniform(7.3, 10.7), rng.uniform(2.8, 5.6), 16, 5)
        if i % 3 == 0:
            fly = [p + (p - centre).normalized() * rng.uniform(3.2, 5.2) for p in path]
            tuft(fly, rng.uniform(0.36, 0.85), 0.49, 14, 4)

    for s in (-1, 1):
        for j in range(7):
            x = rng.uniform(-3, 3)
            path = [
                swept(s * (0.79 + j * 0.047), 0.16, 3),
                swept(s * (0.92 + j * 0.06), 0.04, 6),
                Vector((s * (64 + x), 1683, 55 - j * 3)),
                Vector((s * (72 + x), 1640, 40 - j * 4)),
                Vector((s * (65 + x), 1601 + rng.uniform(-18, 26), 45 - j * 5)),
            ]
            tuft(
                path, 2.55 if j in (2, 5) else 0.7, 1.3 if j in (2, 5) else 0.55, 12, 5
            )
    # Short, uneven roots soften the transition from skin to the swept lengths.
    for j in range(40):
        a = -1.32 + 2.64 * (j + rng.random()) / 40
        start = rng.uniform(0.001, 0.029)
        path = [
            swept(a + 0.045 * sin(t * pi), start + 0.204 * t, h)
            for t, h in [(0, -2), (0.19, 0.9), (0.4, 4), (0.7, 11), (1, 14)]
        ]
        tuft(path, rng.uniform(0.3, 0.87), rng.uniform(0.38, 0.75), 7, 4)
    # Asymmetric wisps curl across the temples and tuck behind each ear.
    for side in (-1, 1):
        for j in range(6):
            x = side * (1.22 * j - 2.6)
            # Split a pair of loose lengths from the swept hairline. Let
            # one curl end at the eyebrow and the other fall to the jaw.
            fall = j < (3 if side > 0 else 1)
            spread = 4 * sin(j * 4 + side)
            path = [
                swept(0.54 * side, 0.14, 5),
                swept(0.58 * side, 0.058, 9),
                Vector((side * 45 + x, 1707 + side * 4, 86 + spread)),
                Vector((side * (53 + spread * 0.4) + x, 1686, 83 + spread)),
                Vector((side * (61 + spread * 0.6) + x, 1663, 76 + spread)),
                Vector((side * 68 + x, 1632 if fall else 1640 + j * 4, 74 - j)),
            ]
            if fall:
                path.extend(
                    [
                        Vector((side * (64 + j) + x, 1607, 77 + spread * 0.4)),
                        Vector((side * 69 + x, 1562 + side * 8 + j * 11, 63 - j)),
                    ]
                )
            tuft(path, 0.81 if j in (1, 3) else 0.36, 0.45, 17 if fall else 11, 4)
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
