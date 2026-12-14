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
        if m["name"] in ("Wolf3D_Head", "EyeLeft", "EyeRight"):
            p = m["primitives"][0]
            at = p["attributes"]
            yield (
                m["name"],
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


def sculpt(p, eye=False):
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
    if not eye:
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
    return np.column_stack([X, Y, Z])


def binding(x, y, z):
    # Keep the mandible rigid even on poses that pitch the neck forward.
    if y < 1516:
        return weights("Spine2", "Neck", smooth(y, 1460, 1516))
    return weights("Neck", "Head", smooth(y, 1516, 1581 - 48 * smooth(z, 12, 78)))


def close_lid(x, y, z):
    r = abs(x)
    amount = (
        smooth(r, 13, 19)
        * smooth(r, 48, 44)
        * smooth(abs(y - 1646), 11.9, 6.9)
        * smooth(z, 73, 81)
    )
    crease = 1643.8 + 1.8 * smooth(r, 33, 43)
    travel = (crease - y) * amount
    if r >= 42:
        travel = np.clip(travel, -1.98, 1.98)
    return (0, travel, amount * max(0, 91.7 - 0.026 * (r - 30) ** 2 - z))


def head(shape=sculpt, lid=close_lid, lashes=None):
    for name, p, uv, faces in source():
        start = len(skin.verts)
        if name == "Wolf3D_Head":
            p, uv, faces = refine(p, uv, faces)
            coords = uv * [0.78, 0.67] + [1596, 12]
        else:
            # Planar corneal coordinates, shared between both eyes.
            coords = (p[:, :2] - [np.sign(p[0, 0]) * 31.05, 1724.15]) * [
                3.14,
                -3.14,
            ] + [1756, 830]
        points = shape(p, name != "Wolf3D_Head")
        for (x, y, z), (u, v) in zip(points, coords):
            if name == "Wolf3D_Head" and 1634 < y < 1658 and z > 73:
                skin.blink[len(skin.verts)] = xyz(lid(x, y, z))
            skin.verts.append(xyz((x, y, z)))
            skin.uv.append(((u - 352) / 2048, 1 - v / 1536))
            skin.bones.append(binding(x, y, z))
        skin.faces.extend(map(tuple, faces.astype(int) + start))
        if name == "Wolf3D_Head":
            cheeks = points[faces]
    # Lash ribbons along the upper lid, following the same blink as the skin.
    for s, _ in sides:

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
    return cheeks
