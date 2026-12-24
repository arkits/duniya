"""macOS, from repository root (Blender 5.2):
uv pip install --python 3.13 --target /tmp/arsenal-lib pillow
PYTHONPATH=/tmp/arsenal-lib /Applications/Blender.app/Contents/MacOS/Blender -b --python-use-system-env -P web/scripts/arsenal.py
Optional ARSENAL_PROOFS directory for the four-angle contact prints.
"""

import os, random, tempfile
from pathlib import Path
from math import sin, cos, pi, tau
import bpy, bmesh
from mathutils import Vector as V
import numpy as np
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
tmp = tempfile.TemporaryDirectory()
work = Path(os.getenv("ARSENAL_PROOFS", tmp.name))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
random.seed(44)
rng = np.random.default_rng(12)
N = 408
(
    blue,
    steel,
    rubber,
    wood,
    gold,
    red,
    orange,
    green,
    ivory,
    olive,
    black,
    hide,
    silver,
    khaki,
    yellow,
    ash,
    lotus,
    wing,
    bird,
    fire,
    braid,
    tape,
    etch,
    check,
    rust,
) = range(25)
palette = "343d49 889199 292827 81391c d69a47 b6221d ff6912 509632 eeddb7 686935 111419 662c18 c4ccd0 99835b ffb624 535962 893719 333942 edd9ae 696936 642d19 212124 30343a 302e2c 634633".split()
src = Image.open(root / "public/period-finishes.webp").convert("RGB").resize((816, 816))
atlas = Image.new("RGB", (2048, 2048))
mr = atlas.copy()
for i, code in enumerate(palette):
    tile = Image.new("RGB", (N, N), "#" + code)
    if i in (
        blue,
        steel,
        rubber,
        wood,
        lotus,
        bird,
        silver,
        ash,
        rust,
        wing,
        olive,
        fire,
    ):
        j = {
            lotus: 3,
            bird: 3,
            silver: 1,
            ash: 0,
            rust: 1,
            wing: 0,
            olive: 1,
            fire: 1,
        }.get(i, i)
        x, y = j % 2 * N, j // 2 * N
        a = np.array(src.crop((x, y, x + N, y + N)).rotate(90 if j == 3 else 0), float)
        c = np.array(tile)[0, 0]
        tile = Image.fromarray(
            np.clip(
                c + (a - a.mean((0, 1))) * (0.55 if i == bird else 1.15), 0, 255
            ).astype("uint8")
        )
    d = ImageDraw.Draw(tile)
    sun, cream, scarlet, jade, ink = (
        "#ffba32",
        "#ffe6af",
        "#d32919",
        "#087e76",
        "#32211b",
    )
    if i == lotus:
        for y in (28, 380):
            d.line((0, y, N, y), sun, 10)
            for x in range(8, N, 18):
                d.ellipse((x, y - 22, x + 5, y - 12), cream)
        for x in (5, 40, 75, 310, 345, 380):
            d.line([(x, 87), (x + 22, 204), (x, 321)], scarlet if x % 2 else jade, 17)
        d.ellipse((113, 74, 297, 339), jade, sun, 7)
        for k in (-2, 2, -1, 1, 0):
            x = 205 + k * 35
            d.polygon(
                [(205, 292), (x - 27, 207), (x, 105 + abs(k) * 34), (x + 27, 207)],
                scarlet,
                cream,
                4,
            )
        d.ellipse((160, 218, 250, 275), cream, ink, 4)
        d.ellipse((191, 220, 219, 273), ink)
    if i == wing:
        for sign in (-1, 1):
            for k in range(5):
                d.polygon(
                    [
                        (204 + sign * 25, 190 + k * 31),
                        (204 + sign * (194 - k * 25), 56 + k * 50),
                        (204 + sign * (160 - k * 25), 135 + k * 47),
                        (204 + sign * 26, 214 + k * 32),
                    ],
                    sun,
                )
        d.polygon(
            [(172, 150), (205, 90), (255, 155), (219, 149), (204, 363), (173, 245)],
            cream,
        )
    if i == bird:
        for k in range(7):
            x = 70 + 45 * k
            d.line([(190, 159), (x, 325 - abs(k - 3) * 35)], ink, 6)
            y = 330 - abs(k - 3) * 35
            d.ellipse((x - 20, y - 31, x + 20, y + 31), jade, ink, 4)
            d.ellipse((x - 9, y - 11, x + 9, y + 11), sun)
        d.ellipse((127, 114, 232, 224), jade, ink, 7)
        d.arc((165, 52, 288, 176), 260, 460, ink, 24)
        d.ellipse((176, 35, 233, 79), jade, ink, 6)
        d.polygon([(178, 50), (136, 74), (182, 69)], ink)
        d.ellipse((193, 49, 202, 59), cream)
    if i == fire:
        for y in range(0, 410, 102):
            for k, col in enumerate((cream, scarlet, sun)):
                d.polygon(
                    [
                        (0, y),
                        (400 - k * 109, y + 16),
                        (126 - k * 49, y + 52),
                        (328 - k * 124, y + 80),
                        (0, y + 101),
                    ],
                    col,
                )
    if i in (braid, check, khaki, tape):
        step = {braid: 48, check: 12, khaki: 8, tape: 72}[i]
        for y in range(-N, 2 * N, step):
            for x in range(0, N, step):
                dy = step * (1 if x // step % 2 else -1) if i == braid else 0
                if i == check:
                    dy = step
                for h, col in [
                    (0, "#180f0d"),
                    (2, "#ab7251" if i == braid else "#635d51"),
                ]:
                    d.line((x, y + h, x + step, y + dy + h), col, 2)
                    if i == check:
                        d.line((x, y + step + h, x + step, y + h), col)
    if i == etch:
        for x in range(0, 420, 51):
            for y in range(0, 420, 102):
                d.polygon(
                    [(x, y), (x + 25, y + 51), (x, y + 102), (x - 25, y + 51)],
                    None,
                    sun,
                    5,
                )
                d.ellipse((x - 7, y + 37, x + 7, y + 65), cream)
    metal = i in (blue, steel, gold, silver, ash, etch, rust, black)
    if metal or i in (fire, olive, wing, lotus):
        for _ in range(185):
            x, y = random.randrange(N), random.randrange(N)
            d.line(
                (x, y, x + random.randrange(1, 29), y + random.randrange(-7, 7)),
                random.choice(["#aa9f89", "#463930", "#726b60"]),
            )
    noise = rng.normal(0, 5, (N, N)) + np.array(
        Image.fromarray(rng.normal(0, 6, (18, 18)).astype("f")).resize((N, N))
    )
    xy = (4 + i % 5 * N, 4 + i // 5 * N)
    atlas.paste(
        Image.fromarray(
            np.clip(np.array(tile) + noise[:, :, None], 0, 255).astype("uint8")
        ),
        xy,
    )
    rough = 94 if metal else 124 if i in (wood, ivory, lotus, bird, tape) else 164
    mr.paste(
        Image.fromarray(
            np.clip(
                np.array([255, rough, 175 if metal else 9])
                + noise[:, :, None] * [0, 0.95, 0],
                0,
                255,
            ).astype("uint8")
        ),
        xy,
    )

mat = bpy.data.materials.new("Bombay • enamel and oil")
mat.use_backface_culling = True
nt = mat.node_tree
shader = nt.nodes.get("Principled BSDF")
for name, tex in [("Arsenal", atlas), ("Patina", mr)]:
    path = work / (name + ".png")
    tex.save(path)
    node = nt.nodes.new("ShaderNodeTexImage")
    node.image = bpy.data.images.load(str(path))
    node.image.pack()
    if tex == atlas:
        nt.links.new(node.outputs[0], shader.inputs["Base Color"])
    else:
        node.image.colorspace_settings.name = "Non-Color"
        split = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(node.outputs[0], split.inputs[0])
        for k, title in [(1, "Roughness"), (2, "Metallic")]:
            nt.links.new(split.outputs[k], shader.inputs[title])


# Local coordinates are forward, up, right in mm.
def xyz(p):
    return V((p[2], p[0], p[1])) * 0.001


bm = bmesh.new()
marks = {}
objects = {}


def mark(name, f, h, x=0):
    marks[name] = xyz((f, h, x))


def finish(name):
    global bm
    mesh = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    uv = bm.loops.layers.uv.new()
    for face in bm.faces:
        m = face.material_index
        axis = max(range(3), key=lambda i: abs(face.normal[i]))
        for l in face.loops:
            x, f, h = l.vert.co
            u, v = [(f, h), (x, h), (f, x)][axis]
            if (
                face.smooth
                and m == braid
                and name == "whip_coil"
                and abs(h) < 10
                and f > -140
            ):
                u, v = (
                    0.5 + 0.46 * sin(x * 0.087 + f * 0.051),
                    0.5 + 0.46 * sin(f * 0.15 - x * 0.08),
                )
            elif m == fire:
                u, v = (f - 66) / 181, (h - 58) / 58
            elif m in (lotus, wing, bird):
                a, b, c, e = {
                    lotus: (-276, -121, 5, 49),
                    wing: (64, 121, 5, 41),
                    bird: (-26, 4, -40, 10),
                    fire: (66, 247, 58, 116),
                }[m]
                u, v = (u - a) / (b - a), (v - c) / (e - c)
            else:
                if m in (wood, ivory) and abs(f) < 60:
                    u, v = h, f
                if m == wood and f < -80:
                    u, v = f * 0.61, h * 1.5
                u, v = 0.5 + 0.47 * sin(u / 104 + m), 0.5 + 0.47 * sin(v / 92 + m * 0.4)
                if m in (etch, braid, check, tape):
                    u, v = (
                        0.5 + 0.47 * sin((x + f) * 0.055),
                        0.5 + 0.47 * sin(h * 0.035),
                    )
                    if m == braid and abs(h) < 10:
                        u, v = 0.5 + 0.47 * sin(f * 0.04), 0.5 + 0.47 * sin(x * 0.04)
            l[uv].uv = (
                (4 + m % 5 * N + 7 + 394 * max(0, min(1, u))) / 2048,
                1 - (4 + m // 5 * N + 401 - 394 * max(0, min(1, v))) / 2048,
            )
        face.material_index = 0
    bm.to_mesh(mesh)
    bm.free()
    bm = bmesh.new()
    mesh.materials.append(mat)
    for v in mesh.vertices:
        v.co *= 0.001
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    objects[name] = obj
    for suffix, p in marks.items():
        o = bpy.data.objects.new(name + "_" + suffix, None)
        scene.collection.objects.link(o)
        o.parent = obj
        o.location = p
        o.empty_display_size = 0.008
    marks.clear()
    print(name, len(mesh.loop_triangles), flush=True)


def loft(m, rows, bevel=0, smooth=False, closed=False):
    n = len(rows[0])
    vs = [[bm.verts.new(xyz(p) * 1000) for p in row] for row in rows]

    def face(v, c, s=False):
        q = bm.faces.new(v)
        q.material_index = c
        q.smooth = s

    if not closed:
        face(vs[0][::-1], m)
        face(vs[-1], m)
    for i, (a, b) in enumerate(zip(vs, vs[1:] + vs[: int(closed)])):
        for j in range(n):
            face([a[j - 1], a[j], b[j], b[j - 1]], m, smooth)
    if bevel:
        verts = sum(vs, [])
        edges = set(e for v in verts for e in v.link_edges)
        bm.normal_update()
        out = bmesh.ops.bevel(
            bm,
            geom=verts + list(edges),
            offset=bevel,
            segments=1,
            affect="EDGES",
            clamp_overlap=True,
        )
        for q in out["faces"]:
            q.material_index = {blue: ash, ash: steel, steel: silver, olive: ash}.get(
                m, m
            )


def panel(m, pts, w, x=0, b=1):
    loft(m, [[(f, h, r) for f, h in pts] for r in (x - w / 2, x + w / 2)], b)


def box(m, f, h, l, t, w, x=0, b=1):
    panel(
        m,
        [
            (f + i * l / 2, h + j * t / 2)
            for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        ],
        w,
        x,
        b,
    )


def tube(m, pts, r, n=12, loop=False, phase=0):
    ps = list(map(V, pts))
    rows = []
    for i, p in enumerate(ps):
        t = (
            ps[(i + 1) % len(ps)] - ps[i - 1]
            if loop or 0 < i < len(ps) - 1
            else ps[1] - ps[0]
            if not i
            else ps[-1] - ps[-2]
        ).normalized()
        if not i:
            a = t.orthogonal().normalized()
        a = (a - t * a.dot(t)).normalized()
        c = t.cross(a)
        radius = r[i] if isinstance(r, list) else r
        rows.append(
            [
                p
                + radius * (a * cos(j * tau / n + phase) + c * sin(j * tau / n + phase))
                for j in range(n)
            ]
        )
    loft(m, rows, 0, True, loop)


def lat(m, h, profile, n=24, x=0):
    tube(m, [(f, h, x) for f, r in profile], [r for f, r in profile], n)


def rod(m, f, end, h, r, x=0, n=24):
    lat(m, h, [(f, r), (end, r)], n, x)


def upright(m, profile, f=0, x=0, n=20):
    tube(m, [(f, h, x) for h, r in profile], [r for h, r in profile], n)


def ring(m, f, h, x, r, t, n=24, axis=2):
    pts = []
    for j in range(n):
        p = [f, h, x]
        p[(axis + 1) % 3] += r * cos(j * tau / n)
        p[(axis + 2) % 3] += r * sin(j * tau / n)
        pts.append(p)
    tube(m, pts, t, 8, True)


def screw(f, h, w, r=4, m=ash):
    for s in (-1, 1):
        tube(
            m,
            [(f, h, s * (w - 1)), (f, h, s * (w + 1)), (f, h, s * (w + 1.5))],
            [r, r, r * 0.8],
            16,
        )
        box(black, f, h, r * 1.4, 0.9, 0.4, s * (w + 1.55), 0)


def muzzle(f, h, r):
    rod(black, f - 6, f - r * 0.17, h, r * 0.86)
    ring(steel, f - r * 0.16, h, 0, r * 0.84, r * 0.16, 32, 0)
    mark("muzzle", f, h)


def sights(a, b, h, base, front, x=0):
    mark("sight", a, h, x)
    box(blue, a, (base + h - 3) / 2, 12, h - 3 - base, 22, x)
    for s in (-1, 1):
        box(ash, a, h - 1, 9, 7, 8, x + s * 7, 0.65)
    panel(
        blue, [(b - 11, front), (b - 3, h - 4), (b, h - 4), (b + 6, front)], 6, x, 0.6
    )
    box(steel, b, h - 3, 4, 6, 3, x, 0.35)
    for sign in (-1, 1):
        rod(ivory, a - 5, a - 4, h, 1.35, x + sign * 5.6, 12)


def grip(m):
    if m == ivory:
        panel(
            blue,
            [
                (-37, 31),
                (-26, 46),
                (30, 42),
                (23, 6),
                (12, -13),
                (10, -26),
                (11, -46),
                (6, -59),
                (-7, -66),
                (-36, -66),
                (-49, -60),
                (-51, -48),
                (-43, -29),
                (-24, 1),
                (-23, 14),
            ],
            27,
            0,
            4,
        )
        for side in (-1, 1):
            panel(
                ivory,
                [
                    (-21, 22),
                    (21, 22),
                    (16, 6),
                    (6, -13),
                    (7, -46),
                    (2, -56),
                    (-10, -62),
                    (-35, -61),
                    (-45, -55),
                    (-45, -44),
                    (-29, -16),
                    (-19, 5),
                ],
                8,
                side * 13,
                3,
            )
        screw(1, 14, 17, 3)
        screw(-18, -50, 17, 3)
    else:
        panel(
            blue,
            [
                (-24, 41),
                (29, 44),
                (18, 3),
                (5, -59),
                (7, -65),
                (-40, -65),
                (-42, -59),
                (-23, 6),
                (-23, 16),
                (-36, 30),
            ],
            27,
            0,
            3,
        )
        for s in (-1, 1):
            panel(
                m,
                [(-19, 24), (20, 24), (4, -56), (-35, -57), (-33, -44)],
                7,
                s * 13,
                2.6,
            )
        screw(1, 14, 16, 3)
        screw(-15, -46, 16, 3)
    tube(blue, [(15, -4, 0), (57, -4, 0), (67, -1, 0), (72, 8, 0), (72, 26, 0)], 3.1)
    tube(
        steel,
        [(42, 28, 0), (39, 17, 0), (39, 12, 0), (42, 7, 0), (49, 4, 0)],
        [5, 4, 3.6, 3, 1.6],
    )


def hammer():
    panel(
        ash,
        [(-12, 45), (-28, 47), (-34, 60), (-46, 66), (-44, 72), (-27, 69), (-13, 58)],
        10,
        0,
        1.6,
    )
    for j in range(5):
        box(steel, -43 + 3 * j, 72 - 0.52 * j, 1.2, 2, 9, 0, 0.3)
    screw(-18, 44, 14)


# Desi Katta
grip(wood)
hammer()
panel(
    rust,
    [(-29, 29), (-25, 62), (9, 65), (14, 47), (96, 46), (89, 27), (62, 21), (7, 22)],
    27,
    0,
    2,
)
lat(
    ash,
    60,
    [(9, 15), (15, 17), (61, 17), (69, 14), (207, 12), (212, 13), (214, 13)],
    32,
)
muzzle(216, 60, 13)
for f in (17, 55, 195):
    lat(
        rust,
        60,
        [
            (f, 15 if f < 60 else 12),
            (f + 1, 18 if f < 60 else 13),
            (f + 6, 18 if f < 60 else 13),
        ],
    )
for s in (-1, 1):
    tube(
        steel,
        [(f, 47 + random.random(), s * 14) for f in range(11, 63, 2)],
        [random.uniform(1.4, 2.3) for _ in range(26)],
        8,
    )
panel(blue, [(30, 46), (39, 29), (54, 28), (66, 45)], 34)
screw(47, 37, 17, 8, steel)
screw(47, 37, 18.6, 4)
screw(4, 33, 13.5)
for s in (-1, 1):
    tube(
        steel,
        [(i, 46 + random.random(), s * 10.5) for i in range(11, 65, 2)],
        [random.uniform(1.8, 2.8) for _ in range(27)],
        9,
    )
    for j in range(9):
        tube(ash, [(71 + j * 2, 35, s * 13.5), (74 + j * 2, 41, s * 13.5)], 0.32, 5)
for i in range(4):
    h = -34 + i * 9
    loft(
        tape,
        [
            [
                (
                    -3 + y * 0.222 + 23.8 * np.copysign(abs(cos(t)) ** 0.31, cos(t)),
                    y + cos(t) * (-2 + i),
                    (17.35 + i * 0.24) * np.copysign(abs(sin(t)) ** 0.31, sin(t)),
                )
                for t in np.arange(24) * tau / 24
            ]
            for y in (h, h + 10)
        ],
    )
for i in range(6):
    ring(red if i % 3 else yellow, 78 + i * 2.3, 60, 0, 14.5, 1.65, 24, 0)
for i, m in enumerate([red, yellow, red]):
    tube(
        m,
        [
            (83, 57, 14),
            (81, 50, 16),
            (85 + i * 2, 44, 17),
            (78 + i * 7, 25 - i * 4, 17),
        ],
        1.6,
        7,
    )
sights(1, 200, 84, 63, 72)
finish("katta")

# Nirbhay
grip(ivory)
hammer()
panel(
    blue,
    [
        (-31, 35),
        (-24, 65),
        (-12, 76),
        (17, 76),
        (19, 35),
        (66, 35),
        (72, 76),
        (99, 72),
        (106, 37),
        (93, 21),
        (0, 20),
    ],
    28,
    0,
    2.5,
)
box(blue, 44, 73, 72, 8, 19)
rows = []
for f, r, depth in [
    (18, 18, 0),
    (20, 21, 0),
    (31, 21, 0),
    (36, 21, 3),
    (61, 21, 3),
    (64, 21, 1),
    (66, 19, 0),
]:
    row = []
    for k in range(60):
        a = k * tau / 60
        radius = r - depth * max(0, 1 - ((k % 10 - 5) / 2.5) ** 2)
        row.append((f, 54 + radius * cos(a), radius * sin(a)))
    rows.append(row)
loft(ash, rows, 0, True)
for j in range(6):
    a = tau * (j + 0.5) / 6

    rod(steel, 65, 67, 54 + 11 * cos(a), 5, 11 * sin(a), 14)
    rod(black, 66, 67.3, 54 + 11 * cos(a), 3.7, 11 * sin(a), 14)
for f in (22, 27):
    rod(blue, f, f + 1.4, 54, 21.3)
tube(
    ash,
    [(95, 63, 0), (103, 63, 0), (192, 63, 0), (201, 63, 0)],
    [15, 13, 10, 10],
    8,
    False,
    pi / 8,
)
muzzle(203, 63, 10)
panel(blue, [(92, 55), (109, 47), (183, 52), (193, 58)], 11)
rod(steel, 104, 176, 49, 3)
box(ash, 145, 74, 100, 4, 7)
panel(ash, [(68, 36), (75, 23), (94, 23), (103, 39)], 32)
screw(86, 32, 16, 8)
screw(86, 32, 17.6, 4, steel)
for s in (-1, 1):
    panel(ash, [(-15, 57), (-14, 78), (10, 79), (12, 71), (0, 58)], 5, s * 14)
    for i in range(6):
        box(steel, -12 + i * 3, 72, 1, 9, 1, s * 16.6, 0)
    panel(bird, [(-27, -40), (3, -40), (3, 10), (-15, 10)], 0.45, s * 17.05, 0)
screw(-6, 62, 16.5)
screw(2, 38, 14)
box(steel, -16, -67, 10, 6, 9)
ring(steel, -16, -77, 0, 9, 2)
sights(2, 190, 85, 76, 74)
finish("revolver")


def magazine(m, bend):
    def pt(t, j, x):
        return (
            103 + bend * t * t + j * (1 - 0.12 * t * t),
            32 - 194 * t + j * t * bend * 0.009,
            x,
        )

    def section(t, w, l):
        return [
            pt(t, j, x)
            for j, x in [
                (-l, -w + 3),
                (-l + 3, -w),
                (l - 3, -w),
                (l, -w + 3),
                (l, w - 3),
                (l - 3, w),
                (-l + 3, w),
                (-l, w - 3),
            ]
        ]

    loft(m, [section(i / 12, 13, 34) for i in range(13)])
    for a in (0.19, 0.97):
        loft(ash, [section(a, 14.5, 36), section(a + 0.035, 14.5, 36)])
    for s in (-1, 1):
        for j in (-25, -12, 1, 14, 27):
            tube(blue, [pt(i / 20, j, s * 12.7) for i in range(5, 20)], 2.45, 7)


def receiver():
    for s in (-1, 1):
        box(black, 64, 59, 96, 13, 2, s * 17)
        rod(steel, 28, 99, 59, 4, s * 17, 12)
        box(ash, 93, 59, 16, 11, 10, s * 20, 1.6)
    for f, h in [(-39, 40), (-25, 40), (13, 34), (146, 42), (159, 42), (158, 59)]:
        screw(f, h, 17, 3.7)


def wrap(f, h, r):
    for i in range(5):
        ring(orange if i != 2 else red, f + i * 6, h, 0, r + 1 + sin(i * 2), 4, 24, 0)
    for j in (0, 1):
        panel(
            orange,
            [
                (f, h - 4),
                (f + 19, h - 6),
                (f + 24 + j * 22, h - 54),
                (f + j * 23, h - 74 + j * 11),
                (f + 4, h - 31),
            ],
            6,
            23 - j * 5,
            1.7,
        )


# Toofan
grip(wood)
panel(
    wood,
    [
        (-321, 56),
        (-300, 59),
        (-139, 59),
        (-115, 69),
        (-48, 67),
        (-47, 32),
        (-101, 30),
        (-139, 6),
        (-302, -45),
        (-320, -47),
    ],
    37,
    0,
    6,
)
panel(rubber, [(-325, 56), (-311, 57), (-310, -47), (-326, -48)], 40, 0, 3)
for s in (-1, 1):
    panel(lotus, [(-276, 10), (-121, 10), (-121, 49), (-276, 49)], 1, s * 18.5, 0)
box(blue, 55, 46, 226, 51, 34, 0, 3)
lat(blue, 65, [(-58, 12), (-48, 17), (140, 17), (156, 14)])
box(ash, -55, 68, 14, 12, 13)
receiver()
panel(ash, [(-28, 37), (93, 44), (123, 52), (119, 57), (-29, 47)], 4, 19)
screw(-23, 42, 21, 6)
tube(ash, [(-23, 42, -16), (-23, 42, -21)], 5, 16)
magazine(blue, 78)
rod(ash, 55, 524, 55, 10)
rod(blue, 160, 351, 79, 10)
panel(
    wood,
    [(164, 56), (166, 32), (185, 24), (223, 27), (294, 34), (315, 44), (314, 58)],
    42,
    0,
    5,
)
lat(wood, 75, [(176, 14), (185, 17), (272, 16), (284, 13)])
for f in (171, 306):
    box(blue, f, 51, 11, 44, 43, 0, 3)
for f in (188, 266, 287):
    rod(blue, f, f + 7, 76, 17)
panel(blue, [(302, 85), (350, 87), (387, 59), (358, 48), (334, 69), (303, 69)], 22)
rod(blue, 350, 385, 55, 14)
rod(steel, 311, 499, 37, 2.7)
wrap(312, 64, 27)
rod(blue, 476, 502, 55, 14)
lat(ash, 55, [(511, 11), (516, 14), (550, 14)])
muzzle(552, 55, 14)
box(blue, 140, 86, 58, 14, 23)
for j in range(6):
    box(steel, 128 + j * 5, 93, 2, 3, 18, 0, 0.4)
sights(124, 490, 106, 90, 65)
box(ash, 490, 85, 13, 8, 23)
for s in (-1, 1):
    box(blue, 490, 97, 10, 25, 4, s * 10)
mark("support", 234, 42)
finish("ak")

# Garud
grip(check)
rod(ash, -289, -40, 65, 16)
panel(
    rubber,
    [
        (-305, 86),
        (-146, 86),
        (-137, 54),
        (-160, 41),
        (-226, 34),
        (-283, -16),
        (-305, -16),
    ],
    38,
    0,
    4,
)
box(black, -305, 35, 15, 109, 41, 0, 3)
for h in range(-9, 84, 7):
    box(ash, -312, h, 3, 3, 36, 0, 0.6)
panel(blue, [(-247, 39), (-211, 24), (-153, 35), (-153, 43)], 21)
screw(-189, 35, 16, 5)
loft(
    khaki,
    [
        [(f, h + y, x + z) for y, z in [(-2, -10), (2, -10), (2, 10), (-2, 10)]]
        for f, h, x in [
            (-280, 58, 9),
            (-257, 24, 12),
            (-223, 4, 15),
            (-190, -4, 16),
            (-155, -5, 16),
            (-121, 4, 15),
            (-65, 55, 9),
        ]
    ],
)
box(ash, -96, 26, 9, 10, 26, 13)
box(blue, 57, 47, 225, 48, 34, 0, 4)
lat(ash, 66, [(-61, 14), (-52, 18), (168, 18), (179, 15)])
magazine(blue, 26)
panel(ash, [(57, 49), (59, -9), (145, 1), (148, 49)], 38, 0, 2.6)
for s in (-1, 1):
    panel(wing, [(64, 5), (121, 5), (121, 41), (64, 41)], 0.65, s * 19, 0)
receiver()
box(blue, -54, 78, 23, 9, 62)
panel(blue, [(-41, 78), (-35, 112), (-10, 115), (14, 79)], 26, 0, 2)
panel(blue, [(103, 80), (130, 109), (141, 107), (132, 79)], 22)
box(blue, 51, 109, 189, 11, 24, 0, 2)
screw(-21, 99, 14, 10)
sights(-26, 379, 125, 112, 107)
rod(ash, 161, 526, 65, 10)
lat(rubber, 65, [(166, 22), (183, 33), (346, 24), (356, 20)])
for j in range(15):
    f = 185 + j * 11
    r = 34 - j * 0.6
    lat(black, 65, [(f, r - 2), (f + 1, r), (f + 6, r), (f + 7, r - 2)])
for f in (166, 349):
    rod(blue, f, f + 13, 65, 30 if f == 166 else 25)
panel(blue, [(351, 70), (372, 109), (382, 111), (367, 69)], 13)
panel(blue, [(378, 106), (382, 111), (403, 71), (390, 69)], 13)
rod(blue, 354, 405, 65, 14)
box(ash, 378, 107, 13, 7, 21)
for s in (-1, 1):
    box(blue, 378, 117, 9, 20, 4, s * 9)
lat(ash, 65, [(474, 10), (479, 13), (491, 13), (495, 15), (526, 15)])
for j in range(8):
    a = j * tau / 8
    rod(black, 500, 521, 65 + 14 * cos(a), 2.5, 14 * sin(a), 8)
muzzle(528, 65, 15)
mark("support", 251, 51)
finish("m4")


# Agni
grip(wood)
box(blue, 25, 39, 122, 39, 33, 0, 4)
screw(-19, 38, 16)
screw(52, 39, 16)
lat(
    olive,
    87,
    [(-541, 69), (-529, 69), (-451, 32), (-402, 29), (390, 29), (403, 32)],
    36,
)
for f, r in [
    (-542, 71),
    (-464, 40),
    (-430, 33),
    (-74, 34),
    (43, 33),
    (250, 34),
    (392, 35),
]:
    rod(blue, f, f + 13, 87, r)
# Dark recessed bell with rolled rim
rod(black, -543, -541, 87, 66, 0, 36)
ring(ash, -543, 87, 0, 68, 4, 40, 0)
muzzle(407, 87, 35)
for j in range(12):
    a = j * tau / 12
    loft(
        wood,
        [
            [
                (f, 87 + r * cos(a + t), r * sin(a + t))
                for r, t in [
                    (27, -0.25),
                    (35, -0.245),
                    (37, -0.2),
                    (37, 0.2),
                    (35, 0.245),
                    (27, 0.25),
                ]
            ]
            for f in (-417, -88)
        ],
    )
for f in (-411, -260, -111):
    rod(ash, f, f + 18, 87, 39)
for s in (-1, 1):
    loft(
        fire,
        [
            [(f, 87 + r * cos(t), s * r * sin(t)) for t in np.linspace(0.31, 2.83, 16)]
            for f, r in [(66, 29.4), (247, 29.4), (247, 28), (66, 28)]
        ],
        closed=True,
    )
upright(wood, [(-52, 18), (-46, 21), (-39, 16), (21, 15), (38, 20), (51, 18)], 255)
upright(blue, [(36, 19), (49, 21), (62, 15)], 255)
for h in range(-31, 21, 9):
    upright(rust, [(h, 16), (h + 3, 16)], 255)
mark("support", 255, 2)
mark("seat", 423, 87)
box(blue, 32, 116, 64, 15, 32, -11)
sights(10, 345, 174, 123, 109, -11)
box(ash, 11, 136, 11, 32, 25, -11)
box(ash, 345, 135, 12, 8, 23, -11)
for s in (-1, 1):
    box(blue, 345, 153, 9, 48, 4, -11 + s * 10)
ring(gold, 302, 57, 0, 8, 2)
tube(red, [(302, 53, 0), (304, 23, 0), (301, -23, 0)], 1.3, 7)
upright(yellow, [(18, 3), (21, 9), (27, 12), (36, 12), (42, 8), (46, 3)], 304, 0, 16)
for i in range(7):
    a = i * 2.4
    h = 18 - i * 5
    tube(
        green,
        [
            (302 + r * cos(a), h + y, r * sin(a))
            for r, y in [(0, 0), (6, -2), (17, -9), (24, -18), (27, -17)]
        ],
        [2, 4, 3.4, 1.8, 0.5],
        8,
    )
upright(red, [(-26, 2), (-22, 4), (-18, 2)], 301)
finish("rocket")

lat(
    olive,
    0,
    [
        (-290, 12),
        (-283, 17),
        (-33, 17),
        (-17, 24),
        (77, 49),
        (96, 49),
        (104, 48),
        (252, 13),
        (263, 10),
    ],
    32,
)
for f in (-281, -166, -67, 0, 80, 98, 222):
    r = 19 if f < 0 else 30 if not f else 51 if f < 100 else 22
    rod(ash, f, f + 5, 0, r)
for f in (-242, -56, 58):
    r = 17 if f < 0 else 44.3
    ring(steel, f, 0, 0, r, 1.3, 24, 0)
lat(orange, 0, [(112, 47), (134, 42)])
lat(gold, 0, [(251, 14), (262, 13), (271, 8), (287, 6), (290, 3)])
for i in range(6):
    a = i * tau / 6
    loft(
        ash,
        [
            [
                (f, r * cos(a) - t * sin(a), r * sin(a) + t * cos(a))
                for f, r in [(-278, 15), (-277, 25), (-205, 25), (-183, 16)]
            ]
            for t in (-2, 2)
        ],
        1,
    )
finish("rocket_round")

# Talwar. Ground faces, ridge and two recessed fullers.
upright(blue, [(-53, 18), (-45, 16), (-32, 12), (0, 15), (29, 12), (46, 17), (57, 18)])
upright(
    gold,
    [
        (-87, 1),
        (-70, 8),
        (-68, 12),
        (-62, 13),
        (-58, 31),
        (-54, 36),
        (-50, 36),
        (-48, 28),
        (-47, 15),
    ],
    n=32,
)
for h, r in [(-50, 31), (-42, 15), (-35, 13), (34, 14), (43, 16), (65, 17)]:
    ring(gold, 0, h, 0, r, 1.9, 28, 1)
for y in [-25, -10, 5, 20]:
    for j in range(8):
        a = j * tau / 8
        tube(
            gold,
            [
                ((14.6 - abs(y) * 0.055) * cos(t), h, (14.6 - abs(y) * 0.055) * sin(t))
                for t, h in [(a, y), (a + 0.39, y + 9), (a + 0.78, y)]
            ],
            0.86,
            5,
        )
lat(
    gold,
    56,
    [
        (-64, 3),
        (-61, 9),
        (-54, 11),
        (-48, 7),
        (-30, 7),
        (-14, 13),
        (14, 13),
        (25, 7),
        (46, 7),
        (52, 10),
        (58, 8),
    ],
)
tube(
    gold,
    [
        (51, 56, 0),
        (61, 48, 0),
        (65, 32, 0),
        (62, 4, 0),
        (53, -21, 0),
        (36, -37, 0),
        (25, -52, 0),
    ],
    [6, 5, 4, 4, 5, 4, 3],
    12,
)
for s in (-1, 1):
    panel(
        gold, [(-18, 57), (-8, 80), (0, 127), (9, 81), (18, 57), (0, 31)], 6, s * 10, 1
    )
    panel(etch, [(-12, 58), (0, 102), (12, 58), (0, 39)], 1, s * 13, 0.3)
screw(0, 58, 14, 6, red)


def blade(t):
    return -181 * t**3, 64 + 758 * t


rows = []
for i in range(33):
    t = i / 32
    f, h = blade(t)
    w = (20 + 4 * t) * min(1, 0.018 + (1 - t) * 6)
    rows.append(
        [
            (f + w * u, h, min(1, 0.12 + (1 - t) * 8) * x)
            for u, x in [
                (-1, -2),
                (-0.87, -4),
                (-0.67, -4),
                (-0.52, -2.4),
                (-0.26, -2.4),
                (-0.12, -4),
                (0.52, -3),
                (1, -0.28),
                (1, 0.28),
                (0.52, 3),
                (-0.12, 4),
                (-0.26, 2.4),
                (-0.52, 2.4),
                (-0.67, 4),
                (-0.87, 4),
                (-1, 2),
            ]
        ]
    )
loft(steel, rows)
for k, q in enumerate(list(bm.faces)[-512:]):
    if k % 16 in (7, 8, 9):
        q.material_index = silver
    if k % 16 in (3, 4, 5, 11, 12, 13):
        q.material_index = ash
mark("tip", -181, 822)
finish("talwar")


def whip(coil):
    f = -152 if coil else 0

    def p(u, h, x):
        return (f + u, x, h) if coil else (u, h, x)

    def shaft(m, rows, n=16):
        tube(m, [p(0, h, 0) for h, r in rows], [r for h, r in rows], n)

    shaft(braid, [(-98, 14), (-78, 16), (-60, 13), (55, 13), (154, 9), (183, 8)])
    for h, r in [(-95, 17), (-78, 16), (56, 14), (142, 11), (174, 10)]:
        shaft(gold, [(h - 6, r - 2), (h - 4, r), (h + 4, r), (h + 6, r - 2)])
        shaft(rust, [(h - 1, r + 0.25), (h + 1, r + 0.25)])
    for s in (-1, 1):
        for i in range(3):
            tube(
                hide if s == 1 else rust,
                [
                    p(
                        (13.2 - max(0, h - 55) * 0.04) * cos(a),
                        (h),
                        (13.2 - max(0, h - 55) * 0.04) * sin(a),
                    )
                    for h in range(-70, 141, 4)
                    for a in [s * h * 0.135 + i * tau / 3]
                ],
                0.98,
                4,
            )
    for j in range(3):
        u = (j - 1) * 16
        y = -134 - 10 * (j % 2)
        tube(red, [p(0, -93, 0), p(u, -110, 0), p(u, y, 0)], 2, 6)
        tube(gold, [p(u, y + h, 0) for h in (-8, -5, 0, 6, 9)], [3, 7, 8, 6, 2], 10)
        tube(black, [p(u - 5, y - 5, 3), p(u, y - 8, 3), p(u + 5, y - 5, 3)], 1, 5)
        for i in range(4):
            tube(
                red if i % 2 else yellow,
                [
                    p(u, -109, 0),
                    p(u + i * 3 - 4, -123, -6),
                    p(u + i * 6 - 8, -157 + 8 * sin(i + j), -9 + i),
                ],
                [2, 3, 2],
                5,
            )
    if coil:
        pts = [p(0, 179, 0), p(5, 193, 0), p(25, 198, 0), p(46, 186, 0)]
        for i in range(170):
            a = 2.42 - i * 0.135
            r = 160 - i * 0.43
            pts.append((43 + r * cos(a), 0, 6 + r * sin(a)))
        tube(braid, pts, [8 - i * 0.032 for i in range(len(pts))], 8)
    else:
        mark("tip", 0, 183)
    finish("whip_coil" if coil else "whip")


whip(False)
whip(True)

box(ash, 2, 0, 14, 106, 10, 0, 2)
for s in (-1, 1):
    ring(gold, 13, 41 * s, 0, 13, 3, 32, 2)
    ring(steel, 13, 41 * s, 0, 10.8, 1.6, 32, 2)
    screw(3, 41 * s, 5, 4, gold)
for j in range(4):
    h = (j - 1.5) * 19
    box(gold, 11, h, 12, 14, 13, 0, 2)
    screw(11, h, 6.5, 3)
    rows = []
    for i in range(17):
        t = i / 16
        f = 15 + 86 * t - 9 * t**3
        x = 10 * sin(pi * t) - 24 * t**4
        r = (1.025 - t) ** 0.7
        rows.append(
            [
                (f, h + u * r, x + v * r)
                for u, v in [(0, -7), (-3, -1), (-2, 6), (0, 8), (2, 6), (3, -1)]
            ]
        )
    loft(silver, rows)
finish("claws")


out = root / "public/models/arsenal.glb"
bpy.ops.export_scene.gltf(
    filepath=str(out),
    export_image_format="WEBP",
    export_image_quality=74,
    export_yup=True,
)
for name, o in objects.items():
    o.hide_set(name != "ak")
    o.hide_render = name != "ak"
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        space = area.spaces.active
        space.shading.color_type = "TEXTURE"
        space.region_3d.view_distance = 1.25
        space.region_3d.view_rotation = V((-1, 0.45, -0.3)).to_track_quat("-Z", "Y")
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(
    filepath=str(Path(__file__).with_name("Arsenal.blend")), compress=True
)

# Catalogue lighting
scene.world = bpy.data.worlds.new("Studio")
scene.world.color = (0.58, 0.61, 0.67)
scene.render.engine = "CYCLES"
scene.cycles.samples = 5
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 2
scene.render.film_transparent = True
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
bpy.ops.object.camera_add()
cam = bpy.context.object
scene.camera = cam
cam.data.clip_start = 0.001
for pos, power, size, color in [
    ((1, 1, 2), 95, 2, (1, 0.88, 0.71)),
    ((-1, -1, 1), 85, 1, (0.75, 0.86, 1)),
    ((0, 0, -2), 38, 2, (0.72, 0.8, 1)),
]:
    bpy.ops.object.light_add(type="AREA", location=pos)
    light = bpy.context.object
    light.rotation_euler = (-V(pos)).to_track_quat("-Z", "Y").to_euler()
    light.data.energy = power
    light.data.size = size
    light.data.color = color


def render(name, angle, w, h):
    for key, o in objects.items():
        o.hide_render = key != name
    obj = objects[name]
    sword = name in ("talwar", "whip")
    coil = name == "whip_coil"
    cam.data.type = "ORTHO"
    direction = V([(1, 0, 0), (-1, 0, 0), (1, -0.62, 0.44), (0.18, -1, 0.22)][angle])
    if coil:
        direction = V((direction.x * 0.25, direction.y, 1 if angle != 1 else -1))
    if sword or name == "claws":
        direction = V((direction.x, -direction.z, direction.y))
    if name == "claws" and angle == 2:
        direction = V((0.8, -0.45, 1))
    if angle == 3 and sword:
        direction = V((0.36, -0.3, -1))
    rot = (-direction).to_track_quat("-Z", "Y")
    if sword:
        from mathutils import Quaternion

        rot = rot @ Quaternion((0, 0, 1), pi / 2)
    cam.rotation_euler = rot.to_euler()
    vs = [rot.inverted() @ v.co for v in obj.data.vertices]
    lo = V([min(v[i] for v in vs) for i in range(3)])
    hi = V([max(v[i] for v in vs) for i in range(3)])
    cam.location = rot @ ((hi + lo) / 2 + V((0, 0, 2)))
    cam.data.ortho_scale = max(hi.x - lo.x, (hi.y - lo.y) * w / h) * 1.09
    if angle == 3 and name + "_sight" in bpy.data.objects:
        cam.data.type = "PERSP"
        cam.data.lens = 54
        p = bpy.data.objects[name + "_sight"].location
        cam.location = p + V(
            (0.005, min(v.co.y for v in obj.data.vertices) - p.y - 0.24, 0.058)
        )
        cam.rotation_euler = V((-0.012, 1, -0.14)).to_track_quat("-Z", "Y").to_euler()
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100
    scene.render.filepath = str(work / "item.png")
    bpy.ops.render.render(write_still=True)
    return Image.open(work / "item.png").convert("RGBA")


proof = os.getenv("ARSENAL_PROOFS")
if proof:
    sheet = Image.new("RGB", (1440, 1900), "#424244")
    for i, name in enumerate(objects):
        for j in range(4):
            pic = render(name, j, 360, 190)
            sheet.paste(pic, (360 * j, 190 * i), pic)
        sheet.save(Path(proof) / "proof.jpg", quality=93)


# A two-column plate. The relative scale changes between entries.
from PIL import ImageFilter

scene.cycles.samples = 12
w, h = 1800, 2390
y, x = np.mgrid[0:h, 0:w]
light = np.exp(-((x - 910) ** 2 + (y - 870) ** 2) / 1350000)
paper = Image.fromarray(
    np.clip(
        np.array((25, 23, 23)) + (light * 27 + rng.normal(0, 1.25, (h, w)))[:, :, None],
        0,
        255,
    ).astype("uint8")
)
d = ImageDraw.Draw(paper)


def font(size, face="Arial Bold"):
    return ImageFont.truetype(
        "/System/Library/Fonts/Supplemental/" + face + ".ttf", size
    )


cream = "#f8ebd0"
copper = "#f19a54"
d.text((68, 38), "DUNIYA", font=font(67), fill=cream)
d.text(
    (1730, 68),
    "BOMBAY    /    ARSENAL                                  01  —  10",
    anchor="ra",
    font=font(24),
    fill=copper,
)
d.line((70, 143, 1730, 143), fill=copper, width=3)
entries = [
    ("katta", "DESI KATTA", 2),
    ("revolver", "NIRBHAY", 2),
    ("ak", "TOOFAN", 2),
    ("m4", "GARUD", 2),
    ("rocket", "AGNI", 2),
    ("rocket_round", "AGNI   /   ROUND", 2),
    ("talwar", "TALWAR", 2),
    ("claws", "BAGH NAKH", 2),
    ("whip", "CHABUK", 2),
    ("whip_coil", "CHABUK   /   COILED", 2),
]
for i, (name, title, angle) in enumerate(entries):
    x = 70 + 850 * (i % 2)
    y = 166 + 442 * (i // 2)
    d.text((x, y), f"{i + 1:02}", font=font(24), fill=copper)
    d.text((x + 55, y), title, font=font(24), fill=cream)
    pic = render(name, angle, 810, 375)
    shadow = (
        pic.getchannel("A")
        .filter(ImageFilter.GaussianBlur(13))
        .point(lambda p: p * 0.65)
    )
    paper.paste((0, 0, 0), (x + 2, y + 56, x + 812, y + 431), shadow)
    paper.paste(pic, (x, y + 38), pic)
    d.line((x, y + 423, x + 810, y + 423), fill="#766456")
for quality in range(94, 60, -3):
    path = root / "docs/arsenal.jpg"
    paper.save(path, quality=quality, optimize=True)
    if path.stat().st_size < 495000:
        break
