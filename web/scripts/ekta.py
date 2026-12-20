"""Build the 182 m bronze in metres. blender -b --python scripts/ekta.py
Needs Pillow. The local front is +Z in the game, -Y in Blender.
"""

import bpy
import random
from pathlib import Path
from tempfile import TemporaryDirectory
from math import sin, cos, pi, tau, sqrt, exp, atan2
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(51)
verts, faces, tints = [], [], []


def surface(n, m, point, tone=1, wrap=True):
    start = len(verts)
    stride = n if wrap else n + 1
    for j in range(m + 1):
        for i in range(stride):
            x, y, z = point(i / n, j / m)
            verts.append((x, -z, y))
            tints.append(tone)
            if j and (i < n):
                a = start + (j - 1) * stride + i
                b = start + (j - 1) * stride + (i + 1) % stride
                faces.append((a, b, b + stride, a + stride))


# Hermite interpolation of horizontal oval sections.
def profile(rows, y):
    k = next((i for i, r in enumerate(rows[1:]) if y <= r[0]), len(rows) - 2)
    a, b = rows[k : k + 2]
    left, right = rows[max(0, k - 1)], rows[min(len(rows) - 1, k + 2)]
    d = b[0] - a[0]
    t = (y - a[0]) / d
    return [
        a[i]
        + (b[i] - a[i]) * t * t * (3 - 2 * t)
        + d
        * t
        * (1 - t)
        * (
            (1 - t) * (b[i] - left[i]) / (b[0] - left[0])
            - t * (right[i] - a[i]) / (right[0] - a[0])
        )
        for i in range(1, len(a))
    ]


def loft(rows, n=36, m=22, shape=None, tone=1):
    def sample(u, v):
        y = rows[0][0] + v * (rows[-1][0] - rows[0][0])
        x, z, w, d = profile(rows, y)
        a = u * tau
        p = (x + w * sin(a), y, z + d * cos(a))
        return shape(*p, a, v) if shape else p

    surface(n, m, sample, tone)


def oval(x, y, z, w, h, d, tone=1, n=16, tilt=0):
    def sample(u, v):
        a, b = u * tau, (v - 0.5) * pi
        dx = w * sin(a) * cos(b)
        return x + dx, y + h * sin(b) + tilt * dx, z + d * cos(a) * cos(b)

    surface(n, n // 2, sample, tone)


def line(points, r, tone=1, n=7):
    pts = [Vector(p) for p in points]
    frames = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        a = Vector((0, 0, 1)) if not frames else frames[-1][0]
        a = (a - t * t.dot(a)).normalized()
        if a.length < 0.1:
            a = t.orthogonal().normalized()
        frames.append((a, t.cross(a)))

    def sample(u, v):
        i = round(v * (len(pts) - 1))
        a, b = frames[i]
        return pts[i] + (a * cos(tau * u) + b * sin(tau * u)) * (
            r if isinstance(r, (int, float)) else r[i]
        )

    surface(n, len(pts) - 1, sample, tone)


def g(x, w):
    return exp(-((x / w) ** 2))


# The trailing foot points outwards. Carved nails and the two wide straps
# sit above the toe joints, with the leather sole visible in silhouette.
for side in [-1, 1]:
    angle = side * (0.48 if side == 1 else 0.10)
    cx, cz = side * 9, -side * 4

    def foot(x, y, z):
        return (
            cx + x * cos(angle) + z * sin(angle),
            y,
            cz + z * cos(angle) - x * sin(angle),
        )

    for h, scale in [(0.65, 1), (1.3, 0.96)]:

        def sole(u, v):
            a = tau * u
            return foot(
                scale * (6.8 + sin(2 * a) * 0.25 + cos(a)) * sin(a),
                h + v * 0.62 - 0.65,
                scale * (4.5 + 14.4 * cos(a)),
            )

        surface(44, 1, sole, 0.64)
    oval(*foot(0, 1.08, 4.4), 7, 0.73, 13.8, 0.64, 28)
    loft(
        [
            (1, cx, cz, 5.8, 7),
            (4, cx, cz + 1, 6, 8),
            (10, cx, cz, 5.2, 5),
            (21, cx, cz, 5.9, 6),
        ],
        24,
        12,
    )
    oval(*foot(0, 3.1, 8), 6.6, 3.06, 8.2, 1, 24)
    for i in range(5):
        w = 1.8 - i * 0.18
        x = side * (-5 + 3.55 * i - 0.19 * i * i)
        z = 15.1 - i * i * 0.17
        oval(*foot(x, 2.91 - i * 0.115, z), w, 1.38 - i * 0.12, 2.85 - i * 0.21, 1, 14)
        oval(*foot(x, 4.08 - i * 0.225, z + 0.92), w * 0.65, 0.24, 1.05, 0.91, 10)
    for z in [6, 11.5]:

        def strap(u, v):
            a = (u - 0.5) * pi
            return foot(
                6.88 * sin(a),
                1.3 + (5.88 if z == 6 else 4.99) * cos(a),
                z + 4.1 * (v - 0.5) + side * sin(a),
            )

        surface(20, 3, lambda u, v: strap(1 - u, v), 0.77, False)
        for v in [0, 1]:
            line([strap(i / 20, v) for i in range(21)], 0.26, 0.87)

    # A wrapped dhoti, with the folds gathering at the inner knee.
    def drape(x, y, z, a, t):
        phase = (
            0.57 * y
            + side * 4.9 * sin(a)
            + 2.55 * cos(a)
            + side * 0.035 * (y - 34) * sin(a)
        )
        ridge = sin(phase) + 0.51 * sin(2 * phase + 0.75)
        p = (
            0.6 * sin(7 * a + 0.15 * y)
            + 0.41 * sin(11 * a - 0.08 * y)
            + ridge * (0.65 + 1.12 * cos(a) ** 4)
        )
        p *= min(1, (1 - t) * 4)
        return x + sin(a) * p, y + sin(a * 3 + t * 8) * 0.57, z + cos(a) * p

    loft(
        [
            (14, cx, cz, 5.9, 5.7),
            (18, cx, cz, 7.2, 7),
            (24, cx, cz, 7.7, 8.5),
            (33, cx + side, cz, 8.25, 9.7),
            (42, cx + side, cz + 0.8, 9.4, 10.3),
            (56, cx, cz * 0.6, 9.95, 10.3),
            (69, cx, 0, 8, 9),
        ],
        58,
        72,
        drape,
    )


# Kurta and buttoned jacket with uneven hems.
def kurta(x, y, z, a, t):
    fold = (
        0.78 * sin(10 * a + 0.053 * y)
        + 0.4 * sin(16 * a)
        + 0.67 * sin(0.57 * y + 3 * cos(a) + 2 * sin(a))
    ) * (1 - t)
    return (
        x + fold * sin(a),
        y + (1 - t) * (2.1 * sin(a + 0.4) + 0.52 * sin(7 * a)),
        z + fold * cos(a),
    )


loft(
    [
        (59, 0, 0.4, 24.8, 16),
        (64, 0, 0, 25, 15.8),
        (85, 0, 0, 20.1, 15.1),
        (103, 0, 0, 21.5, 15),
    ],
    72,
    32,
    kurta,
)
oval(0, 60, 0, 24.4, 2, 15.6, 0.66, 44)
jacket = [
    (94, 0, 0, 22, 16.3),
    (105, 0, 0.3, 22.9, 16),
    (121, 0, 0, 22.2, 15.9),
    (137, 0, 0, 23.8, 14.6),
    (147, 0, 0, 21, 12.3),
    (152, 0, 0, 11.7, 10),
    (155, 0, 0, 8, 8),
]


def coat(x, y, z, a, t):
    f = (
        0.37 * sin(14 * a + t * 2)
        + 0.21 * cos(21 * a - t * 3)
        + 0.36 * sin(y * 0.65 + 3 * sin(a))
    )
    return x + sin(a) * f, y + (1 - t) * (0.7 * cos(5 * a) + sin(a)), z + cos(a) * f


loft(jacket, 64, 42, coat)
for x in [-0.65, 0.65]:
    line([(x, y, profile(jacket, y)[3] + 0.3) for y in range(94, 153, 2)], 0.44, 0.86)
for y in range(100, 148, 8):
    oval(0, y, profile(jacket, y)[3] + 0.72, 0.58, 0.62, 0.37, 0.8, 10)
for side in [-1, 1]:
    # Shirt sleeves, cuffs and relaxed fingers.
    def sleeve(x, y, z, a, t):
        f = 0.55 * sin(0.82 * y + 2 * sin(a) + side * cos(a)) + 0.42 * sin(
            a * 6 + t * 5
        )
        return x + sin(a) * f, y + 0.48 * sin(a), z + cos(a) * f

    loft(
        [
            (89, side * 24, 5, 4.9, 5),
            (99, side * 25, 3, 5.3, 6.4),
            (110, side * 23.5, 1, 6.25, 7),
            (133, side * 20, 0, 5.5, 7.7),
            (144, side * 17, 0, 4, 6),
        ],
        32,
        39,
        sleeve,
    )
    loft(
        [
            (87, side * 24, 5.4, 4.7, 5.3),
            (88, side * 24, 5.4, 5.2, 5.6),
            (91, side * 24, 5, 5.4, 5.3),
            (93, side * 24, 5, 4.9, 5),
        ],
        24,
        5,
        tone=0.89,
    )
    loft(
        [
            (78, side * 24.3, 6.3, 2.7, 3.8),
            (81, side * 24.2, 6.1, 4, 5.3),
            (87, side * 24, 5.3, 3.5, 4.3),
            (90, side * 24, 5, 3.4, 4.2),
        ],
        22,
        9,
    )
    for i in range(4):
        z = 10 - 2.4 * i
        line(
            [
                (side * x, y, z + 0.06 * (y - 80))
                for x, y in [
                    (25.3, 83),
                    (26.4, 80),
                    (26.6, 77),
                    (25.8, 74.8 + abs(i - 1) * 0.6),
                    (24.3, 74 + abs(i - 1) * 0.7),
                    (23.8, 74.3 + abs(i - 1) * 0.7),
                ]
            ],
            [1.1, 1.43, 1.31, 1.21, 1, 0.25],
            1,
            10,
        )
    line(
        [
            (side * 23, 85, 8),
            (side * 23, 82, 10),
            (side * 23.1, 79, 11.6),
            (side * 24, 77.4, 11.6),
            (side * 24.3, 77, 11.4),
        ],
        [1.94, 1.76, 1.58, 1.34, 0.51],
        1,
        11,
    )

    # Woven shawl, rolling over each shoulder. Open in front, joined at back.
    def wrap(u, t):
        a = 0.25 + u * (pi - 0.25)
        bottom = (
            95
            + (13 if side < 0 else 3) * sin(a) ** 2
            + (17 if side < 0 else 0) * g(u, 0.23)
            + 1.16 * sin(a * 5)
        )
        y = bottom + (155.6 - bottom) * t
        w, d = profile(
            [
                (94, 32.6, 17.7),
                (110, 31, 17.6),
                (136, 26.3, 16.1),
                (145, 22, 14.5),
                (151, 14.7, 12),
                (156, 9.3, 9.4),
            ],
            y,
        )
        f = (
            0.76 * sin(a * 13 - 2 * t)
            + 0.7 * sin(a * 7 + 1.2 * t)
            + 0.36 * sin(a * 21 + t)
            + 0.21 * sin(y * 0.53 + sin(a))
        ) * (1 - 0.5 * t)
        return side * (w + f) * sin(a), y, (d + f) * cos(a)

    surface(36, 30, lambda u, t: wrap(u if side > 0 else 1 - u, t), 1.08, False)
    for t in [0, 0.026]:
        line([wrap(i / 60, t) for i in range(61)], 0.54 if t == 0 else 0.28, 0.88)
    line([wrap(0, i / 34) for i in range(35)], 0.65, 1.12)
    if side < 0:
        for i in range(23):
            x, y, z = wrap(i / 91, 0)
            line(
                [(x, y, z), (x, y - 1.9, z + 0.16), (x + 0.13, y - 3.1, z + 0.16)],
                [0.31, 0.32, 0.08],
                0.91,
                5,
            )
# The neck, high collar and head. The face is one continuous surface from
# the lower lip to the crown. Relief is in metres along the forward axis.
loft(
    [
        (145, 0, 1, 10, 9),
        (152, 0, 2, 9.2, 8.7),
        (160, 0, 3, 8.4, 8.8),
        (166, 0, 3, 8, 8),
    ],
    40,
    14,
)
for y in [150.8, 153]:
    line(
        [
            (9.6 * sin(a), y - 2 * cos(a), 2 + 9.6 * cos(a))
            for a in [i * tau / 44 for i in range(45)]
        ],
        0.88,
        0.9,
    )
head = [
    (154.6, 0, 7, 0.3, 0.3),
    (155.6, 0, 6.9, 4.1, 4.9),
    (157.7, 0, 5.1, 6.25, 7.45),
    (161.3, 0, 3.25, 7.83, 8.86),
    (166, 0, 2.64, 8.55, 9.65),
    (171, 0, 2.32, 8.69, 9.74),
    (175, 0, 2.12, 8.18, 9.35),
    (178.3, 0, 2.08, 6.81, 8.06),
    (181, 0, 2.1, 4.26, 5.11),
    (181.84, 0, 2.1, 1.84, 2.16),
    (182, 0, 2.1, 0.05, 0.05),
]


def relief(x, y):
    a = abs(x)
    d = 1.26 * g(a - 4.7, 2.43) * g(y - 165.6, 1.87)  # cheekbone
    d += 0.91 * g(a - 5.51, 1.59) * g(y - 160.76, 2.34)
    d -= 1.19 * g(a - 3.4, 2.42) * g(y - 168.82, 1.5)
    d += 1.21 * g(a - 3.2, 2.6) * g(y - 170.2 - 0.32 * sin(a - 2), 1.01)
    d += 0.65 * g(a, 1.7) * g(y - 170.3, 1.1)
    d += 2.14 * g(a, 0.97) * g(y - 166.62, 3.18) + 2.75 * g(a, 1.37) * g(
        y - 164.17, 1.18
    )
    d += 1.16 * g(a - 1.62, 0.73) * g(y - 163.94, 0.67)
    d -= 0.47 * g(a - 1.31, 0.41) * g(y - 163.39, 0.28)
    d += 0.8 * g(a, 3.02) * g(y - 161.85, 1.92)
    d -= 0.55 * g(a - 3.21 + 0.38 * (y - 161), 0.32) * g(y - 161.58, 2.39)
    mouth = y - 160.98 + 0.031 * a * a
    d += 0.47 * g(mouth - 0.36, 0.34) * g(a, 2.75) + 0.54 * g(mouth + 0.52, 0.45) * g(
        a, 2.37
    )
    d -= 0.48 * g(mouth, 0.17) * g(a, 2.94)
    d += 0.91 * g(a, 2.62) * g(y - 157.93, 1.2)
    for k in range(3):
        d -= 0.13 * g(y - 172.06 - 1.16 * k - 0.038 * a * a, 0.16) * g(a, 5)
    return d


def face(x, y, z, a, t):
    return x, y, z + relief(x, y) * max(0, cos(a)) ** 0.6


loft(head, 112, 94, face)


def skin(x, y):
    _, z, w, d = profile(head, y)
    c = sqrt(max(0, 1 - (x / w) ** 2))
    return z + d * c + relief(x, y) * c**0.6


for side in [-1, 1]:
    oval(side * 9, 166.1, 2.5, 1.64, 4.39, 1.85, 0.96, 22, side * 0.44)
    oval(side * 9.42, 166.1, 3.92, 0.84, 2.61, 0.41, 0.52)
    line(
        [
            (
                side * (9.48 + 1.09 * sin(a) + 0.32 * cos(a)),
                166.45 + 3.21 * cos(a),
                3.88 + 0.19 * sin(a),
            )
            for a in [i * tau / 24 for i in range(25)]
        ],
        0.39,
        1.05,
    )
    line(
        [
            (side * 9.18, 164.7, 4.3),
            (side * 9.68, 166.25, 4.5),
            (side * 9.48, 167.7, 4.41),
        ],
        [0.12, 0.34, 0.09],
    )
    x = side * 3.42
    oval(x, 168.41, skin(x, 168.41) + 0.12, 1.58, 0.62, 0.69, 0.83, 20, -side * 0.06)
    oval(x, 168.4, skin(x, 168.41) + 0.76, 0.46, 0.47, 0.15, 0.46)
    for sign in [-1, 1]:
        lid = []
        for i in range(15):
            t = i / 7 - 1
            a = side * (3.43 + 1.73 * t)
            y = 168.36 + sign * 0.54 * (1 - t * t)
            lid.append((a, y, skin(a, y) + 0.68 * (1 - t * t)))
        line(lid, 0.25, 0.94)
    for k in range(2):
        wrinkles = []
        for i in range(16):
            t = i / 15
            a = side * (1.22 + 4.56 * t)
            y = 167.95 - 0.54 * k - 0.68 * sin(t * pi)
            wrinkles.append((a, y, skin(a, y)))
        line(wrinkles, 0.083, 0.98)
    line(
        [
            (side * a, y, skin(a, y))
            for a, y in [
                (1.12, 169.7),
                (2.3, 170.17),
                (3.42, 170.42),
                (4.9, 170.17),
                (6.25, 169.68),
            ]
        ],
        [0.2, 0.36, 0.4, 0.31, 0.09],
        0.77,
    )
line(
    [
        (x, 160.98 - 0.031 * x * x, skin(x, 160.98 - 0.031 * x * x) + 0.26)
        for x in [i * 0.21 for i in range(-14, 15)]
    ],
    0.13,
    0.49,
)

mesh = bpy.data.meshes.new("Cast bronze")
mesh.from_pydata(verts, [], faces)
mesh.update()
for p in mesh.polygons:
    p.use_smooth = True
obj = bpy.data.objects.new("Statesman", mesh)
bpy.context.collection.objects.link(obj)
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
# Bake soft contact shadows into the alloy, including inside the cloth pleats.
tree = BVHTree.FromPolygons(verts, faces)
rays = [
    Vector((cos(i * 2.4) * sqrt(1 - y * y), sin(i * 2.4) * sqrt(1 - y * y), y))
    for i in range(32)
    for y in [(i + 0.5) / 16 - 1]
]
ao = mesh.color_attributes.new(name="Patina", type="BYTE_COLOR", domain="POINT")
normals = [v.normal.copy() for v in mesh.vertices]
for i, v in enumerate(mesh.vertices):
    normal = normals[i]
    origin = v.co + normal * 0.065
    blocked = 0
    for ray in rays:
        weight = normal.dot(ray)
        if weight > 0.02:
            dist = tree.ray_cast(origin, ray, 12)[3]
            if dist is not None:
                blocked += weight * (1 - dist / 12)
    shade = max(0.18, 1 - blocked * 0.109) * tints[i]
    ao.data[i].color = (shade, shade, shade, 1)

# Staggered bronze panels, mottling and pale oxide on the rain streaks.
with TemporaryDirectory() as tmp:
    size = 512
    im = Image.new("RGB", (size, size))
    draw = ImageDraw.Draw(im)
    for j in range(8):
        for i in range(-1, 8):
            x, y = i * 64 + j % 2 * 32, j * 64
            k = random.uniform(0.945, 1.045)
            draw.rectangle(
                (x, y, x + 63, y + 63),
                tuple(int(c * k) for c in (161, 132, 100)),
                outline=(141, 111, 81),
            )
    for s, amount in [(8, 38), (28, 22), (120, 16), (512, 11)]:
        noise = Image.frombytes("L", (s, s), random.randbytes(s * s)).resize(
            im.size, Image.Resampling.BILINEAR
        )
        for y in range(size):
            for x in range(size):
                value = (noise.getpixel((x, y)) / 255 - 0.5) * amount
                r, gc, b = im.getpixel((x, y))
                im.putpixel(
                    (x, y),
                    (int(r + value), int(gc + value * 0.68), int(b + value * 0.46)),
                )
    path = str(Path(tmp) / "Bronze.png")
    im.save(path)
    tex = bpy.data.images.load(path)
    tex.pack()
uv = mesh.uv_layers.new()
for p in mesh.polygons:
    axis = max(range(3), key=lambda k: abs(p.normal[k]))
    for k in p.loop_indices:
        x, y, z = verts[mesh.loops[k].vertex_index]
        uv.data[k].uv = ((y if axis == 0 else x) / 27, (y if axis == 2 else z) / 22)
mat = bpy.data.materials.new("Weathered bronze")
mat.use_nodes = True
nodes = mat.node_tree.nodes
texnode = nodes.new("ShaderNodeTexImage")
texnode.image = tex
bsdf = nodes.get("Principled BSDF")
bsdf.inputs["Metallic"].default_value = 0.2
bsdf.inputs["Roughness"].default_value = 0.64
mat.node_tree.links.new(texnode.outputs[0], bsdf.inputs["Base Color"])
mesh.materials.append(mat)
# Gate and gallery lettering share one sign panel.
with TemporaryDirectory() as tmp:
    board = Image.new("RGB", (1024, 160), "#174140")
    pen = ImageDraw.Draw(board)
    pen.rectangle((6, 6, 1017, 153), outline="#e7b769", width=4)
    pen.rectangle((13, 13, 1010, 146), outline="#e7b769", width=1)
    for x, label, font, size in [
        (233, "एकता स्मारक", "noto/NotoSansDevanagari-Bold", 70),
        (737, "EKTA SMARAK", "liberation/LiberationSans-Bold", 57),
    ]:
        f = ImageFont.truetype("/usr/share/fonts/" + font + ".ttf", size)
        l, t, r, b = f.getbbox(label)
        pen.text((x - (l + r) / 2, 80 - (t + b) / 2), label, "#ffefc9", font=f)
    for i in range(12):
        a = i * pi / 6
        pen.line((470, 80, 470 + 41 * cos(a), 80 + 41 * sin(a)), "#f7b760", 3)
    pen.ellipse((429, 39, 511, 121), outline="#f7b760", width=4)
    path = str(Path(tmp) / "Inscription.png")
    board.save(path)
    image = bpy.data.images.load(path)
    image.pack()
plate = bpy.data.meshes.new("Inscription")
plate.from_pydata(
    [(-6.4, 0, -1), (6.4, 0, -1), (6.4, 0, 1), (-6.4, 0, 1)], [], [(0, 1, 2, 3)]
)
layer = plate.uv_layers.new()
for i, pair in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
    layer.data[i].uv = pair
paint = mat.copy()
paint.name = "Enamel"
paint.node_tree.nodes.get("Image Texture").image = image
plate.materials.append(paint)
sign = bpy.data.objects.new("Inscription", plate)
bpy.context.collection.objects.link(sign)
sign.location = (0, -28, -5)

bpy.ops.export_scene.gltf(
    filepath=str(root / "public/models/ekta.glb"),
    export_format="GLB",
    export_vertex_color="ACTIVE",
    export_yup=True,
)
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        space = area.spaces.active
        space.shading.color_type = "TEXTURE"
        space.region_3d.view_distance = 268
        space.region_3d.view_location = (0, 0, 91)
        space.region_3d.view_rotation = Vector((-65, 250, -4)).to_track_quat("-Z", "Y")
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(
    filepath=str(Path(__file__).with_name("Ekta.blend")), compress=True
)
