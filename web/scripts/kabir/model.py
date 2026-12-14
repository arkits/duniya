"""Blender construction tools. Authoring coordinates are X left, Y up, Z forward in mm."""

from math import pi
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector

WEB = Path(__file__).resolve().parents[2]
TAU = 2 * pi
sides = [(1, "Left"), (-1, "Right")]


def xyz(p):
    return Vector((p[0], -p[2], p[1])) * 0.001


def clamp(x, lo=0, hi=1):
    return min(hi, max(lo, x))


def smooth(x, a, b):
    f = clamp((x - a) / (b - a))
    return f * f * (3 - 2 * f)


def mix(a, b, t):
    return a + (b - a) * t


def signed(x, power):
    return abs(x) ** power * (1 if x >= 0 else -1)


def weights(a, b, f):
    return {a: 1 - f, b: f}


def torso(y):
    if y < 1140:
        return weights("Hips", "Spine", smooth(y, 930, 1140))
    if y < 1260:
        return weights("Spine", "Spine1", smooth(y, 1140, 1260))
    return weights("Spine1", "Spine2", smooth(y, 1260, 1370))


def bone_chain(points, names, parent=None):
    for a, b, name in zip(points, points[1:], names):
        bone = rig.data.edit_bones.new(name)
        bone.head, bone.tail = xyz(a), xyz(b)
        if parent:
            bone.parent = rig.data.edit_bones[parent]
        parent = name


def rigging():
    global rig
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rig = bpy.data.objects.new("Kabir", bpy.data.armatures.new("Fort"))
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bone_chain(
        [
            (0, 960, 0),
            (0, 1080, 7),
            (0, 1200, 4),
            (0, 1300, -7),
            (0, 1480, -22),
            (0, 1580, 0),
            (0, 1745, 4),
        ],
        ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"],
    )
    for s, prefix in sides:
        bone_chain(
            [
                (s * 81, 939, 0),
                (s * 81, 507, 10),
                (s * 81, 80, -19),
                (s * 81, 34, 108),
                (s * 81, 34, 200),
            ],
            [prefix + n for n in ["UpLeg", "Leg", "Foot", "ToeBase"]],
            "Hips",
        )
        bone_chain(
            [
                (s * 52, 1430, -22),
                (s * 184, 1428, -30),
                (s * 468, 1428, -30),
                (s * 713, 1428, -30),
                (s * 787, 1428, -30),
            ],
            [prefix + n for n in ["Shoulder", "Arm", "ForeArm", "Hand"]],
            "Spine2",
        )
        for finger, path in digits.items():
            bone_chain(
                [(s * x, y, z) for x, y, z in path],
                [prefix + "Hand" + finger + str(i) for i in range(1, 4)],
                prefix + "Hand",
            )
    bpy.ops.object.mode_set(mode="OBJECT")
    rig.data.display_type = "STICK"
    rig.select_set(False)


digits = {
    "Thumb": [(730, 1420, -7), (755, 1405, 14), (777, 1394, 30), (797, 1383, 42)],
    "Index": [(793, 1426, 0), (831, 1426, 0), (854, 1426, 0), (878, 1426, 0)],
    "Middle": [(797, 1428, -21), (837, 1428, -21), (865, 1428, -21), (891, 1428, -21)],
    "Ring": [(792, 1427, -42), (829, 1427, -42), (853, 1427, -42), (876, 1427, -42)],
    "Pinky": [(782, 1424, -63), (814, 1424, -63), (833, 1424, -63), (854, 1424, -63)],
}


class Part:
    def __init__(self, name, roughness):
        self.name, self.roughness = "Kabir_" + name, roughness
        self.verts, self.uv, self.bones, self.faces, self.blink = [], [], [], [], {}

    def bristle(self, base, width, tip):
        start = len(self.verts)
        self.verts.extend((xyz(base - width), xyz(base + width), xyz(tip)))
        self.uv.extend([((955 - 352) / 2048, 1 - 1275 / 1536)] * 3)
        self.bones.extend([{"Head": 1}] * 3)
        self.faces.append((start, start + 1, start + 2))

    def grid(self, cols, rows, sample, flip=False):
        """Sample a patch. Each point returns position, sheet pixel, weights and optional blink delta."""
        start = len(self.verts)
        for j in range(rows + 1):
            for i in range(cols + 1):
                k = len(self.verts)
                point, (u, v), group, *delta = sample(i / cols, j / rows)
                if delta:
                    self.blink[k] = xyz(delta[0])
                self.verts.append(xyz(point))
                self.uv.append(((u - 352) / 2048, 1 - v / 1536))
                self.bones.append({group: 1} if isinstance(group, str) else group)
                if i and j:
                    quad = (k - cols - 2, k - cols - 1, k, k - 1)
                    self.faces.append(quad[::-1] if flip else quad)
        return start

    def build(self, atlas):
        if not self.verts:
            return
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.verts, [], self.faces)
        mesh.update()
        mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), dtype=bool))
        if self is strands:
            # Blend the card normals toward the scalp to keep highlights
            # continuous between tufts while retaining the wave relief.
            normals = []
            for v in mesh.vertices:
                radial = v.co - xyz((0, 1655, 0))
                radial.x *= 1.25
                normals.append(v.normal.lerp(radial.normalized(), 0.37).normalized())
            mesh.normals_split_custom_set_from_vertices(normals)
        uv = mesh.uv_layers.new(name="Sheet")
        for loop in mesh.loops:
            uv.data[loop.index].uv = self.uv[loop.vertex_index]
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = rig
        obj.modifiers.new("Pose", "ARMATURE").object = rig
        groups = {}
        for i, influences in enumerate(self.bones):
            for name, value in influences.items():
                if value < 1e-5:
                    continue
                if name not in groups:
                    assert name in rig.data.bones, name
                    groups[name] = obj.vertex_groups.new(name=name)
                groups[name].add([i], value, "REPLACE")
        if self.blink:
            obj.shape_key_add(name="Basis")
            key = obj.shape_key_add(name="blink")
            key.value = 0
            for i, delta in self.blink.items():
                key.data[i].co += delta
        mat = bpy.data.materials.new(self.name)
        mat.use_nodes = True
        tree = mat.node_tree
        shader = tree.nodes.get("Principled BSDF")
        shader.inputs["Roughness"].default_value = self.roughness
        tex = tree.nodes.new("ShaderNodeTexImage")
        tex.image, tex.location = atlas, (-550, 280)
        tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
        if self is strands:
            clip = tree.nodes.new("ShaderNodeMath")
            clip.operation = "GREATER_THAN"
            clip.inputs[1].default_value = 0.32
            tree.links.new(tex.outputs["Alpha"], clip.inputs[0])
            tree.links.new(clip.outputs[0], shader.inputs["Alpha"])
        mesh.materials.append(mat)
        print(self.name, sum(len(f) - 2 for f in self.faces), "triangles")


skin, hair, cloth, denim, gear, strands = parts = [
    Part(*pair)
    for pair in [
        ("Skin", 0.69),
        ("Hair", 0.76),
        ("Cloth", 0.91),
        ("Denim", 0.87),
        ("Leather", 0.65),
        ("Strands", 0.78),
    ]
]


def bake_profile(sheet):
    """Unwrap the temple, jaw and throat in their own areas of the atlas."""
    rng = np.random.default_rng(109)

    def ramp(x, a, b):
        f = np.clip((x - a) / (b - a), 0, 1)
        return f * f * (3 - 2 * f)

    def blend(a, b, t):
        return a + (b - a) * t[..., None]

    y, x = np.mgrid[212:700, -401:402]
    d = abs(x)
    # Use the front portrait until the outer orbital rim. Build out the
    # cheek and the beard independently of the foreshortened front view.
    front = sheet[y, 2166 + np.clip(x, -135, 135), :3]
    noise = rng.normal(0, 1, x.shape)
    stubble = rng.random(x.shape)
    # Short diagonal strokes at the base of the geometric stubble.
    stubble = np.maximum(stubble, 0.82 * np.roll(stubble, 1, axis=0))
    stubble = np.where(
        x > 0,
        np.maximum(stubble, 0.75 * np.roll(stubble, (1, 1), (0, 1))),
        np.maximum(stubble, 0.75 * np.roll(stubble, (1, -1), (0, 1))),
    )
    warm = np.array([0.615, 0.391, 0.286])
    side = warm * (1 + 0.045 * noise + 0.045 * np.sin(y * 0.061 + x * 0.024))[..., None]
    beard = ramp(
        y + noise * 4, 522 - 27 * ramp(d, 111, 195), 601 - 38 * ramp(d, 111, 195)
    )
    beard *= 1 - ramp(d, 204, 275)
    beard *= 1 - 0.28 * ramp(y, 604, 686) * ramp(d, 141, 220)
    beard = np.maximum(
        beard,
        ramp(y, 475, 524)
        * (1 - ramp(y, 518, 592))
        * np.exp(-(((d - 174) / 25) ** 2))
        * 0.52,
    )
    beard = np.clip(beard * (0.14 + 0.62 * stubble), 0, 1)
    side = blend(side, np.array([0.123, 0.086, 0.067]), beard)
    side *= 1 - 0.24 * ramp(d, 209, 268)[..., None]
    image = blend(
        front, side, ramp(d, 96 - 42 * ramp(y, 558, 665), 146 - 65 * ramp(y, 575, 669))
    )
    image *= 1 - 0.33 * (ramp(y, 599, 679) * ramp(d, 49, 125))[..., None]
    # Treat the scalp under the locks as short dark roots. Feather into
    # stubble at the temples, leaving a curved opening for the ear.
    line = 306 - 12 * np.sin(x * 0.036) + 72 * ramp(d, 89, 153) + 58 * ramp(d, 132, 177)
    line += 36 * np.exp(-(((d - 169) / 21) ** 2)) + 131 * ramp(d, 208, 290)
    roots = 1 - ramp(y + 5.7 * noise, line - 19, line + 18)
    root = np.array([0.089, 0.068, 0.06]) * (1 + 0.21 * noise[..., None])
    sheet[212:700, 1595:2398, :3] = blend(image, root, roots)

    y, x = np.mgrid[755:933, 1700:1840]
    q, h = (x - 1770) / 48, (842 - y) / 73
    r = np.hypot(q, h)
    shade = (
        1.07
        + 0.195 * np.exp(-(((r - 0.85) / 0.092) ** 2))
        - 0.27 * np.exp(-(((r - 0.64) / 0.104) ** 2))
        - 0.61 * np.exp(-(((q - 0.24) / 0.39) ** 2) - ((h + 0.04) / 0.33) ** 2)
        + 0.39
        * np.exp(-(((q + 0.26 - 0.35 * h) / 0.155) ** 2) - ((h - 0.07) / 0.53) ** 2)
        + 0.23 * np.exp(-(((h - 0.39 - 0.24 * q) / 0.112) ** 2) - (q / 0.52) ** 2)
        + 0.036 * rng.normal(size=x.shape)
    )
    sheet[755:933, 1700:1840, :3] = np.array([0.69, 0.425, 0.299]) * shade[..., None]
    y, x = np.mgrid[1320:1520, 820:1144]
    t = (1504 - y) / 165
    a = abs((x - 982) / 294 * TAU)
    shade = (
        0.91
        - 0.15 * ramp(t, 0.23, 0.61)
        - 0.48 * ramp(t + 0.115 * np.cos(a), 0.48, 0.75)
        + 0.06 * np.exp(-(((a - 0.3 - 1.1 * t) / 0.21) ** 2))
        - 0.13 * np.exp(-(((t - 0.27) / 0.09) ** 2) - (a / 0.3) ** 2)
        + 0.05 * rng.normal(size=x.shape)
    )
    sheet[1320:1520, 820:1144, :3] = warm * shade[..., None]


def bake_sheet():
    bpy.context.scene.unit_settings.system = "METRIC"
    # Reproject the project's turnaround into one shared, packed game material atlas.
    source = bpy.data.images.load(
        str(next((WEB / "docs/mocks").glob("*9t7nt69*.jpeg")))
    )
    source.colorspace_settings.name = "Non-Color"
    w, h = source.size
    if (w, h) != (2720, 1530):
        raise ValueError("Expected the 2720 x 1530 Kabir turnaround")
    data = np.empty(w * h * 4, np.float32)
    source.pixels.foreach_get(data)
    sheet = data.reshape(h, w, 4)[::-1].copy()
    # Remove directional illumination from the portrait before applying scene lighting.
    v, u = np.mgrid[0:h, 0:w]
    face = (u > 1980) & (u < 2350) & (v > 290) & (v < 755)
    exposure = 1.075 + 0.24 * np.tanh((2168 - u) / 57)
    exposure += 0.43 * np.exp(
        -(((v - 445) / 21) ** 2) - ((abs(u - 2167) - 64) / 43) ** 2
    )
    exposure += 0.17 * np.exp(-(((v - 635) / 49) ** 2)) + 0.09 * np.exp(
        -(((v - 582) / 52) ** 2)
    )
    sheet[face, :3] *= exposure[face, None]

    # The strap and pouch are separate geometry. Sample clean fabric under them.
    def patch(mask, x, y):
        sheet[mask] = sheet[y[mask].astype(int), x[mask].astype(int)]

    patch(
        (u > 1200)
        & (u < 1490)
        & (v > 420)
        & (v < 781)
        & (abs(u - (1463 - 0.81 * (v - 415))) < 23),
        2704 - u,
        v,
    )
    patch(
        (u > 493)
        & (u < 735)
        & (v > 414)
        & (v < 780)
        & (
            (abs(u - 505 - 0.31 * (v - 425)) < 19)
            | ((v > 540) & (v < 746) & (abs(u - 619) < 99))
        ),
        550 + abs(u - 605) % 100,
        482 + (v % 55),
    )
    # Lay in an uninterrupted indigo centre panel below the yoke. Blend the
    # folds out toward the side seams and bottom band.
    field = (u >= 472) & (u <= 731) & (v >= 485) & (v <= 791)
    xi = (566 + ((u[field] - 472) * 0.49)).astype(int)
    yi = (510 + 16 * np.sin((v[field] - 480) * 0.023 + u[field] * 0.014)).astype(int)
    base = sheet[yi, xi, :3]
    shade = (
        1
        + 0.08 * np.sin(u[field] * 0.07 + v[field] * 0.024)
        + 0.07 * np.sin(v[field] * 0.074)
    )
    sheet[field, :3] = base * shade[:, None]
    # Balance the value of the darker rear view and of the raw denim.
    sheet[378:1390, 374:815, :3] *= 1.38
    sheet[865:1357, 1212:1516, :3] *= 1.22
    sheet[408:850, 1207:1519, :3] *= 1.1
    sheet[390:856, 1135:1590, 2] *= 1.1
    # Rooted tufts and sparse flyaways share one RGBA atlas with the
    # opaque body. Taper individual fibres at different lengths.
    rng = np.random.default_rng(17)
    t, x = np.mgrid[0:256, 0:128]
    t = t / 255
    for start, count in [(940, 91), (1068, 27)]:
        coverage = np.zeros_like(t)
        shade = np.zeros_like(t)
        for _ in range(count):
            offset = np.clip(rng.normal(0, 22), -51, 51)
            phase = rng.uniform(0, 2 * pi)
            reach = rng.uniform(0.67, 1.04) - 0.12 * abs(offset) / 51
            flow = 64 + offset * (0.64 + 0.32 * np.sin(pi * t))
            flow += rng.uniform(-17, 17) * t**2 + 3 * np.sin(6 * t + phase)
            radius = rng.uniform(0.72, 1.68) * np.clip((reach - t) * 6, 0, 1)
            a = np.clip(radius + 0.48 - abs(x - flow), 0, 1) * (t < reach)
            tone = rng.uniform(11, 56) * (0.43 + 0.68 * np.sin(pi * t) ** 0.74)
            shade = np.where(a > coverage, tone, shade)
            coverage = np.maximum(coverage, a)
        sheet[1000:1256, start : start + 128, :3] = (
            shade[..., None] * np.array([1, 0.94, 0.89]) / 255
        )
        sheet[1000:1256, start : start + 128, 3] = coverage * np.clip(t * 14, 0, 1)
    # Straighten a strip of leather from the shoulder pad for both sides.
    y0, x0 = np.mgrid[0:224, 0:84]
    sheet[988:1212, 832:916, :3] = sheet[
        714 + y0 // 4 + x0 // 6, 2392 + x0 // 2 - y0 // 11, :3
    ] * np.array([0.82, 0.77, 0.74])
    sheet[988:1212, 832:916, :3] *= (
        0.79 + 0.39 * np.exp(-(((abs(x0 - 41) - 32) / 1.6) ** 2))
    )[:, :, None]
    sheet[1260:1290, 940:970, :3] = [0.06, 0.045, 0.04]
    # Continue each side of the yoke up to its own shoulder seam.
    # Sampling across the neck of the turnaround would bake skin onto cloth.
    y, x = np.mgrid[374:507, 466:739]
    field = sheet[493 + (y % 41), 558 + (x - 466) % 103, :3].copy()
    sheet[374:485, 466:739, :3] = field[:111] * (
        1 + 0.16 * np.sin(x[:111, :, None] * 0.055)
    )
    sheet[473:475, 466:739, :3] *= 1.24
    sheet[478:480, 466:739, :3] *= 0.69
    y, x = np.mgrid[390:507, 1212:1481]
    field = sheet[798 + (y % 99), 1889 + (x % 85), :3].copy()
    field *= (
        0.96
        + 0.07 * np.sin(x[:, :, None] * 0.16)
        + 0.032 * np.cos(3 * x[:, :, None] - y[:, :, None])
    )
    sheet[390:507, 1212:1481, :3] = field
    sheet[493:495, 1212:1481, :3] *= 0.72

    # Match the two outer edges under the sleeve with a continuous
    # olive-to-indigo transition at the shoulder.
    for s in (-1, 1):
        y, x = np.mgrid[0:103, 0:123]
        colour = sheet[790 + y, 1890 + ((x + 3 * y // 7) % 81), :3]
        back = sheet[388 + y, 602 - s * x, :3]
        front = sheet[413 + y, 1354 + s * x, :3]
        shade = np.clip((x - 56) / 60, 0, 1)[..., None]
        edge = colour * 0.53 + back * 0.47
        sheet[388 + y, 602 - s * x, :3] = back * (1 - shade) + shade * edge
        sheet[413 + y, 1354 + s * x, :3] = front * (1 - shade) + shade * edge
    # Unroll both sleeve panels into a shared swatch. Keep contrast at
    # the cuff, with a gradual colour change around the shoulder seam.
    y, x = np.mgrid[400:806, 835:1152]
    a = (x - 848) * pi / 145 - pi / 2
    f = (y - 410) / 382
    fore = sheet[
        (483 + 196 * f).astype(int), (1508 + 22 * f + 23 * np.sin(a)).astype(int), :3
    ]
    rear = sheet[
        (476 + 216 * f).astype(int), (741 + 46 * f + 19 * np.sin(a)).astype(int), :3
    ]
    blend = np.clip(0.5 - 0.89 * np.cos(a), 0, 1)[..., None]
    pigment = fore * (1 - blend) + rear * blend
    pigment *= (
        1 + 0.046 * rng.normal(size=x.shape) + 0.035 * np.sin(3.01 * y + 0.63 * x)
    )[..., None]
    sheet[400:806, 835:1152, :3] = pigment

    # Separate the tee from the open jacket. The strap on the original
    # turnaround crosses the print just below the scoop.
    y, x = np.mgrid[943:1307, 1530:1642]
    y = y - 487
    pigment = sheet[y, 1334 + np.clip(x - 1585, -29, 23), :3].copy()
    jersey = sheet[843 + np.minimum((y - 456) // 2, 60), 2164 + x - 1585, :3]
    fade = np.clip((y - 512) / 47, 0, 1)[..., None]
    sheet[943:1307, 1530:1642, :3] = pigment * fade + jersey * (1 - fade)
    bake_profile(sheet)
    # Retain only the sampled islands plus a margin for the lower mip levels.
    used = np.zeros((h, w), dtype=bool)
    for part in parts:
        uv = np.array(part.uv) * [2048, -1536] + [352, 1536]
        faces = uv[
            np.array(
                [(*face, face[0]) if len(face) == 3 else face for face in part.faces]
            )
        ]
        for (x0, y0), (x1, y1) in zip(
            faces.min(axis=1).astype(int), faces.max(axis=1).astype(int)
        ):
            used[max(0, y0 - 10) : y1 + 11, max(0, x0 - 10) : x1 + 11] = True
    sheet[~used, :3] = 0.14
    atlas = bpy.data.images.new("Fort District", width=2048, height=1536, alpha=True)
    atlas.colorspace_settings.name = "Non-Color"
    pixels = np.ascontiguousarray(
        np.pad(sheet[:, 352:2400], ((0, 1536 - h), (0, 0), (0, 0)))[::-1]
    ).ravel()
    atlas.pixels.foreach_set(pixels)
    with TemporaryDirectory() as tmp:
        atlas.filepath_raw = str(Path(tmp) / "Fort.png")
        atlas.file_format = "PNG"
        atlas.save()
        packed = bpy.data.images.load(atlas.filepath_raw)
        packed.pack()
        packed.filepath = "//Fort.png"
    bpy.data.images.remove(atlas)
    bpy.data.images.remove(source)
    return packed


def export():
    atlas = bake_sheet()
    for part in parts:
        part.build(atlas)
    bpy.context.view_layer.update()
    # Opening the source file should show a textured front view in the viewport.
    from mathutils import Quaternion

    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.shading.color_type = "TEXTURE"
                space.overlay.show_overlays = False
                view = space.region_3d
                view.view_rotation = Quaternion((1, 0, 0), pi / 2)
                view.view_location = (0, 0, 0.91)
                view.view_distance = 3.1
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(
        filepath=str(WEB / "scripts/kabir/Kabir.blend"), compress=True
    )
    bpy.ops.export_scene.gltf(
        filepath=str(WEB / "public/kabir.glb"),
        export_format="GLB",
        export_animations=False,
        export_morph_normal=False,
        export_image_format="AUTO",
    )
