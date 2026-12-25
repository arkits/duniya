"""Run blender -b -P scripts/local_train.py from web. All dimensions are in game axes."""

import math, struct, json, random
from mathutils import Vector
from math import sin, cos, tau

# Batch directly in glTF coordinates so repeated names in separate coaches survive
# Blender's automatic suffixing. Each face has a flat normal and baked tint.
cream = "e6dfcc"
band = "894c88"
iron = "343638"
steel = "a6afad"
black = "1c2429"
gold = "efb52b"
red = "bf382d"
sides = (-1, 1)


def rgb(c):
    return [((v / 255 + 0.055) / 1.055) ** 2.4 for v in bytes.fromhex(c)]


class Mesh:
    def __init__(self, name, pivot=None, material="Enamel"):
        self.name = name
        self.pivot = pivot
        self.material = material
        self.parts = {}
        self.children = []

    def child(self, name, *args):
        m = Mesh(name, *args)
        self.children.append(m)
        return m

    def face(self, pts, c, mat=None, uv=False):
        pts = list(map(Vector, pts))
        n = (pts[1] - pts[0]).cross(pts[2] - pts[0]).normalized()
        verts, indices = self.parts.setdefault(mat or self.material, ({}, []))
        ids = []
        for i, p in enumerate(pts):
            # A film of dust on the skirt and rain streaks below the gutter.
            tone = 1
            if self.name.startswith(("MotorCoach", "TrailerCoach")) and abs(p.z) > 1.54:
                if p.y < 1.25:
                    tone = 0.68 + 0.32 * max(0, (p.y - 0.8) / 0.45)
                elif p.y > 2.7:
                    tone = 0.93 + 0.055 * sin(3 * p.x + 8 * p.y)
            color = tuple(round(255 * v * tone) for v in rgb(c)) + (255,)
            key = (*p, *n, *color)
            if uv:
                key += ((0, 1), (1, 1), (1, 0), (0, 0))[i]
            ids.append(verts.setdefault(key, len(verts)))
        for i in range(2, len(ids)):
            indices.extend((ids[0], ids[i - 1], ids[i]))

    def prism(self, a, b, profile, c, mat=None):
        # profile is a pair of orthogonal section offsets at each corner
        u, v, points = profile
        rings = [[Vector(o) + u * i + v * j for i, j in points] for o in (a, b)]
        self.face(rings[0][::-1], c, mat)
        self.face(rings[1], c, mat)
        for i in range(len(points)):
            self.face(
                [rings[k][j] for k, j in ((0, i - 1), (0, i), (1, i), (1, i - 1))],
                c,
                mat,
            )

    def box(self, x, y, z, w, h, d, c, r=0, mat=None, axis=2):
        i, j = (axis + 1) % 3, (axis + 2) % 3
        size = [w / 2, h / 2, d / 2]
        u, v, t = [Vector(tuple(int(k == l) for l in range(3))) for k in (i, j, axis)]
        a, b = size[i], size[j]
        points = [(-a, -b), (a, -b), (a, b), (-a, b)]
        if r:
            points = [
                (-a + r, -b),
                (a - r, -b),
                (a, -b + r),
                (a, b - r),
                (a - r, b),
                (-a + r, b),
                (-a, b - r),
                (-a, -b + r),
            ]
        p = Vector((x, y, z))
        self.prism(p - t * size[axis], p + t * size[axis], (u, v, points), c, mat)

    def rod(self, a, b, r, c, n=8):
        t = (Vector(b) - Vector(a)).normalized()
        u = t.orthogonal().normalized()
        self.prism(
            a,
            b,
            (
                u,
                t.cross(u),
                [(r * cos(tau * i / n), r * sin(tau * i / n)) for i in range(n)],
            ),
            c,
        )

    def sign(self, name, x, y, z, w, h, s, front=False):
        p = Vector((x, y, z))
        u = Vector((0, 0, -1) if front else (s, 0, 0)) * w / 2
        v = Vector((0, h / 2, 0))
        surface = "StationDisplay" if name.startswith("SignFace") else "Display"
        self.child(name, None, surface).face(
            [p - u - v, p + u - v, p + u + v, p - u + v], "ffffff", uv=True
        )


def save(name, roots, lights):
    doc = dict(
        asset=dict(version="2.0"),
        scene=0,
        scenes=[dict(nodes=[])],
        nodes=[],
        meshes=[],
        accessors=[],
        bufferViews=[],
        materials=[],
    )
    data = bytearray()
    materials = {}

    def access(rows, fmt, kind, component=5126, position=False):
        while len(data) % 4:
            data.append(0)
        off = len(data)
        pack = struct.Struct("<" + fmt).pack
        for row in rows:
            data.extend(pack(*row))
        acc = dict(
            bufferView=len(doc["bufferViews"]),
            componentType=component,
            count=len(rows),
            type=kind,
        )
        if position:
            acc.update(min=list(map(min, zip(*rows))), max=list(map(max, zip(*rows))))
        if component == 5121:
            acc["normalized"] = True
        doc["bufferViews"].append(
            dict(buffer=0, byteOffset=off, byteLength=len(data) - off)
        )
        doc["accessors"].append(acc)
        return len(doc["accessors"]) - 1

    def emit(m):
        idx = len(doc["nodes"])
        node = dict(name=m.name, mesh=len(doc["meshes"]))
        doc["nodes"].append(node)
        if m.pivot:
            node["translation"] = m.pivot
        parts = []
        doc["meshes"].append(dict(name=m.name, primitives=parts))
        for key, (verts, indices) in m.parts.items():
            if key not in materials:
                materials[key] = len(materials)
                pbr = dict(metallicFactor=0.14, roughnessFactor=0.57)
                material = dict(name=key, pbrMetallicRoughness=pbr)
                if key == "Glass":
                    material.update(alphaMode="BLEND", doubleSided=True)
                    pbr.update(
                        baseColorFactor=[0.4, 0.69, 0.76, 0.14], roughnessFactor=0.18
                    )
                if key.endswith("Display"):
                    # Blank faces until the game replaces these with canvas materials.
                    pbr["baseColorFactor"] = rgb(
                        "ffc522" if key == "StationDisplay" else black
                    ) + [1]
                if key in lights:
                    material["emissiveFactor"] = rgb(lights[key])
                doc["materials"].append(material)
            attrs = dict(
                POSITION=access([v[:3] for v in verts], "3f", "VEC3", position=True),
                NORMAL=access([v[3:6] for v in verts], "3f", "VEC3"),
                COLOR_0=access([v[6:10] for v in verts], "4B", "VEC4", 5121),
            )
            if key.endswith("Display"):
                attrs["TEXCOORD_0"] = access([v[10:] for v in verts], "2f", "VEC2")
            parts.append(
                dict(
                    attributes=attrs,
                    indices=access([(i,) for i in indices], "H", "SCALAR", 5123),
                    material=materials[key],
                )
            )
        if m.children:
            node["children"] = [emit(k) for k in m.children]
        return idx

    doc["scenes"][0]["nodes"] = [emit(m) for m in roots]
    while len(data) % 4:
        data.append(0)
    doc["buffers"] = [dict(byteLength=len(data))]
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open("public/models/" + name + ".glb", "wb") as f:
        f.write(
            struct.pack(
                "<4sIII4s", b"glTF", 2, 28 + len(js) + len(data), len(js), b"JSON"
            )
            + js
            + struct.pack("<I4s", len(data), b"BIN\0")
            + data
        )


def interior(m, bays, motor):
    B, R = m.box, m.rod
    rng = random.Random(456)
    for i in range(190):
        x = rng.uniform(-9, 9)
        z = rng.uniform(-1.46, 1.46)
        m.face(
            [
                (x, 0.95007, z),
                (x + 0.07, 0.95007, z + 0.008),
                (x + rng.uniform(0.1, 0.38), 0.95007, z),
            ],
            rng.choice(["77736b", "575450"]),
        )
    for s in sides:
        # Racks and suspension straps
        end = 6.3 if motor else 9.45
        R((-9.45, 2.856, 0.61 * s), (end, 2.856, 0.61 * s), 0.024, steel)
        for i in range(1, 36):
            x = -9.45 + i * 0.52
            if x > end:
                break
            z = s * 0.61
            if i % 3 == 1:
                R((x, 2.856, z), (x, 3.29, z), 0.017, steel)
            B(x, 2.78, z, 0.034, 0.15, 0.033, "705340")
            for a, b in [
                ((0, 2.72), (-0.1, 2.55)),
                ((0, 2.72), (0.1, 2.55)),
                ((-0.1, 2.55), (0.1, 2.55)),
            ]:
                R((x + a[0], a[1], z), (x + b[0], b[1], z), 0.016, "ebe3c5", 6)
        for x in bays:
            for i in range(5):
                z = s * (1.07 + 0.108 * i)
                B(x, 2.68, z, 1.7, 0.025, 0.023, steel)
            B(x, 2.728, 1.07 * s, 1.7, 0.025, 0.023, steel)
            for t in sides:
                k = x + t * 0.79
                R((k, 2.68, 1.06 * s), (k, 2.989, 1.56 * s), 0.019, steel)
                B(k, 2.68, 1.3 * s, 0.028, 0.04, 0.5, steel)
                B(k, 1.64, 0.512 * s, 0.104, 0.8, 0.035, steel, 0.017)
                B(k, 2.043, 1.01 * s, 0.105, 0.036, 0.99, steel)
                B(x + t * 0.6, 1.3765, 1.01 * s, 0.44, 0.0071, 0.01, "313953")
                B(k - t * 0.06, 1.71, 1.01 * s, 0.015, 0.57, 0.014, "393954")
            # blinds stacked over each window
            for i in range(4):
                B(x, 2.79 + i * 0.035, 1.543 * s, 1.27, 0.019, 0.034, steel)
        for x in (-4.6, 4.6):
            for t in sides:
                k = x + t * 1.12
                B(k, 1.41, 1.075 * s, 0.055, 0.92, 0.93, steel, 0.045, axis=0)
                B(k, 2.23, 1.075 * s, 0.018, 0.72, 0.91, "ffffff", mat="Glass")
                for z in (0.61, 1.53):
                    R((k, 0.95, z * s), (k, 2.63, z * s), 0.022, iron)
                B(k, 2.61, 1.07 * s, 0.046, 0.045, 0.94, steel)
                # Recessed sliding leaf edges and lower runners
                B(x + 0.92 * t, 1.95, 1.6 * s, 0.138, 2, 0.124, steel)
                B(x + 0.87 * t, 1.95, 1.6 * s, 0.034, 2, 0.13, black)
                B(x + 0.98 * t, 1.95, 1.6 * s, 0.023, 2, 0.133, iron)
            for i in range(15):
                B(x - 0.77 + i * 0.11, 0.9495, 1.63 * s, 0.057, 0.0011, 0.13, "a17c2f")
            B(x, 3.086, 1.54 * s, 0.4, 0.09, 0.03, red)
            for i in range(12):
                B(
                    x - 0.15 + i * 0.027,
                    3.05 - 0.068 * sin(i * math.pi / 11),
                    1.515 * s,
                    0.03,
                    0.019,
                    0.012,
                    iron,
                )
            B(x, 2.976, 1.51 * s, 0.1, 0.02, 0.022, red)
        for x in [-6.65, 0, 5.98]:
            B(x, 2.932, 1.524 * s, 0.58, 0.204, 0.03, iron)
            B(x, 2.932, 1.505 * s, 0.55, 0.18, 0.01, cream)
            B(x, 2.935, 1.495 * s, 0.49, 0.016, 0.01, red)
            for i in range(7):
                B(x - 0.21 + i * 0.07, 2.935, 1.487 * s, 0.021, 0.028, 0.01, black)
                B(x - 0.21 + i * 0.07, 2.894, 1.487 * s, 0.047, 0.012, 0.01, iron)
    for x in [-8, -5.4, -2.6, 0, 2.6, 5.4] + ([] if motor else [8]):
        R((x, 3.3, 0), (x, 3.03, 0), 0.067, iron, 12)
        for j in range(3):
            a = tau * j / 3
            R((x, 3.08, 0), (x + 0.21 * cos(a), 3.08, 0.21 * sin(a)), 0.047, steel, 5)
        for j in range(16):
            a = tau * j / 16

            def rim(a, r=0.25, y=3.065):
                return (x + r * cos(a), y, r * sin(a))

            R(rim(a), rim(a + tau / 16), 0.01, iron, 5)
            R(rim(a), rim(a, 0.044, 2.993), 0.005, iron, 5)
            R(rim(a, 0.15, 3.03), rim(a + tau / 16, 0.15, 3.03), 0.006, iron, 5)


def exterior(m, motor):
    B, R = m.box, m.rod
    for s in sides:
        B(0, 3.34, 1.65 * s, 19.1, 0.052, 0.046, "726d66")
        B(0, 3.245, 1.652 * s, 19.1, 0.052, 0.014, band)
        for x, w in [(-7.5, 4.1), (0, 7.5), (7.5, 4.1)]:
            B(x, 0.855, 1.653 * s, w, 0.075, 0.014, "5b385b")
            B(x, 1.704, 1.653 * s, w, 0.031, 0.014, band)
            for j in range(3):
                B(x, 1.02 + 0.065 * j, 1.652 * s, w, 0.018, 0.014, "995e94")
            B(x, 1.55, 1.548 * s, w, 0.049, 0.022, steel)
        for x in (-4.6, 4.6):
            B(x, 0.726, s * 1.51, 1.76, 0.075, 0.32, iron)
            B(x, 0.61, s * 1.52, 1.76, 0.043, 0.36, steel)
            for t in sides:
                B(x + 0.74 * t, 0.685, 1.5 * s, 0.067, 0.16, 0.16, iron)
        for x in [-6.65, 6.65]:
            z = s * 1.31
            B(x, 0.473, z, 2.84, 0.21, 0.145, "504b45", 0.078)
            for t in sides:
                k = x + t * 0.92
                R((k, 0.43, z), (k, 0.43, z + 0.15 * s), 0.165, iron, 12)
                R((k, 0.43, z + 0.14 * s), (k, 0.43, z + 0.17 * s), 0.092, "76695a", 10)
                for i in range(5):
                    R(
                        (x + t * 0.48, 0.365 + 0.065 * i, z),
                        (x + t * 0.48, 0.402 + 0.065 * i, z),
                        0.139,
                        "746a5e",
                        10,
                    )
        for x in (-2.7, -0.85, 1.25, 3):
            B(x, 0.457, 0.93 * s, 1.52, 0.46, 0.77, "554f49", 0.044)
            for i in range(8):
                B(x - 0.55 + i * 0.155, 0.452, 1.325 * s, 0.047, 0.32, 0.024, iron)
        for i in range(5):
            B(
                0,
                3.95 - 0.63 * (1 - cos(0.18 + i * 0.171)),
                1.65 * sin(0.18 + i * 0.171) * s,
                19,
                0.035,
                0.04,
                "8e8c81",
            )
        for x in (2.3, 4.6, 7.55):
            B(x * s, 4, 0, 1.23, 0.21, 0.98, "aaa598", 0.11, axis=1)
            for j in range(10):
                B(x * s - 0.448 + 0.1 * j, 4.103, 0, 0.06, 0.025, 0.75, "686962")
        if s < 0 or not motor:
            for t in sides:
                for i in range(4):
                    B(
                        (9.569 + i * 0.044) * s,
                        1.98,
                        t * 0.649,
                        0.02,
                        2.06,
                        0.082,
                        "50504b",
                    )
                B(9.56 * s, 1.32, 1.13 * t, 0.03, 0.69, 0.94, band)


def controls(m):
    B, R = m.box, m.rod
    for s in sides:
        for x in (6.56, 7.44):
            B(x, 1.956, s * 1.6, 0.022, 2.03, 0.121, iron)
        B(7, 2.97, 1.6 * s, 0.91, 0.026, 0.118, iron)
        B(7.34, 1.62, 1.6 * s, 0.043, 0.26, 0.175, steel)
        B(9.57, 1.04, 1.63 * s, 0.25, 0.39, 0.046, band)
        R((9.62, 1.84, 0.51 * s), (9.63, 2.29, 1.17 * s), 0.016, iron)
        R((9.63, 2.29, 0.69 * s), (9.63, 2.29, 1.44 * s), 0.017, black)
        B(9.6, 0.73, 1.16 * s, 0.32, 0.18, 0.68, iron, 0.058, axis=0)
        for i in range(7):
            z = s * (0.175 + 0.185 * i)
            R((9.58, 0.79, z), (9.84, 0.19, z), 0.031, iron)
        B(9.84, 0.19, 0.73 * s, 0.084, 0.08, 1.25, iron)
    for i in range(5):
        B(9.697, 1.21 + i * 0.061, 0, 0.02, 0.03, 1.18, iron)
    B(9.72, 0.72, 0, 0.71, 0.22, 0.23, iron)
    B(10.01, 0.72, 0, 0.17, 0.32, 0.41, "675244", 0.06, axis=0)
    B(9.202, 1.72, -0.7, 0.24, 0.29, 0.83, black, 0.05, axis=0)
    for z in [-0.95, -0.7, -0.45]:
        R((9.09, 1.746, z), (9.05, 1.746, z), 0.106, steel, 20)
        R((9.05, 1.746, z), (9.045, 1.746, z), 0.093, cream, 20)
        for i in range(11):
            a = i * 0.45 - 0.68
            B(
                9.04,
                1.746 + 0.075 * sin(a),
                z + 0.075 * cos(a),
                0.014,
                0.011,
                0.009,
                iron,
            )
        R((9.03, 1.746, z), (9.03, 1.807, z + 0.036), 0.005, red)
    for z in [-0.27, -1.08]:
        B(8.816, 1.755, z, 0.14, 0.05, 0.17, black, 0.018, axis=1)
    for i in range(8):
        z = 0.09 + i * 0.093
        R((8.89, 1.75, z), (8.89, 1.79, z), 0.028, [gold, red, steel, "5bbd8d"][i % 4])
    B(8.99, 1.778, 1.08, 0.27, 0.056, 0.45, "585e5b", 0.038, axis=1)
    B(8.94, 1.86, 1.08, 0.064, 0.06, 0.38, black, 0.024, axis=1)
    for z in (0.94, 1.22):
        B(8.94, 1.821, z, 0.107, 0.078, 0.098, black, 0.02)
    B(6.308, 2.36, 0, 0.01, 0.56, 0.61, black, 0.06, axis=0)
    B(6.302, 2.36, 0, 0.004, 0.49, 0.54, "46616a", 0.045, axis=0)
    B(6.306, 1.86, 0.31, 0.012, 0.033, 0.19, iron)


def finish(m, motor):
    B, R = m.box, m.rod
    for s in sides:
        # Spaced side frames leave room for the moving wheelsets.
        for k in (-6.65, 6.65):
            B(k, 0.488, s * 1.13, 2.75, 0.22, 0.24, iron, 0.053)
            B(k, 0.61, s * 0.5, 2.88, 0.26, 0.26, iron, 0.05)
            for t in sides:
                B(k + t * 0.53, 0.52, 1.24 * s, 0.38, 0.36, 0.11, iron, 0.04)
                for j in range(3):
                    R(
                        (
                            k + t * 0.92 + 0.115 * cos(j * tau / 3),
                            0.43 + 0.115 * sin(j * tau / 3),
                            s * 1.46,
                        ),
                        (
                            k + t * 0.92 + 0.115 * cos(j * tau / 3),
                            0.43 + 0.115 * sin(j * tau / 3),
                            s * 1.48,
                        ),
                        0.022,
                        steel,
                        6,
                    )
        for k in (-4.6, 4.6):
            B(k, 2.994, 1.659 * s, 1.82, 0.065, 0.036, "72695e")
            for t in sides:
                B(k + t * 0.951, 1.092, 1.673 * s, 0.037, 0.175, 0.01, "746b60")
                for y in (1.04, 1.75, 2.8):
                    B(k + t * 0.89, y, s * 1.517, 0.056, 0.049, 0.084, "a78643")
        # Switch cabinets, route plates and colour bands
        for k in (-2.55, 2.55):
            B(k, 1.431, 1.656 * s, 0.494, 0.17, 0.017, "66345e", 0.015)
            for j in range(5):
                B(k - 0.155 + j * 0.078, 1.43, 1.67 * s, 0.042, 0.087, 0.015, "d5c3a7")
        for k in (-8.97, 8.97):
            B(k, 3.046, 1.655 * s, 0.47, 0.158, 0.02, band)
            for j in range(2):
                B(k - 0.04 + j * 0.08, 3.046, 1.67 * s, 0.033, 0.12, 0.014, cream)
        if motor:
            # Radial lamp trims, wiper pivots and a brow over the cab glass.
            for z in (0.97, 1.29):
                R((9.714, 1.36, z * s), (9.727, 1.36, z * s), 0.135, steel, 20)
            R((9.585, 1.844, 0.51 * s), (9.66, 1.844, 0.51 * s), 0.042, iron)
            B(9.658, 1.846, 1.539 * s, 0.058, 0.077, 0.166, iron)
            B(9.677, 3.17, 1.252 * s, 0.02, 0.22, 0.424, "394046", 0.049, axis=0)
            for j in range(4):
                B(9.697, 3.097 + j * 0.045, 1.252 * s, 0.032, 0.017, 0.348, black)
            B(9.707, 0.964, 1.18 * s, 0.062, 0.118, 0.699, band, 0.054, axis=0)
            B(9.702, 1.718, 1.18 * s, 0.033, 0.044, 0.662, cream)
            R((9.05, 3.68, 0.72 * s), (9.48, 3.68, 0.72 * s), 0.078, iron, 12)
            R((9.47, 3.68, 0.72 * s), (9.57, 3.68, 0.72 * s), 0.105, "686357", 12)
            R((9.57, 3.68, 0.72 * s), (9.575, 3.68, 0.72 * s), 0.084, black, 12)
    if motor:
        B(9.65, 2.96, 0, 0.17, 0.068, 3.12, iron, 0.025, axis=0)
        B(9.579, 3.416, 0, 0.08, 0.045, 2.97, "78766e")
        B(9.69, 0.893, 0, 0.113, 0.115, 1.55, band, 0.052, axis=0)
        B(9.705, 1.555, 0, 0.038, 0.097, 0.534, iron, 0.025, axis=0)
        for j in range(5):
            B(9.73, 1.555, -0.16 + j * 0.08, 0.017, 0.052, 0.039, cream)


def coach(motor, far):
    m = Mesh(("MotorCoach" if motor else "TrailerCoach") + ("_far" if far else ""))
    B, R = m.box, m.rod
    B(0, 0.865, 0, 19.1, 0.17, 3.1, "696562")
    B(0, 0.685, 0, 18.9, 0.19, 2.6, iron)

    # Barrel roof with a shallow vaulted lining.
    def section(a):
        return (1.648 * cos(a), 3.32 + 0.63 * sin(a))

    for i in range(12):
        a, b = i * tau / 24, (i + 1) * tau / 24

        def inner(a):
            return (1.52 * cos(a), 2.99 + 0.3 * sin(a))

        m.prism(
            (-9.55, 0, 0),
            (9.55, 0, 0),
            (
                Vector((0, 0, 1)),
                Vector((0, 1, 0)),
                [inner(a), inner(b), section(b), section(a)],
            ),
            "aaa79b",
        )
    bays = [-8.35, -6.65, -2.55, -0.85, 0.85, 2.55] + ([] if motor else [6.65, 8.35])
    for s in sides:
        B(6.65 * s, 0.46, 0, 3 if far else 0.78, 0.3, 2.55, iron)
        if not motor or s < 0:
            if far:
                for t in sides:
                    B(9.56 * s, 1.36, 1.13 * t, 0.034, 0.19, 0.38, gold)
            B(9.6375 * s, 0.875, 0, 0.175, 0.15, 1.24, iron)
            B(9.5 * s, 3.12, 0, 0.104, 0.34, 3.1, cream)
            B(9.6375 * s, 3, 0, 0.175, 0.1, 1.32, iron)
            for t in sides:
                B(9.5 * s, 1.95, 1.05 * t, 0.1, 2, 1, cream)
                B(9.6375 * s, 1.95, 0.605 * t, 0.175, 2, 0.11, iron)
        if far and s == 1:
            for k in (-7, -3, 3, 7):
                B(k, 4, 0, 1.23, 0.21, 0.98, "aaa598")
        B(0, 3.136, 1.6 * s, 19.1, 0.372, 0.1, cream)
        for a, b in [(-9.55, -5.45), (-3.75, 3.75), (5.45, 9.55)]:
            x = (a + b) / 2
            B(x, 1.245, 1.6 * s, b - a, 0.85, 0.1, band)
            B(x, 1.745, 1.6 * s, b - a, 0.15, 0.1, cream)
            B(x, 2.86, 1.6 * s, b - a, 0.18, 0.1, cream)
            last = a
            for k in bays + ([7, 8.55] if motor else []):
                if not a < k < b:
                    continue
                w = 0.58 if k == 7 else 1.26
                B(
                    (last + k - w / 2) / 2,
                    2.295,
                    1.6 * s,
                    k - w / 2 - last,
                    0.95,
                    0.1,
                    cream,
                )
                last = k + w / 2
                if far:
                    B(k, 2.295, 1.6 * s, w, 0.95, 0.08, black)
                else:
                    m.face(
                        [
                            (k + i * w / 2, y, 1.6 * s)
                            for i, y in [(-1, 1.82), (1, 1.82), (1, 2.77), (-1, 2.77)]
                        ],
                        "ffffff",
                        "Glass",
                    )
                    for t in sides:
                        B(
                            k + t * (w / 2 - 0.026),
                            2.295,
                            1.6 * s,
                            0.052,
                            0.95,
                            0.11,
                            black,
                        )
                        B(k, 2.295 + t * 0.45, 1.6 * s, w, 0.05, 0.11, black)
                    if k in bays:
                        for j in range(5):
                            B(k, 1.95 + j * 0.135, 1.63 * s, w, 0.016, 0.018, steel)
            B((last + b) / 2, 2.295, 1.6 * s, b - last, 0.95, 0.1, cream)
        for x in [-4.6, 4.6]:
            if far:
                B(x, 1.95, 1.59 * s, 1.7, 2, 0.08, black)
            else:
                B(x, 0.92, 1.63 * s, 1.7, 0.06, 0.16, gold)
                for t in sides:
                    R(
                        (x + t * 0.89, 0.95, s * 1.48),
                        (x + t * 0.89, 2.99, s * 1.48),
                        0.025,
                        gold,
                    )
        if far:
            continue
        m.sign(
            "SideSign_" + ("R" if s > 0 else "L"), 0.85, 3.08, 1.66 * s, 1.35, 0.26, s
        )
        R((4.6 * s, 0.95, 0), (4.6 * s, 3.3, 0), 0.024, steel)
        for x in bays:
            for t in sides:
                k = x + 0.6 * t
                B(k, 1.315, 1.01 * s, 0.45, 0.13, 1.02, "525580", 0.04, axis=0)
                B(
                    k + 0.2 * t,
                    1.71,
                    1.01 * s,
                    0.085,
                    0.68,
                    1.02,
                    "636491",
                    0.05,
                    axis=0,
                )
                B(k, 1.1, 1.12 * s, 0.27, 0.3, 0.65, iron)
    if motor:
        cab(m, far)
    if not far:
        interior(m, bays, motor)
        exterior(m, motor)
        finish(m, motor)
        if motor:
            controls(m)
        tubes = m.child("TubeLights", None, "TubeLights")
        for s in sides:
            for k in bays:
                B(k, 3.236, s * 0.42, 1.31, 0.128, 0.143, steel, 0.035, axis=1)
                tubes.box(k, 3.15, s * 0.42, 1.24, 0.07, 0.095, "fffbe9")
    return m


def cab(m, far):
    B = m.box
    B(9.55, 1.32, 0, 0.28, 1, 3.298, gold, 0.13, axis=1)
    B(9.55, 3.14, 0, 0.24, 0.4, 3.298, black, 0.11, axis=1)
    B(9.55, 2.38, 0, 0.11, 1.12, 0.065, black)
    for s in sides:
        B(9.54, 2.38, 1.564 * s, 0.18, 1.12, 0.17, black)
        B(9.68, 1.36, 1.13 * s, 0.07, 0.34, 0.77, black, 0.1, axis=0)
        for name, z, c in [
            ("Headlights", 0.97, "fff8d8"),
            ("Taillights", 1.29, "e43b34"),
        ]:
            if s == -1 and not far:
                m.child(name, None, name)
            lamp = m if far else next(v for v in m.children if v.name == name)
            lamp.rod(
                (9.71, 1.36, z * s), (9.74, 1.36, z * s), 0.114, c, 8 if far else 20
            )
    if far:
        B(9.72, 0.72, 0, 0.71, 0.22, 0.23, iron)
        B(9.7, 0.46, 0, 0.19, 0.47, 2.68, iron)
        B(9.56, 2.38, 0, 0.05, 1.12, 3, black)
        return
    m.face(
        [
            (9.56, y, z)
            for y, z in [(1.82, 1.5), (1.82, -1.5), (2.94, -1.5), (2.94, 1.5)]
        ],
        "ffffff",
        "Glass",
    )
    m.sign("HeadcodeSign", 9.675, 3.14, 0, 1.82, 0.33, 1, True)
    B(6.37, 2.12, 0, 0.06, 2.34, 3.1, cream)
    B(6.325, 2, 0, 0.03, 2.1, 0.9, steel)
    B(7.95, 1.35, -0.68, 0.52, 0.14, 0.55, iron, 0.06, axis=0)
    B(7.72, 1.74, -0.68, 0.1, 0.72, 0.55, iron, 0.07, axis=0)
    B(7.95, 1.12, -0.68, 0.2, 0.34, 0.24, black)
    B(9, 1.33, 0, 0.52, 0.84, 3, iron)
    for name, z in [("ThrottleHandle", -0.27), ("BrakeHandle", -1.08)]:
        h = m.child(name, (8.78, 1.75, z))
        h.rod((0, 0, 0), (-0.07, 0.19, 0), 0.018, steel)
        h.box(-0.07, 0.19, 0, 0.06, 0.06, 0.15, black if z > -0.5 else red, 0.02)


def build():
    wheel = Mesh("Wheelset")
    wheel.rod((0, 0, -1.2), (0, 0, 1.2), 0.095, iron, 16)
    p = Mesh("Pantograph")
    p.box(0, 4, 0, 1.6, 0.1, 1.4, iron)
    for s in sides:
        wheel.rod((0, 0, 0.77 * s), (0, 0, 0.906 * s), 0.43, "777777", 32)
        wheel.rod((0, 0, 0.9 * s), (0, 0, 0.93 * s), 0.34, iron, 32)
        p.rod((-0.72, 4.04, 0.4 * s), (0.78, 4.59, 0.4 * s), 0.045, red)
        p.rod((0.78, 4.59, 0.4 * s), (0, 5.12, 0.4 * s), 0.03, iron)
        p.rod((0, 5.13, 0.82 * s), (0, 5.011, 0.976 * s), 0.023, iron)
        p.rod((-0.58, 4.11, 0.4 * s), (0.47, 4.777, 0.4 * s), 0.017, iron)
        p.rod((0.694, 4.55, 0.4 * s), (0.786, 4.584, 0.4 * s), 0.059, red)
        p.rod((-0.66, 4.05, 0.4 * s), (-0.66, 4.15, 0.4 * s), 0.083, "864738")
    p.rod((0.78, 4.59, -0.47), (0.78, 4.59, 0.47), 0.056, "806351", 10)
    p.box(0, 5.133, 0, 0.15, 0.066, 1.73, iron)
    for s in sides:
        p.box(0.057 * s, 5.173, 0, 0.039, 0.014, 1.7, "776554")
    save(
        "local-train",
        [coach(m, f) for f in (False, True) for m in (True, False)] + [wheel, p],
        dict(Headlights="fff0c8", Taillights="ff1000", TubeLights="fffbe8"),
    )


if __name__ == "__main__":
    build()
