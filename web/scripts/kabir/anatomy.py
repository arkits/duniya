"""Sculpt Kabir over the game's existing Ready Player Me facial edge loops."""

import json
import struct

import numpy as np
from model import WEB, hair, sides, skin, smooth, weights, xyz


def source():
    data = (WEB / "public" / "commuter.glb").read_bytes()
    n = struct.unpack_from("<I", data, 12)[0] + 20
    doc = json.loads(data[20:n])

    def read(i):
        a = doc["accessors"][i]
        view = doc["bufferViews"][a["bufferView"]]
        dtype = {5126: "<f4", 5123: "<u2", 5125: "<u4"}[a["componentType"]]
        return np.frombuffer(
            data,
            dtype=dtype,
            count=a["count"] * {"VEC3": 3, "VEC2": 2, "SCALAR": 1}[a["type"]],
            offset=n + 8 + view.get("byteOffset", 0) + a.get("byteOffset", 0),
        ).reshape(a["count"], -1)

    for m in doc["meshes"]:
        if m["name"] == "Wolf3D_Head":
            p = m["primitives"][0]
            at = p["attributes"]
            return (
                read(at["POSITION"]) * 1000,
                read(at["TEXCOORD_0"]) * 1024,
                read(p["indices"]).reshape(-1, 3),
            )


def refine(p, uv, faces):
    # Loop edge stencil, preserving split UV borders and the throat opening.
    edges = np.vstack([np.roll(faces, i, axis=1) for i in range(3)])
    ends, index, n = np.unique(
        np.sort(edges[:, :2], axis=1), axis=0, return_inverse=True, return_counts=True
    )
    mid = p[ends].mean(axis=1)
    opp = np.zeros_like(mid)
    np.add.at(opp, index, p[edges[:, 2]])
    mid[n == 2] = 0.75 * mid[n == 2] + 0.125 * opp[n == 2]
    average = np.zeros_like(p)
    np.add.at(average, edges[:, 0], p[edges[:, 1]])
    degree = np.bincount(edges[:, 0], minlength=len(p))
    delta = average / np.maximum(1, degree[:, None]) - p
    delta[ends[n != 2]] = 0
    a, b, c = faces.T
    ab, ca, bc = index.reshape(3, -1) + len(p)
    f = np.concatenate(
        [
            np.column_stack(t)
            for t in ((a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca))
        ]
    )
    return np.vstack([p + 0.24 * delta, mid]), np.vstack([uv, uv[ends].mean(axis=1)]), f


def sculpt(p):
    x, y, z = p.T
    d = abs(x)

    def falloff(a, b, w, h):
        return np.exp(-(((d - a) / w) ** 2) - ((y - b) / h) ** 2) * np.clip(
            (z - 46) / 39, 0, 1
        )

    # Slightly wider cheekbones, taper through the hollow to the angle of the jaw.
    jaw = np.exp(-(((y - 1636) / 33) ** 2)) * np.clip((z + 27) / 69, 0, 1)
    cheek = falloff(46, 1702, 24, 18)
    nose = falloff(0, 1694, 17, 16)
    orbit = falloff(31, 1725, 24, 15)
    lip = falloff(0, 1655, 32, 15)
    chin = falloff(0, 1622, 34, 19)
    ear = np.clip((d - 68) / 10, 0, 1) * np.exp(-(((y - 1702) / 38) ** 2))
    X = x * (1 + 0.04 * jaw + 0.045 * cheek - 0.057 * lip + 0.186 * nose - 0.043 * ear)
    X += np.sign(x) * (31 - d) * 0.116 * orbit
    Y = 1646 + 0.98 * (y - 1726)
    Y -= 2.61 * falloff(31, 1731, 15, 7)
    Y -= 0.42 * falloff(32, 1719, 10, 5)
    # Taper the outside canthus into the temple.
    Y -= (y - 1725) * 0.55 * falloff(44, 1725, 6, 7)
    Y -= 2.3 * nose - 0.75 * chin + 2.25 * falloff(29, 1659, 14, 14)
    Z = z - 19 + 2.8 * cheek - 1.8 * falloff(46, 1668, 16, 22)
    Z += (
        2.15 * orbit
        - 3.65 * falloff(16, 1751, 33, 18)
        - 4.6 * nose
        + 3.25 * falloff(15, 1684, 9, 9)
    )
    Z -= 5.8 * lip + 0.3 * chin + 2.8 * falloff(0, 1674, 29, 9)
    Z += 5 * np.clip(-z / 65, 0, 1) + 4 * ear
    # Taper into the neck and seat the base behind the crew neck in every pose.
    throat = np.clip((1607 - y) / 23, 0, 1)
    X *= 1 - throat * 0.215
    Z += throat * (9 - 0.23 * z)
    Y -= np.clip((1582 - y) / 24, 0, 1) * 29
    # Continue the same skin surface over the clavicles under the shirt.
    base = np.clip((1510 - Y) / 57, 0, 1) ** 1.45
    X *= 1 + 0.35 * base
    Z += base * (0.76 * np.maximum(0, Z) + 14)
    # Angular mandible and a broad chin. Take width out of the mouth and
    # bring the corners down into the plane beneath the moustache.
    X *= 1 + 0.081 * chin - 0.10 * lip - 0.035 * jaw
    X += np.sign(x) * 1.65 * falloff(14, 1684, 9, 10)
    Y -= 1.25 * falloff(22, 1655, 13, 12)
    Z += 1.9 * chin - 1.5 * nose - 1.2 * falloff(10, 1680, 6, 4)
    return features(X, Y, Z, False)


def features(x, y, z, mira):
    """Orbital folds, cheek planes and mouth, in unscaled head millimetres."""
    d = abs(x)
    front = np.clip((z - 50) / 32, 0, 1)

    def region(cx, cy, w, h):
        return front * np.exp(-(((d - cx) / w) ** 2) - ((y - cy) / h) ** 2)

    # Lift the outside corner a little, recess the inside corner under
    # the brow. Leave a small asymmetry in the arch and the lip corners.
    brow = region(20, 1660, 18, 10)
    ridge = region(39, 1663, 17, 9)
    X = x + np.sign(x) * (31 - d) * 0.073 * region(31, 1644, 23, 13)
    Y = y - (2.25 if mira else 2.8) * brow + (1.2 + np.sign(x) * 0.65) * ridge
    Y += 0.52 * region(42, 1644, 9, 7)
    Y -= (y - 1645) * 0.41 * region(44, 1645, 6, 6)
    # Upper lid has a recessed crease and a convex roll below. A narrower
    # rim on the lower lid stands out against the tear trough.
    arch = 1652.4 - 0.022 * (d - 32) ** 2 + (0.9 if mira else 0)
    Z = z - 1.85 * region(32, arch, 16, 2.15) + 0.95 * region(32, arch - 3, 15, 2.2)
    Z += (0.72 if mira else 1.65) * brow + 1.2 * ridge
    trough = 1634 + 0.016 * (d - 30) ** 2
    Z += 0.52 * region(31, trough + 3.6, 14, 1.9)
    Z -= (0.48 if mira else 0.8) * region(30, trough, 16, 2.6)
    # Carry the cheekbone into the temple, then taper into the buccal pad.
    # A broad slope avoids a hard shelf at the outside of the eye socket.
    Z += 0.84 * region(43, 1620, 21, 17) - 1.22 * region(48, 1593, 17, 24)
    X -= np.sign(x) * (1.95 if mira else 2.35) * region(57, 1624, 15, 20)
    # Two columns above the lip, a shallow bow and the fold beneath it.
    mouth = 1581 if mira else 1579
    Y += 0.66 * region(6, mouth + 4, 4, 5) - 0.39 * region(0, mouth, 4, 4)
    Y += 0.55 * np.sign(x) * region(24, mouth, 9, 9)
    Z += 0.68 * region(5, mouth + 11, 3, 6) - 0.52 * region(0, mouth + 12, 3, 6)
    Z -= 1.45 * region(24, mouth, 6, 5) + 1.15 * region(0, mouth - 15, 17, 4)
    # Follow the curved fold from the wing of the nose to the mouth corner.
    # Keep the inner lip seam continuous as the outer corners widen.
    fold = 19 + 0.42 * (1600 - y) - 0.005 * (1594 - y) ** 2
    strength = 0.74 if mira else 1.18
    Z += strength * (region(fold + 6, 1594, 7, 14) - region(fold, 1594, 3.7, 14))
    X += np.sign(x) * (0.86 if mira else 1.65) * region(22, mouth, 14, 11)
    return np.column_stack([X, Y, Z])


def smooth_cheeks(points, faces):
    """Relax the sparse lateral cheek rings without pulling on the lids or ears."""
    x, y, z = points.T
    weight = np.exp(-(((abs(x) - 56) / 18) ** 2) - ((y - 1622) / 19) ** 2)
    weight *= np.clip((z - 16) / 24, 0, 1) * np.clip((1638 - y) / 9, 0, 1)
    src = faces.ravel()
    dst = np.roll(faces, -1, axis=1).ravel()
    count = np.bincount(src, minlength=len(points))
    for _ in range(2):
        neighbours = np.zeros_like(points)
        np.add.at(neighbours, src, points[dst])
        neighbours /= np.maximum(count[:, None], 1)
        points += (neighbours - points) * (0.52 * weight[:, None])


def binding(x, y, z):
    # Keep the mandible rigid even on poses that pitch the neck forward.
    if y < 1516:
        return weights("Spine2", "Neck", smooth(y, 1460, 1516))
    return weights("Neck", "Head", smooth(y, 1516, 1581 - 48 * smooth(z, 12, 78)))


def close_lid(x, y, z, mira=False):
    r = abs(x)
    # Roll the upper lid down over the cornea. Keep the edge loops above
    # the margin separated so the lid surface never folds flat on itself.
    crease = 1641.9 + 0.012 * (r - 28) ** 2 + (0.65 if mira else 0)
    top = 1648.5 + (1.2 if mira else 0) - 0.009 * (r - 33) ** 2
    low = 1638.6 + 0.009 * (r - 30) ** 2
    amount = smooth(r, 13, 18) * smooth(r, 49, 45) * smooth(z, 73, 79)
    amount *= smooth(y, 1634, low) * smooth(y, 1658, top)
    travel = (crease - min(top, max(low, y))) * amount
    if not mira and r >= 42:
        travel = np.clip(travel, -1.98, 1.98)
    shell = 91.65 + (0.85 if mira else 0) - 0.029 * (r - 30) ** 2
    return (0, travel, amount * max(0, shell - z))


def cornea(side, mira):
    # Concentric rings concentrate the same triangle budget on the visible
    # cap instead of the rear hemisphere. The surface steepens at the
    # limbus, with a gentler curve on the sclera behind the canthi.
    start = len(skin.verts)
    n = 18
    for row, radius in enumerate([0, 2.2, 4.5, 5.8, 7, 9, 12, 15, 19]):
        for k in range(n if row else 1):
            angle = k * np.pi * 2 / n
            u, v = radius * np.cos(angle), radius * np.sin(angle)
            z = 89.85 + (0.84 if mira else 0) - 0.029 * radius**2
            z -= 0.66 * smooth(radius, 1, 6.4) + side * u * 0.055
            skin.verts.append(xyz((side * 30.7 + u, 1644.55 + v, z)))
            skin.uv.append(((1404 + 3.14 * u) / 2048, 1 - (830 - 3.14 * v) / 1536))
            skin.bones.append({"Head": 1})
            if not row:
                continue
            a = start + 1 + (row - 1) * n
            i, j = a + k, a + (k + 1) % n
            if row == 1:
                skin.faces.append((start, i, j))
            else:
                skin.faces.extend(((i - n, i, j), (i - n, j, j - n)))


def head(shape=sculpt, lashes=None, mira=False):
    start = len(skin.verts)
    p, uv, faces = refine(*source())
    coords = uv * [0.78, 0.67] + [1596, 12]
    points = shape(p)
    smooth_cheeks(points, faces)
    for (x, y, z), (u, v) in zip(points, coords):
        if 1634 < y < 1658 and z > 73 and 12 < abs(x) < 49:
            skin.blink[len(skin.verts)] = xyz(close_lid(x, y, z, mira))
        skin.verts.append(xyz((x, y, z)))
        skin.uv.append(((u - 352) / 2048, 1 - v / 1536))
        skin.bones.append(binding(x, y, z))
    skin.faces.extend(map(tuple, faces.astype(int) + start))
    # Lash ribbons along the upper lid, following the same blink as the skin.
    for s, _ in sides:
        cornea(s, mira)

        def lash(u, t, s=s):
            d = 17 + 28 * u
            y = 1643.1 + 2 * u + 4.62 * np.sin(np.pi * u) ** 0.88
            z = np.interp(d, [17, 22, 28, 34, 40, 45], [88, 90, 91.4, 90.2, 88, 83])
            p = (s * d, y + 0.68 * t * np.sin(np.pi * u), z + 1.25 * t)
            return p, (955, 1275), "Head", close_lid(*p)

        if lashes:
            lashes(s)
        else:
            hair.grid(24, 1, lash)
    return points[faces]
