"""blender -b -t 4 --python web/scripts/petrol.py
Needs Pillow with libraqm, Liberation Sans Bold and Noto Sans Devanagari Bold.
One texture and draw per station. Local +Z in the game faces the street.
"""

from math import cos, sin, pi
from pathlib import Path
from tempfile import TemporaryDirectory
import random
import bpy
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFont

out = Path(__file__).resolve().parents[1] / "public/models/bhar-lo.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
blue, navy, gold = "#0064ac", "#092e59", "#ffbf08"
milk, silver, black, red = "#f8f6e9", "#aeb9b9", "#222933", "#de3021"
green, glass, teal = "#008360", "#213d50", "#457381"
atlas = Image.new("RGB", (1024, 1024), milk)
draw = ImageDraw.Draw(atlas)
uv = {}
for i, color in enumerate(
    [
        blue,
        navy,
        gold,
        milk,
        silver,
        black,
        red,
        green,
        glass,
        teal,
        "#7e807e",
        "#d0cec2",
        "#403630",
        "#18181b",
        "#fafcff",
    ]
):
    x = 64 * i
    draw.rectangle((x, 960, x + 63, 1023), color)
    uv[color] = (x + 32, 992, 0, 0)


def panel(name, x, y, w, h, bg):
    draw.rectangle((x, y, x + w - 1, y + h - 1), bg)
    uv[name] = (x + 3, y + 3, w - 6, h - 6)


def label(txt, x, y, w, h, color=milk, hindi=False):
    face = "noto/NotoSansDevanagari-Bold" if hindi else "liberation/LiberationSans-Bold"
    font = ImageFont.truetype("/usr/share/fonts/" + face + ".ttf", 90)
    l, t, r, b = font.getbbox(txt)
    font = font.font_variant(size=int(90 * min(w / (r - l), h / (b - t))))
    l, t, r, b = font.getbbox(txt)
    draw.text((x - (l + r) / 2, y - (t + b) / 2), txt, font=font, fill=color)


# A drop with a smiling gauge needle and a pair of speed lines.
panel("mark", 0, 0, 256, 256, blue)
draw.ellipse((14, 14, 242, 242), fill=gold)
draw.polygon([(136, 32), (187, 128), (76, 128)], fill=navy)
draw.ellipse((71, 90, 191, 210), fill=navy)
draw.arc((88, 100, 171, 182), 18, 155, fill=milk, width=11)
draw.polygon([(142, 168), (188, 125), (164, 169)], fill=milk)
for y in [104, 128]:
    draw.polygon([(27, y), (110, y), (101, y + 12), (42, y + 12)], fill=gold)
panel("en", 256, 0, 768, 112, blue)
label("Bhar Lo Petroleum", 640, 56, 728, 80)
panel("hi", 256, 112, 768, 112, blue)
label("भर लो पेट्रोलियम", 640, 168, 700, 90, hindi=True)
panel("board", 0, 256, 320, 432, navy)
label("BHAR LO", 160, 300, 275, 55, gold)
label("PETROLEUM", 160, 356, 270, 34)
for y, fuel, price, col in [
    (400, "PETROL", "104.21", green),
    (502, "DIESEL", "92.15", blue),
]:
    draw.rectangle((0, y, 319, y + 94), col)
    label(fuel, 70, y + 46, 112, 34)
    label(price, 221, y + 46, 148, 48)
label("24 HOURS", 160, 641, 256, 36)
panel("store", 320, 224, 704, 112, gold)
label("CHAI  &  CHIPS", 672, 280, 618, 72, navy)
for i, (txt, bg) in enumerate([("PETROL", green), ("DIESEL", blue)]):
    panel(txt, 320 + 352 * i, 336, 352, 96, bg)
    label(txt, 496 + 352 * i, 384, 310, 62)
panel("meter", 320, 432, 256, 192, milk)
for i, (txt, value) in enumerate(
    [("Rs.", "500.00"), ("LITRES", "4.80"), ("Rs./L", "104.21")]
):
    y = 460 + 65 * i
    draw.rectangle((406, y - 22, 565, y + 21), "#c2d4b7")
    label(txt, 362, y, 65, 21, black)
    label(value, 491, y, 130, 31, black)
panel("air", 576, 432, 448, 96, blue)
label("FREE AIR", 800, 480, 392, 63)
panel("stop", 576, 528, 448, 96, red)
label("NO SMOKING", 800, 576, 394, 62)
panel("slogan", 320, 624, 704, 96, gold)
label("FULL FOR SURE!", 672, 672, 634, 63, navy)
for i in range(4):
    panel(str(i + 1), 320 + 80 * i, 720, 80, 80, navy)
    label(str(i + 1), 360 + 80 * i, 760, 55, 58)
# Staggered concrete pavers and patches of tyre grime.
panel("stone", 0, 688, 272, 272, "#85827c")
rng = random.Random(9)
for j in range(16):
    for i in range(-(j % 2), 8):
        x, y = i * 34 + 17 * (j % 2), 688 + j * 17
        k = rng.randrange(151, 179)
        draw.rectangle((max(0, x), y, min(x + 32, 271), y + 15), (k, k - 3, k - 9))
for _ in range(4600):
    x, y = rng.randrange(272), rng.randrange(688, 960)
    draw.point((x, y), tuple(int(v * 0.86) for v in atlas.getpixel((x, y))))

material = bpy.data.materials.new("Bhar Lo enamel")
material.use_nodes = True
material.use_backface_culling = True
nodes = material.node_tree.nodes
tex = nodes.new("ShaderNodeTexImage")
with TemporaryDirectory() as tmp:
    path = str(Path(tmp) / "pumps.png")
    atlas.save(path)
    tex.image = bpy.data.images.load(path)
    tex.image.pack()
bsdf = nodes.get("Principled BSDF")
material.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 0.68

verts, faces, colors = [], [], []


def face(points, color):
    faces.append(tuple(range(len(verts), len(verts) + len(points))))
    # Work in (right, up, towards the road), then convert to Blender.
    verts.extend((x, -z, y) for x, y, z in points)
    colors.append(color)


def box(x, y, z, w, h, d, color, front=None):
    a, b, c = w / 2, h / 2, d / 2
    pts = [
        (x + i * a, y + j * b, z + k * c)
        for k in (1, -1)
        for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    ]
    for idx in [
        (0, 1, 2, 3),
        (5, 4, 7, 6),
        (1, 5, 6, 2),
        (4, 0, 3, 7),
        (3, 2, 6, 7),
        (4, 5, 1, 0),
    ]:
        face([pts[i] for i in idx], front if front and idx[0] == 0 else color)


def sign(x, y, z, w, h, color, angle=0):
    face(
        [
            (x + u * w * cos(angle) / 2, y + v * h / 2, z - u * w * sin(angle) / 2)
            for u, v in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        ],
        color,
    )


def tube(path, radius, color, n=8):
    path = list(map(Vector, path))
    rings = []
    for i, p in enumerate(path):
        axis = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        across = (
            (Vector((1, 0, 0)) if abs(axis.x) < 0.94 else Vector((0, 0, 1)))
            .cross(axis)
            .normalized()
        )
        up = axis.cross(across)
        rings.append(
            [
                p + radius * (across * cos(2 * pi * j / n) + up * sin(2 * pi * j / n))
                for j in range(n)
            ]
        )
    face(rings[0][::-1], color)
    face(rings[-1], color)
    for a, b in zip(rings, rings[1:]):
        for j in range(n):
            face([a[j - 1], a[j], b[j], b[j - 1]], color)


def column(x, z, low, high, r, c):
    tube([(x, low, z), (x, high, z)], r, c, 12)


def fascia(y, w, d, h, color):
    rim = []
    for i in range(4):
        for j in range(5):
            t = (i + j / 4) * pi / 2
            rim.append(
                (
                    (1 if i in [0, 3] else -1) * (w / 2 - 0.8) + 0.8 * cos(t),
                    1.5 + (1 if i < 2 else -1) * (d / 2 - 0.8) + 0.8 * sin(t),
                )
            )
    bottom, top = [[(x, v, z) for x, z in rim] for v in (y, y + h)]
    face(bottom, color)
    face(top[::-1], color)
    for j in range(len(rim)):
        face([bottom[j], bottom[j - 1], top[j - 1], top[j]], color)


def pump(x, z, index):
    # Double-sided dispenser with LCDs, nozzle boots and hanging rubber hoses.
    box(x, 0.36, z, 0.62, 0.28, 1.12, navy)
    box(x, 0.86, z, 0.52, 0.84, 1, blue)
    box(x, 1.53, z, 0.65, 0.65, 1.1, milk)
    box(x, 1.93, z, 0.7, 0.16, 1.18, gold)
    for side in (-1, 1):
        yaw = side * pi / 2
        sign(x + side * 0.33, 1.55, z, 0.67, 0.48, "meter", yaw)
        sign(x + side * 0.263, 0.86, z, 0.54, 0.54, "mark", yaw)
        for t, col in [(-1, green), (1, blue)]:
            a = x + side * 0.2
            tube(
                [
                    (a, 1.72, z + t * 0.53),
                    (a, 1.64, z + t * 0.73),
                    (a, 0.66, z + t * 0.94),
                    (a, 0.39, z + t * 0.82),
                    (a, 0.38, z + t * 0.63),
                    (a, 0.54, z + t * 0.55),
                    (a, 1.04, z + t * 0.55),
                ],
                0.024,
                black,
                6,
            )
            box(a, 1.14, z + t * 0.535, 0.1, 0.3, 0.11, col)
            box(a, 1.27, z + t * 0.526, 0.12, 0.06, 0.16, black)
    box(x, 2.15, z, 0.46, 0.46, 0.12, navy, str(index))
    sign(x, 2.15, z - 0.062, 0.45, 0.45, str(index), pi)


def wreck(x, z, index):
    # Blackened ribs around an empty meter case, a scorched top and a torn hose.
    box(x, 0.36, z, 0.62, 0.28, 1.12, black)
    box(x, 0.86, z, 0.52, 0.84, 1, "#403630")
    box(x, 1.52, z, 0.43, 0.62, 0.97, "#18181b")
    for side in [-1, 1]:
        box(x, 1.54, z + side * 0.51, 0.65, 0.67, 0.09, black)
        tube(
            [
                (x + side * 0.26, 1.7, z - 0.4),
                (x + side * 0.32, 1.32, z),
                (x + side * 0.31, 1.77, z + 0.32),
            ],
            0.025,
            "#7e807e",
            6,
        )
    box(x, 1.88, z, 0.7, 0.13, 1.18, "#403630")
    side = 1 if index % 2 else -1
    tube(
        [
            (x, 1.48, z + side * 0.54),
            (x, 1.17, z + side * 0.82),
            (x + 0.28, 0.26, z + side * 1.03),
        ],
        0.037,
        black,
        6,
    )


def station(fine, burnt):
    box(0, -0.24, 0, 28, 0.48, 20, "#7e807e")
    if fine:
        for x in range(-14, 14, 4):
            for z in range(-10, 10, 4):
                face(
                    [
                        (x, 0.004, z + 4),
                        (x + 4, 0.004, z + 4),
                        (x + 4, 0.004, z),
                        (x, 0.004, z),
                    ],
                    "stone",
                )
        for x in [-7, -2, 2, 7]:
            box(x, 0.011, 1.5, 0.09, 0.01, 9, milk)
        for x in [-9, 0, 9]:
            box(x, 0.012, 7.5, 0.17, 0.01, 1.5, gold)
            face([(x - 0.54, 0.018, 7), (x + 0.54, 0.018, 7), (x, 0.018, 6)], gold)
    # Rounded blue fascia and continuous yellow lip.
    fascia(4.93, 19.6, 10.6, 0.17, milk)
    fascia(5.1, 20, 11, 0.23, gold)
    fascia(5.33, 20, 11, 1.12, blue)
    fascia(6.45, 20.05, 11.05, 0.09, silver)
    for side in [1, -1]:
        angle = 0 if side == 1 else pi
        z = 1.5 + side * 5.51
        sign(-side * 4.75, 5.89, z, 7.3, 1.08, "hi", angle)
        sign(0, 5.89, z, 1.12, 1.12, "mark", angle)
        sign(side * 4.75, 5.89, z, 7.3, 1.08, "en", angle)
        sign(10.01 * side, 5.89, 1.5, 7.3, 1.08, "en", side * pi / 2)
    for i, x in enumerate([-4.5, 4.5]):
        box(x, 0.09, 1.5, 1.5, 0.18, 6, black)
        box(x, 0.21, 1.5, 1.46, 0.06, 5.96, "#d0cec2")
        box(x, 2.56, 1.5, 0.72, 4.76, 0.72, milk)
        box(x, 1, 1.5, 0.8, 1.6, 0.8, black if burnt else blue)
        box(x, 4.77, 1.5, 1.1, 0.36, 1.1, silver)
        for k, z in enumerate([3.05, -0.05]):
            if burnt:
                wreck(x, z, 1 + 2 * i + k)
            elif fine:
                pump(x, z, 1 + 2 * i + k)
            else:
                box(x, 1, z, 0.65, 1.7, 1.1, blue)
        if not fine:
            continue
        for side in [-1, 1]:
            sign(x + 0.365 * side, 2.4, 1.5, 0.66, 0.19, "stop", side * pi / 2)
            box(x + side * 0.73, 0.107, 1.5, 0.065, 0.12, 5.92, gold)
            for k in range(6):
                box(x + side * 0.74, 0.107, -1.2 + k, 0.07, 0.125, 0.5, black)
            v = 1.5 + side * 2.83
            tube(
                [
                    (x - 0.51, 0.2, v),
                    (x - 0.51, 0.78, v),
                    (x - 0.39, 0.92, v),
                    (x + 0.39, 0.92, v),
                    (x + 0.51, 0.78, v),
                    (x + 0.51, 0.2, v),
                ],
                0.055,
                gold,
            )
            for a in [-0.5, 0.5]:
                box(x + a, 4.59, v, 0.035, 0.72, 0.035, black)
            box(x, 4.04, v, 2.06, 0.54, 0.12, navy)
            for j, fuel in enumerate(["PETROL", "DIESEL"]):
                sign(
                    x + (j - 0.5) * side,
                    4.04,
                    v + 0.065 * side,
                    0.99,
                    0.48,
                    fuel,
                    0 if side == 1 else pi,
                )
        column(x + 0.55, 1.5, 0.24, 0.9, 0.128, red)
        column(x + 0.55, 1.5, 0.62, 0.73, 0.13, milk)
        column(x + 0.55, 1.5, 0.9, 1, 0.055, black)
        box(x + 0.55, 1.02, 1.5, 0.22, 0.045, 0.06, black)
    if fine:
        for x in [-8, -2, 2, 8]:
            for z in [-2, 1.5, 5]:
                box(x, 4.91, z, 0.92, 0.09, 0.45, silver)
                box(x, 4.858, z, 0.81, 0.025, 0.36, "#fafcff")
    # Roadside price pylon.
    x, z = -12, 7.6
    box(x, 0.18, z, 2.7, 0.36, 1.24, navy)
    box(x, 2, z, 1.58, 3.6, 0.56, silver)
    box(x, 5.42, z, 2.46, 5.52, 0.68, gold)
    box(x, 5.42, z, 2.28, 5.42, 0.73, blue)
    for side in [-1, 1]:
        a = 0 if side == 1 else pi
        sign(x, 7, z + 0.37 * side, 2.19, 2.19, "mark", a)
        sign(x, 4.3, z + 0.37 * side, 2.25, 3.04, "board", a)
    # Rear shop with a double glass door, snack shelves and air compressor.
    box(0, 1.66, -8.25, 11, 3.32, 3.5, "#d0cec2")
    box(0, 3.33, -8.25, 11.5, 0.68, 3.96, blue)
    box(0, 3.36, -6.23, 6, 0.82, 0.18, gold, "store")
    box(0, 2.94, -6.36, 11.5, 0.08, 0.92, milk)
    box(0, 1.32, -6.48, 10, 2.54, 0.1, glass)
    if fine:
        box(0, 0.28, -6.39, 10.9, 0.48, 0.22, blue)
        for x in [-5, -3, -1, 1, 3, 5]:
            box(x, 1.47, -6.38, 0.095, 2.9, 0.17, silver)
        for x in [-4, -2, 2, 4]:
            box(x, 1.56, -6.41, 1.86, 1.83, 0.11, teal)
            box(x, 1.63, -6.34, 1.88, 0.12, 0.045, gold)
        box(0, 1.29, -6.32, 1.8, 2.58, 0.16, glass)
        box(0, 1.29, -6.22, 0.05, 2.58, 0.06, silver)
        for x in [-0.15, 0.15]:
            box(x, 1.21, -6.18, 0.04, 0.5, 0.04, gold)
        box(3, 1.14, -6.27, 3.45, 0.48, 0.08, navy, "slogan")
        for k in range(2):
            box(-3, 1.03 + k * 0.72, -6.3, 3.83, 0.066, 0.12, black)
            for j in range(16):
                box(
                    -4.76 + j * 0.235,
                    1.24 + k * 0.72,
                    -6.31,
                    0.15,
                    0.36,
                    0.09,
                    [gold, green, red, milk][j // 3 % 4],
                )
    box(9, 0.12, -8, 3, 0.24, 2, navy)
    box(9, 1, -8, 0.78, 1.6, 0.7, blue)
    box(9, 1.6, -8, 0.83, 0.44, 0.78, milk, "meter")
    box(9, 1.84, -8, 0.15, 0.13, 0.1, navy)
    box(9, 2.1, -8, 1.94, 0.5, 0.14, blue, "air")
    if fine:
        tube(
            [
                (9.38, 1.3, -8),
                (9.8, 1.1, -8),
                (10, 0.38, -8),
                (9.6, 0.32, -8),
                (9.4, 1, -8),
            ],
            0.04,
            black,
        )


for name in ["Forecourt", "Distant", "Burnt"]:
    station(name != "Distant", name == "Burnt")
    mesh = bpy.data.meshes.new("Bhar Lo Petroleum")
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(material)
    layer = mesh.uv_layers.new()
    for polygon, col in zip(mesh.polygons, colors):
        x, y, w, h = uv[col]
        for i, index in enumerate(polygon.loop_indices):
            layer.data[index].uv = (
                (x + w * (i in [1, 2])) / 1024,
                1 - (y + h * (i < 2)) / 1024,
            )
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    verts.clear()
    faces.clear()
    colors.clear()

bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", export_yup=True)


# Keep both levels editable in the source file without drawing them on top
# of one another in the viewport. The packed atlas travels with the blend.
for name in ["Distant", "Burnt"]:
    variant = bpy.data.objects[name]
    variant.hide_set(True)
    variant.hide_render = True
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        space = area.spaces.active
        space.shading.color_type = "TEXTURE"
        space.region_3d.view_distance = 36
        space.region_3d.view_location = (0, 0, 3)
        space.region_3d.view_rotation = Vector((-10, 32, -7)).to_track_quat("-Z", "Y")
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(
    filepath=str(Path(__file__).with_name("Bhar-Lo.blend")), compress=True
)
