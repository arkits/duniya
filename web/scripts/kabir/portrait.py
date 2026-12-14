"""Surface-rooted facial hair."""

import random
from math import exp

from mathutils import Vector
from model import hair, smooth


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
