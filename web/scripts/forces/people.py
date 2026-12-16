"""Build the two uniformed variants directly from the game's bind-space data."""

import json, struct, io, subprocess, tempfile
from pathlib import Path
from math import sin, cos, pi
import numpy as np
from PIL import Image, ImageDraw, ImageFont

public = Path(__file__).resolve().parents[2] / "public"
source = (public / "commuter.glb").read_bytes()
size = struct.unpack_from("<I", source, 12)[0]
src = json.loads(source[20 : 20 + size])


def view(index):
    v = src["bufferViews"][index]
    start = 28 + size + v.get("byteOffset", 0)
    return source[start : start + v["byteLength"]]


def read(index):
    a = src["accessors"][index]
    return (
        np.frombuffer(
            view(a["bufferView"]), {5126: "f", 5123: "H", 5121: "B"}[a["componentType"]]
        )
        .reshape(a["count"], -1)
        .copy()
    )


def original(index):
    p = src["meshes"][index]["primitives"][0]
    return [
        read(p["attributes"][k])
        for k in ["POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0"]
    ] + [read(p["indices"]).reshape(-1, 3)]


bones = [src["nodes"][j]["name"] for j in src["skins"][0]["joints"]]


def texture(army):
    atlas = Image.new("RGB", (2048, 2048))
    for i, x, w in [(3, 0, 1024), (0, 1024, 512)]:
        img = Image.open(io.BytesIO(view(src["images"][i]["bufferView"])))
        atlas.paste(img.resize((w, w)), (x, 0))
    rng = np.random.default_rng(24)
    cloth = np.asarray(
        Image.open(public / "crowd/police-twill.webp")
        .resize((1024, 1024))
        .convert("L"),
        float,
    )
    y, x = np.mgrid[:1024, :1024]
    grain = 1 + rng.normal(0, 0.047, x.shape) + 0.04 * np.sin((x + y) * 1.8)
    folds = np.clip(1 + 2.3 * (cloth / cloth.mean() - 1), 0.44, 1.45) * grain
    if army:
        pattern = sum(
            np.asarray(
                Image.fromarray(rng.normal(size=(s, s)).astype("f")).resize(
                    (160, 160), Image.Resampling.BICUBIC
                )
            )
            * k
            for s, k in [(11, 1), (27, 0.85), (73, 0.61), (160, 0.42)]
        )
        colors = np.array(
            [[50, 49, 35], [98, 78, 54], [94, 99, 64], [133, 122, 86], [68, 78, 52]]
        )
        base = (
            colors[np.digitize(pattern, [-1.65, -0.72, 0.41, 1.16])]
            .repeat(7, 0)
            .repeat(7, 1)[:1024, :1024]
        )
    else:
        base = np.array([43, 46, 50])
    for u, arr in [
        (0, folds[:, :, None] * base),
        (1024, (0.78 * grain + 0.22 * folds)[:, :, None] * [188, 188, 188]),
    ]:
        atlas.paste(Image.fromarray(np.clip(arr, 0, 255).astype("B")), (u, 1024))
    draw = ImageDraw.Draw(atlas)
    # Woven edge binding and two stitched seams on the webbing tile.
    for y in [1047, 2025]:
        draw.line((1024, y, 2047, y), fill="#82817d", width=7)
        for x in range(1025, 2048, 20):
            draw.line((x, y, x + 13, y), fill="#e5e2d8", width=3)
    for i, label in enumerate(["A. RANE", "INDIA"] if army else ["CID", "CID"]):
        x = 1030 + i * 500
        draw.rounded_rectangle(
            (x, 540, x + 480, 755),
            radius=12,
            fill="#484732" if army else "#18191c",
            outline="#767365",
            width=4,
        )
        font = ImageFont.truetype("DejaVuSans-Bold.ttf", 96 if army else 200)
        draw.text(
            (x + 240, 650),
            label,
            fill="#ddd3ad" if army else "#efefeb",
            anchor="mm",
            font=font,
        )
    for i, c in enumerate(["#e78937", "#ece8dc", "#288041"]):
        draw.rectangle((1030, 780 + 72 * i, 1354, 852 + 72 * i), fill=c)
    draw.ellipse((1159, 855, 1225, 921), outline="#14235c", width=4)
    for i in range(24):
        draw.line(
            (1192, 888, 1192 + 32 * sin(i * pi / 12), 888 + 32 * cos(i * pi / 12)),
            fill="#14235c",
            width=2,
        )
    stream = io.BytesIO()
    atlas.save(stream, "JPEG", quality=89, subsampling=0)
    return stream.getvalue()


def write(name, parts, army):
    data = bytearray()
    g = dict(
        asset={"version": "2.0"},
        scene=0,
        scenes=[dict(nodes=[68, 67])],
        nodes=src["nodes"][:67]
        + [dict(name=name, skin=0, mesh=0), dict(name="Armature", children=[66])],
        accessors=[],
        bufferViews=[],
        skins=[dict(src["skins"][0])],
        textures=[dict(source=0)],
        materials=[
            dict(
                name=name + "Cloth",
                pbrMetallicRoughness=dict(
                    baseColorTexture=dict(index=0),
                    roughnessFactor=0.81,
                    metallicFactor=0,
                ),
            )
        ],
    )

    def blob(raw):
        g["bufferViews"].append(
            dict(buffer=0, byteOffset=len(data), byteLength=len(raw))
        )
        data.extend(raw)
        data.extend(bytes(-len(data) % 4))
        return len(g["bufferViews"]) - 1

    def add(a, dtype="f"):
        a = a.astype(dtype)
        v = dict(
            bufferView=blob(a.tobytes()),
            componentType={"H": 5123, "B": 5121, "f": 5126}[dtype],
            count=len(a),
            type={1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4", 16: "MAT4"}[a.shape[1]],
        )
        if a.shape[1] == 3:
            v.update(min=a.min(0).tolist(), max=a.max(0).tolist())

        if a.shape[1] != 16:
            g["bufferViews"][v["bufferView"]]["target"] = (
                34963 if a.shape[1] == 1 else 34962
            )
        g["accessors"].append(v)
        return len(g["accessors"]) - 1

    g["skins"][0]["inverseBindMatrices"] = add(read(6))
    g["images"] = [dict(bufferView=blob(texture(army)), mimeType="image/jpeg")]
    offset = 0
    for p in parts:
        p[-1] = p[-1].astype(int) + offset
        offset += len(p[0])
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "body.npz"
        np.savez(
            path,
            p=np.concatenate([a[0] for a in parts]),
            n=np.concatenate([a[1] for a in parts]),
            f=np.concatenate([a[-1] for a in parts]),
        )
        subprocess.run(
            [
                "blender",
                "-b",
                "-t",
                "2",
                "--factory-startup",
                "--python-exit-code",
                "1",
                "-P",
                str(Path(__file__).with_name("occlusion.py")),
                "--",
                str(path),
            ],
            check=True,
        )
        shade = np.load(str(path) + ".npy")
    attrs = {}
    for key, a, t in zip(
        ["POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0", "COLOR_0"],
        zip(*parts),
        "fffBfB",
    ):
        values = np.concatenate(a)
        if key == "JOINTS_0":
            values[np.concatenate([p[4] for p in parts]) == 0] = 0
        if key == "COLOR_0":
            attrs[key] = add(
                np.column_stack(
                    (
                        np.clip(values * shade[:, None], 1, 255),
                        np.full(len(values), 255),
                    )
                ),
                t,
            )
            g["accessors"][-1]["normalized"] = True
        else:
            attrs[key] = add(values, t)
    faces = np.concatenate([p[-1] for p in parts])
    g["meshes"] = [
        dict(
            name=name,
            primitives=[
                dict(
                    attributes=attrs, indices=add(faces.reshape(-1, 1), "H"), material=0
                )
            ],
        )
    ]
    g["buffers"] = [dict(byteLength=len(data))]
    header = json.dumps(g, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    out = (
        struct.pack(
            "<4sIII4s", b"glTF", 2, 28 + len(header) + len(data), len(header), b"JSON"
        )
        + header
        + struct.pack("<I4s", len(data), b"BIN\0")
        + data
    )
    print(name, len(faces), len(out))
    (
        public / "models" / ("army-soldier.glb" if army else "cid-commando.glb")
    ).write_bytes(out)


def build(army):
    parts = []
    web = (102, 98, 67) if army else (46, 49, 53)
    trim = (72, 70, 49) if army else (30, 32, 36)
    edge = (132, 123, 87) if army else (65, 68, 71)
    black = (26, 27, 29)
    leather = (79, 60, 45) if army else (39, 38, 39)

    def tint(c):
        return np.clip((np.array(c) / 188) ** 2.2 * 255, 1, 255)

    for i in [2, 3, 4, 5, 6, 7, 9]:
        p, n, uv, j, w, f = original(i)
        x, y, z = p.T
        color = np.ones_like(p) * 255
        if i in (2, 3):
            uv = uv * 0.25 + [0.5, 0]
        elif i == 5:
            uv *= 0.5
            color[:] = [142, 94, 69]
            # Temple fade, beard shadow and upper lip.
            jaw = (
                (y < 1.642 + np.clip(abs(x) - 0.027, 0, 0.04) * 0.96)
                & (y > 1.595)
                & (z > 0.035)
            )
            color[jaw] *= 0.57
            color[
                (z > 0.101)
                & (abs(x) < 0.034)
                & (abs(y - 1.664 + abs(x) * 0.29) < 0.006)
            ] *= 0.24
            color[(z < 0.026) & (y > 1.657)] = [7, 6, 5]
            if not army:
                color[(z < 0.061) & (y > 1.59)] = tint(black)
        elif i == 6:
            # Add ease at the thigh and calf, tuck into the boot collar.
            ease = np.interp(
                y,
                [0.08, 0.18, 0.24, 0.27, 0.44, 0.56, 0.73, 0.86, 0.97, 1.1],
                [0.74, 0.74, 0.84, 1.23, 1.26, 1.15, 1.25, 1.18, 1.05, 1],
            )
            x += (ease - 1) * (x - np.sign(x) * (0.158 - 0.062 * y))
            z += (ease - 1) * (z + 0.045 - 0.053 * y)
            x += (
                np.sign(x)
                * np.clip((0.89 - y) * 4, 0, 1)
                * 0.006
                * np.sin(y * 127 + z * 18)
            )
            # Keep texel density on both the sides and fronts of the trousers.
            # The original trousers are already unwrapped at the inseams.
            uv = 0.505 * np.array([0, 1]) + 0.489 * uv
        else:
            uv = 0.503 + 0.49 * uv
            color[:] = tint(black if i == 4 else leather if i == 7 else (178, 168, 154))
            if i == 4:
                f = f[(y[f] > 0.8).all(1)]
            if i == 7:
                color[y < 0.035] = tint(black)
                color *= 1 + 0.5 * np.sin(80 * z[:, None]) ** 12
                y += 0.00083
        ids, mapping = np.unique(f, return_inverse=True)
        parts.append(
            [
                p[ids],
                n[ids],
                uv[ids],
                j[ids],
                w[ids],
                color[ids],
                mapping.reshape(-1, 3),
            ]
        )

        if i == 7:
            footwear = parts[-1]

    # Cross-sections progress up the limb. Duplicate the back seam for the UV wrap.
    def loft(rows, bone, c=None, count=16, power=1, tilt=0):
        verts = []
        uv = []
        faces = []
        weights = []
        joints = []
        colors = []
        for k, (y, x, z, a, b) in enumerate(rows):
            for i in range(count + 1):
                u = i / count
                angle = 2 * pi * (u - 0.5)
                dx, dz = (
                    np.sign([sin(angle), cos(angle)])
                    * np.abs([sin(angle), cos(angle)]) ** power
                )
                verts.append([x + a * dx, y + tilt * a * dx, z + b * dz])
                uv.append(
                    [
                        (0.005 if c is None else 0.505) + 0.49 * u,
                        0.991 - 0.482 * k / (len(rows) - 1),
                    ]
                )
                colors.append(
                    (np.ones(3) * 255 if c is None else tint(c))
                    * (0.73 if k in (0, len(rows) - 1) else 1)
                )
                joint = bone(y) if callable(bone) else {bone: 1}
                joints.append([bones.index(s) for s in joint] + [0] * (4 - len(joint)))
                weights.append(list(joint.values()) + [0] * (4 - len(joint)))
                if k and i:
                    d = len(verts) - 1
                    faces.extend(
                        [[d - count - 2, d - count - 1, d], [d - count - 2, d, d - 1]]
                    )
        v = np.array(verts)
        f = np.array(faces)
        n = np.zeros_like(v)
        normals = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        for col in f.T:
            np.add.at(n, col, normals)
        n[:: count + 1] += n[count :: count + 1]
        n[count :: count + 1] = n[:: count + 1]
        n /= np.maximum(1e-10, np.linalg.norm(n, axis=1)[:, None])
        parts.append(
            [
                v,
                n,
                np.array(uv),
                np.array(joints),
                np.array(weights),
                np.array(colors),
                f,
            ]
        )

    def block(bone, c, x, y, z, w, h, d, bevel=0.004):
        r = min(bevel, w * 0.23, h * 0.23, d * 0.23)
        loft(
            [
                (y + dy, x, z, w / 2 - q, d / 2 - q)
                for dy, q in [(-h / 2, r), (-h / 2 + r, 0), (h / 2 - r, 0), (h / 2, r)]
            ],
            bone,
            c,
            8,
            0.19,
        )
        # Close both ends with flat shaded panels.
        patch(bone, x, y - h / 2, z, w - 2 * r, d - 2 * r, None, c, axis=-2)
        patch(bone, x, y + h / 2, z, w - 2 * r, d - 2 * r, None, c, axis=2)

    def patch(bone, x, y, z, w, h, rect, c=None, axis=3):
        a = np.eye(3)[abs(axis) - 1] * np.sign(axis)
        b = np.eye(3)[1 if abs(axis) != 2 else 2]
        corners = np.array([[-1, -1], [1, -1], [1, 1], [-1, 1]])
        p = [x, y, z] + corners @ np.array([np.cross(b, a) * w / 2, b * h / 2])
        u, v, s, t = rect or (1200, 1200, 120, 120)
        uv = ([u, v] + (corners * [1, -1] + 1) * [s / 2, t / 2]) / 2048
        weights = bone(y) if callable(bone) else {bone: 1}
        joints = [bones.index(k) for k in weights] + [0] * (4 - len(weights))
        parts.append(
            [
                p,
                np.tile(a, (4, 1)),
                uv,
                np.tile(joints, (4, 1)),
                np.tile(list(weights.values()) + [0] * (4 - len(weights)), (4, 1)),
                np.tile(tint(c) if c else [255] * 3, (4, 1)),
                np.array([[0, 1, 2], [0, 2, 3]]),
            ]
        )

    def blend(y, stops):
        for (a, s), (b, t) in zip(stops, stops[1:]):
            if y <= b:
                if s == t:
                    return {s: 1}
                k = max(0, (y - a) / (b - a))
                return {s: 1 - k, t: k}
        return {stops[-1][1]: 1}

    chest = "Spine2"

    def spine(y):
        return blend(
            y, [(1.03, "Hips"), (1.15, "Spine"), (1.27, "Spine1"), (1.39, chest)]
        )

    loft(
        [
            (y, 0, z, a, b)
            for y, z, a, b in [
                (1.015, 0.01, 0.17, 0.137),
                (1.09, 0.01, 0.175, 0.14),
                (1.15, 0, 0.174, 0.13),
                (1.3, -0.01, 0.18, 0.135),
                (1.45, -0.02, 0.207, 0.14),
                (1.515, -0.028, 0.22, 0.117),
                (1.56, -0.03, 0.166, 0.092),
                (1.59, -0.021, 0.068, 0.072),
            ]
        ],
        spine,
    )
    for s, side in [(1, "Left"), (-1, "Right")]:
        arm = side + "Arm"
        fore = side + "ForeArm"
        leg = side + "Leg"
        foot = side + "Foot"

        def sleeve(y):
            return blend(
                y,
                [
                    (1.021, side + "Hand"),
                    (1.073, fore),
                    (1.20, fore),
                    (1.32, arm),
                    (1.49, arm),
                    (1.6, side + "Shoulder"),
                ],
            )

        rows = []
        for y, r in [
            (1.042, 0.039),
            (1.075, 0.048),
            (1.09, 0.049),
            (1.10, 0.061),
            (1.12, 0.058),
            (1.16, 0.068),
            (1.19, 0.064),
            (1.22, 0.074),
            (1.237, 0.068),
            (1.26, 0.073),
            (1.28, 0.066),
            (1.31, 0.078),
            (1.37, 0.082),
            (1.45, 0.086),
            (1.51, 0.09),
            (1.55, 0.072),
            (1.578, 0.046),
            (1.59, 0.005),
        ]:
            x = np.interp(y, [1.04, 1.26, 1.51, 1.59], [0.465, 0.31, 0.171, 0.147])
            z = np.interp(y, [1.04, 1.26, 1.51], [0.046, -0.06, -0.038])
            rows.append((y, s * x, z, r * 1.17, r))
        # Turn the seam in at the wrist and shoulder to close the sleeve in IK.
        loft(
            [
                (1.036, 0.466 * s, 0.048, 0.012, 0.013),
                *rows,
                (1.591, 0.147 * s, -0.038, 0.001, 0.001),
            ],
            sleeve,
            tilt=0.42 * s,
        )
        loft(
            [(y, x, z, a + 0.004, b + 0.004) for y, x, z, a, b in rows[:3]],
            sleeve,
            trim,
            16,
            tilt=0.42 * s,
        )
        block(arm, web, 0.323 * s, 1.399, -0.05, 0.052, 0.126, 0.124)
        # Orient the upper-arm pocket with the sleeve rather than the world axes.
        start = len(parts) - 3
        if army:
            patch(
                arm, 0.351 * s, 1.415, -0.05, 0.09, 0.058, (1030, 780, 324, 216), axis=s
            )
        for piece in parts[start:]:
            v = piece[0]
            v[:, 0] -= s * 0.52 * (v[:, 1] - 1.399)

        def knee(a):
            k = np.interp(
                a,
                [0.46, 0.5, 0.54, 0.56, 0.58, 0.60, 0.65],
                [0.006, 0.055, 0.22, 0.34, 0.64, 0.75, 0.96],
            )
            return {leg: 1 - k, side + "UpLeg": k}

        for y in [0.489, 0.642]:
            loft(
                [(a, 0.125 * s, -0.014, 0.079, 0.1) for a in [y - 0.019, y, y + 0.019]],
                knee,
                trim,
                16,
            )
        loft(
            [
                (y, 0.125 * s, z, w, d)
                for y, z, w, d in [
                    (0.456, 0.051, 0.04, 0.023),
                    (0.485, 0.06, 0.067, 0.035),
                    (0.557, 0.069, 0.075, 0.048),
                    (0.609, 0.056, 0.07, 0.041),
                    (0.647, 0.047, 0.046, 0.027),
                ]
            ],
            knee,
            trim,
            16,
            0.62,
        )
        block(knee, web, 0.125 * s, 0.555, 0.111, 0.095, 0.084, 0.023, 0.01)
        for y in [0.53, 0.55, 0.57]:
            block(knee, edge, 0.125 * s, y, 0.124, 0.071, 0.005, 0.004)
        block(side + "UpLeg", web, 0.188 * s, 0.802, 0.004, 0.078, 0.153, 0.143, 0.014)
        block(side + "UpLeg", trim, 0.227 * s, 0.849, 0.004, 0.017, 0.041, 0.151)
        loft(
            [
                (y, s * 0.15, z, a, b)
                for y, z, a, b in [
                    (0.065, -0.024, 0.063, 0.103),
                    (0.13, -0.037, 0.072, 0.09),
                    (0.165, -0.044, 0.074, 0.089),
                    (0.215, -0.044, 0.075, 0.091),
                    (0.227, -0.044, 0.08, 0.094),
                    (0.244, -0.044, 0.079, 0.095),
                    (0.25, -0.044, 0.059, 0.075),
                ]
            ],
            foot,
            leather,
            16,
            0.82,
        )
        for k in range(6):
            for sign in [-1, 1]:
                block(
                    foot,
                    black,
                    0.15 * s,
                    0.114 + 0.019 * k,
                    0.055 - 0.001 * k,
                    0.083,
                    0.005,
                    0.01,
                )
                for piece in parts[-3:]:
                    piece[0][:, 1] += sign * 0.25 * (piece[0][:, 0] - 0.15 * s)
        # Transfer the closest sole weights, including toe roll, to each lug.
        sole = footwear
        vertices = sole[0]
        for k in range(9):
            z = -0.087 + 0.033 * k
            block(
                foot,
                black,
                (0.153 + 0.011 * min(1, k / 5)) * s,
                0.009 + 0.003 * (k == 8),
                z,
                0.081 if k in [0, 8] else 0.095,
                0.018,
                0.02,
            )
            for piece in parts[-3:]:
                idx = np.linalg.norm(
                    vertices[None, :, :] - piece[0][:, None, :], axis=2
                ).argmin(1)
                piece[3] = sole[3][idx]
                piece[4] = sole[4][idx]
        loft(
            [
                (a, 0.15 * s, -0.044, w, d)
                for a, w, d in [
                    (0.226, 0.08, 0.098),
                    (0.246, 0.082, 0.097),
                    (0.252, 0.077, 0.094),
                    (0.253, 0.053, 0.063),
                    (0.228, 0.047, 0.052),
                ]
            ],
            foot,
            trim,
            20,
        )
        block("Hips", web, 0.169 * s, 1.055, 0.089, 0.069, 0.101, 0.081, 0.008)
        block("Hips", trim, 0.169 * s, 1.084, 0.13, 0.071, 0.041, 0.012)
        block("Hips", edge, 0.169 * s, 1.067, 0.139, 0.027, 0.035, 0.009)
        for z in [-0.081, 0.004]:
            block("Hips", web, 0.19 * s, 1.056, z, 0.053, 0.116, 0.069, 0.009)
            block("Hips", trim, 0.218 * s, 1.078, z, 0.014, 0.043, 0.071)
        block(side + "UpLeg", trim, 0.23 * s, 0.799, 0.004, 0.014, 0.075, 0.025)
        block(side + "UpLeg", edge, 0.238 * s, 0.782, 0.004, 0.009, 0.019, 0.033)
    loft(
        [(y, 0, 0.01, 0.183, 0.15) for y in [1.032, 1.046, 1.09, 1.104]],
        "Hips",
        trim,
        24,
        0.8,
    )
    block("Hips", edge, 0, 1.068, 0.164, 0.086, 0.052, 0.022)
    block("Hips", black, 0, 1.068, 0.175, 0.047, 0.033, 0.01)
    loft(
        [
            (y, 0, -0.009, a, b)
            for y, a, b in [
                (1.119, 0.166, 0.137),
                (1.136, 0.19, 0.159),
                (1.28, 0.196, 0.166),
                (1.44, 0.198, 0.165),
                (1.495, 0.147, 0.143),
                (1.515, 0.105, 0.121),
            ]
        ],
        spine,
        web,
        24,
        0.63,
    )
    for s in [-1, 1]:
        loft(
            [
                (y, 0.122 * s, -0.019, w, d)
                for y, w, d in [
                    (1.428, 0.034, 0.148),
                    (1.483, 0.04, 0.151),
                    (1.544, 0.038, 0.119),
                    (1.573, 0.037, 0.086),
                    (1.585, 0.037, 0.051),
                    (1.586, 0.034, 0.002),
                ]
            ],
            chest,
            trim,
            16,
            0.6,
        )
        block(chest, web, 0.122 * s, 1.522, -0.137, 0.071, 0.051, 0.024)
        block(chest, edge, 0.122 * s, 1.532, -0.15, 0.058, 0.009, 0.007)
        block(chest, web, 0.124 * s, 1.506, 0.09, 0.074, 0.086, 0.035)
        block(chest, edge, 0.124 * s, 1.501, 0.112, 0.065, 0.019, 0.012)
        block(chest, trim, 0, 1.361, 0.157 * s - 0.009, 0.302, 0.249, 0.029, 0.012)
        for i in range(6):
            y = 1.255 + i * 0.037
            block(chest, web, 0, y, 0.175 * s - 0.009, 0.285, 0.024, 0.012)
        for t in range(5):
            block(
                chest,
                trim,
                (t - 2) * 0.052,
                1.292,
                s * 0.182 - 0.009,
                0.012,
                0.128,
                0.005,
            )
        for i in ([-1, 0, 1] if s == 1 else []):
            x = i * 0.092
            block(chest, web, x, 1.284, 0.194, 0.086, 0.147, 0.068, 0.011)
            block(chest, edge, x, 1.324, 0.225, 0.089, 0.056, 0.02)
            block(chest, trim, x, 1.301, 0.236, 0.024, 0.083, 0.009)
            block(chest, black, x, 1.274, 0.243, 0.03, 0.027, 0.01)
        if s < 0:
            patch(
                chest,
                0,
                1.403,
                -0.194,
                0.257,
                0.108,
                (1530 if army else 1030, 540, 480, 215),
                axis=-3,
            )
        else:
            patch(
                chest,
                0.052,
                1.415,
                0.176,
                0.148,
                0.058,
                (1530 if not army else 1030, 540, 480, 215),
            )
    block(chest, black, -0.111, 1.395, 0.181, 0.066, 0.134, 0.045)
    block(chest, trim, -0.111, 1.419, 0.205, 0.053, 0.061, 0.009)
    for i in range(5):
        block(chest, black, -0.111, 1.405 + 0.009 * i, 0.211, 0.044, 0.004, 0.005)
    block(chest, black, -0.132, 1.504, 0.172, 0.009, 0.125, 0.009)
    head = "Head"
    loft(
        [
            (y, 0, z, a, b)
            for y, z, a, b in [
                (1.51, -0.016, 0.104, 0.11),
                (1.55, 0, 0.096, 0.109),
                (1.584, 0.004, 0.087, 0.092),
                (1.602, 0.004, 0.078, 0.078),
                (1.604, 0.004, 0.056, 0.06),
            ]
        ],
        chest,
        trim,
    )
    if not army:
        loft(
            [
                (y, 0, z, a, b)
                for y, z, a, b in [
                    (1.54, 0.013, 0.08, 0.096),
                    (1.586, 0.016, 0.085, 0.114),
                    (1.61, 0.027, 0.086, 0.111),
                    (1.636, 0.025, 0.083, 0.12),
                    (1.669, 0.034, 0.081, 0.114),
                    (1.698, 0.035, 0.086, 0.119),
                    (1.705, 0.035, 0.086, 0.114),
                ]
            ],
            head,
            trim,
            24,
        )
    loft(
        [
            (y, 0, 0.023, a, b)
            for y, a, b in [
                (1.749, 0.091, 0.113),
                (1.754, 0.114, 0.142),
                (1.78, 0.111, 0.136),
                (1.822, 0.096, 0.118),
                (1.85, 0.069, 0.084),
                (1.863, 0.035, 0.044),
                (1.867, 0.0001, 0.0001),
            ]
        ],
        head,
        None if army else web,
        32,
    )
    loft([(y, 0, 0.023, 0.116, 0.144) for y in [1.749, 1.755, 1.764]], head, trim, 32)
    for s in [-1, 1]:
        loft(
            [
                (y, 0.091 * s, 0.006, w, d)
                for y, w, d in [
                    (1.662, 0.009, 0.033),
                    (1.68, 0.022, 0.052),
                    (1.737, 0.024, 0.06),
                    (1.768, 0.019, 0.048),
                ]
            ],
            head,
            trim,
            16,
            0.72,
        )
        loft(
            [
                (y, 0.109 * s, 0.004, w, d)
                for y, w, d in [
                    (1.66, 0.006, 0.02),
                    (1.677, 0.016, 0.034),
                    (1.72, 0.018, 0.037),
                    (1.744, 0.008, 0.026),
                ]
            ],
            head,
            web,
            16,
            0.8,
        )
        block(head, edge, s * 0.111, 1.767, 0.018, 0.018, 0.028, 0.119)
        for z in [-0.022, 0.012, 0.05]:
            block(head, black, s * 0.121, 1.768, z, 0.007, 0.012, 0.017)
    for s in [-1, 1]:
        # Rear rim and side straps wrap behind the ears, below the helmet crown.
        loft(
            [
                (y, s * x, z, 0.009, 0.013)
                for y, x, z in [
                    (1.602, 0.044, 0.067),
                    (1.636, 0.061, 0.063),
                    (1.675, 0.076, 0.051),
                    (1.728, 0.084, 0.047),
                ]
            ],
            head,
            trim,
            10,
        )
    loft(
        [
            (1.644, 0, -0.031, 0.069, 0.057),
            (1.69, 0, -0.031, 0.082, 0.074),
            (1.758, 0, -0.031, 0.094, 0.087),
        ],
        head,
        trim,
        24,
    )
    block(head, trim, 0, 1.791, 0.156, 0.067, 0.061, 0.021)
    block(head, black, 0, 1.789, 0.168, 0.044, 0.032, 0.017)
    for s in [-1, 1]:
        for y in (1.77, 1.809):
            block(head, edge, s * 0.024, y, 0.167, 0.007, 0.007, 0.006)
        block(head, trim, 0.106 * s, 1.787, -0.032, 0.022, 0.041, 0.055)
        block(head, edge, 0.118 * s, 1.787, -0.032, 0.005, 0.016, 0.017)
        # Reflective tape tabs at the back of the helmet.
        block(head, web, 0.032 * s, 1.782, -0.106, 0.042, 0.022, 0.015)
    loft(
        [
            (y, 0, 0.023, a, b)
            for y, a, b in [
                (1.783, 0.112, 0.137),
                (1.786, 0.112, 0.138),
                (1.792, 0.111, 0.135),
                (1.794, 0.107, 0.131),
            ]
        ],
        head,
        trim,
        32,
    )
    write("ArmySoldier" if army else "CIDCommando", parts, army)


if __name__ == "__main__":
    build(False)
    build(True)
