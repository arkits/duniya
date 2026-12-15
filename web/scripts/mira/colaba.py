"""Fitted Colaba leather, utility webbing, gloves and cargo trousers."""

from math import sin, cos, pi, exp
import numpy as np
from model import WEB, TAU, cloth, denim, gear, sides, skin, smooth, torso, weights, xyz
from outfit import arms, jacket, legs, section, sling
from textiles import bake_clothes, line, stitch, swatch, PATTERNS, uv
from portrait import paint_face


def fit(p):
    # Apply the same rest-space measurements to the skeleton and clothes.
    x, y, z = p.x * 1000, p.z * 1000, -p.y * 1000
    d = abs(x)
    arm = smooth(d, 155, 245) * smooth(y, 1250, 1370)
    waist = exp(-(((y - 1110) / 128) ** 2))
    shoulder = smooth(y, 1000, 1270)
    sx = 1.026 - 0.168 * shoulder - 0.162 * waist
    sz = 0.963 - 0.124 * shoulder - 0.149 * waist
    # Ease through the front panels, narrowing again under the bust.
    z += 29 * exp(-(((y - 1305) / 89) ** 2)) * smooth(z, 10, 116) * (1 - arm)
    X = x * sx + arm * (x * 0.998 - x * sx - 17 * (1 if x > 0 else -1))
    Z = z * sz + arm * (z * 0.85 - z * sz)
    Y = y - 0.184 * (y - 1428) * arm + 9 * smooth(y, 1120, 1360)
    return xyz((X, Y, Z)) * 0.97


def utility():
    # Waist belt and inset keeper with a brushed brass frame.
    def belt(u, t):
        a = (u - 0.5) * TAU
        return (
            (
                (184 + 3 * sin(t * pi)) * sin(a),
                943 + 53 * t,
                (146 if cos(a) > 0 else 121) * cos(a),
            ),
            uv("belt", t, u),
            torso(943 + 53 * t),
        )

    gear.grid(40, 4, belt)

    def buckle(u, t):
        a = TAU * u
        x = (39 - 8 * t) * np.sign(cos(a)) * abs(cos(a)) ** 0.32
        y = (26 - 7 * t) * np.sign(sin(a)) * abs(sin(a)) ** 0.32
        return (
            (x, 969 + y, 148 + 3 * sin(pi * t)),
            uv("snap", 0.5 + 0.36 * cos(a), 0.5 + 0.36 * sin(a)),
            torso(969 + y),
        )

    gear.grid(24, 3, buckle)

    for s, side in sides:

        def glove(u, t):
            a = TAU * u
            x = 667 + 132 * t
            h, d = section(
                [
                    (667, 34, 41),
                    (684, 35, 41),
                    (713, 28, 33),
                    (745, 28, 47),
                    (774, 23, 50),
                    (790, 21, 48),
                    (799, 16, 41),
                ],
                x,
            )
            return (
                (s * x, 1428 + h * sin(a), -28 + d * cos(a)),
                uv("belt", t, u),
                weights(side + "ForeArm", side + "Hand", smooth(x, 685, 742)),
            )

        gear.grid(18, 12, glove, s > 0)
        for y0 in (165, 217):

            def gaiter(u, t):
                a = (u - 0.5) * TAU
                y = y0 + 61 * t
                r = 63 + 4 * sin(pi * t)
                return (
                    (s * (81 + r * sin(a)), y, -14 + (r + 14) * cos(a)),
                    uv("boots", u, 0.37 - 0.35 * t),
                    side + "Leg",
                )

            gear.grid(20, 5, gaiter, s < 0)
        for j in range(7):

            def lace(u, t):
                x = 81 + 57 * (u - 0.5)
                y = 119 + 18 * j + 5 * t + 9 * (u if j % 2 else 1 - u)
                return (
                    (s * x, y, 66 - 9 * (2 * u - 1) ** 2),
                    uv("belt", u, 0.3 + t * 0.03),
                    side + "Leg",
                )

            gear.grid(6, 1, lace, s < 0)


def outfit():
    first = len(skin.verts)
    jacket()
    # Shorter zip jacket, with room for the belt between the plackets.
    for part in (cloth, gear):
        for i, v in enumerate(part.verts):
            if part is cloth and v.y > 0 and abs(v.x) < 0.145:
                # Pull the jersey in under the back and yoke seams.
                u = part.uv[i][0] * 2048 + 352
                if 1350 <= u <= 1520:
                    v.y -= 0.016 * smooth(v.y, 0.04, 0.102)
            v.z += 0.054 * smooth(v.z, 1.14, 0.89)
            if v.z < 1.14:
                part.bones[i] = torso(v.z * 1000)
    arms()
    legs()
    # Tuck the trouser legs inside the boot shafts.
    for p in denim.verts:
        tuck = 0.18 * smooth(p.z, 0.285, 0.255)
        p.x += (np.sign(p.x) * 0.081 - p.x) * tuck
        p.y += (0.014 - p.y) * tuck
    utility()
    # Sling over Mira's right shoulder.
    start, faces = len(gear.verts), len(gear.faces)
    sling()
    for v in gear.verts[start:]:
        v.x *= -1
    gear.faces[faces:] = [f[::-1] for f in gear.faces[faces:]]
    for part in (skin, cloth, denim, gear):
        begin = first if part is skin else 0
        part.verts[begin:] = [fit(v) for v in part.verts[begin:]]
    cloth.roughness = 0.619


def paint(sheet):
    paint_face(sheet)
    bake_clothes(sheet, WEB / "scripts/source", np.array([0.643, 0.412, 0.316]))
    hide = swatch(WEB / "scripts/source/leather.jpg")
    for piece, (x, y, w, h) in PATTERNS.items():
        if piece in ("arm", "snap"):
            continue
        patch = sheet[y : y + h + 1, x : x + w + 1, :3]
        v, u = np.mgrid[: h + 1, : w + 1]
        if piece in ("leg", "cargo"):
            patch[:] = patch[:, :, 1:2] * [1.02, 1, 0.965]
            if piece == "leg":
                # Articulated knee panel with a double topstitch.
                field = np.ones_like(u, float)
                for row in (0.43, 0.62):
                    stitch(field, v - h * row - 10 * np.cos(TAU * u / w), u, 0.78)
                patch *= field[..., None]
        elif piece == "tee":
            # Faded charcoal rib knit.
            field = (
                0.201 + 0.008 * np.sin(u * 2.36) + 0.015 * np.cos(v * 0.084 + u * 0.013)
            )
            field -= 0.05 * line(u - 85, 4) * (v < 160)
            for row in (69, 118):
                field += 0.19 * line(np.hypot(v - row, u - 85) - 4, 1.5)
            patch[:] = field[..., None] * [1, 0.99, 0.94]
        elif piece in ("belt", "pouch", "boots"):
            patch[:] = (0.018 + patch[:, :, 0:1] * 0.75) * [0.94, 0.9, 0.83]
        else:
            # Independent worn hide grain beneath the cut's seam stitching.
            sample = hide[(v * 1007 / h).astype(int), (u * 1007 / w).astype(int), 0]
            variation = 0.87 + 0.62 * sample
            patch[:] = patch[:, :, 1:2] * variation[..., None] * [0.914, 0.61, 0.532]
        sheet[y - 8 : y + h + 9, x - 8 : x + w + 9, :3] = np.pad(
            patch, ((8, 8), (8, 8), (0, 0)), mode="edge"
        )
