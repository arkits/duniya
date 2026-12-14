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
        elif self in (cloth, denim, gear, skin):
            # The two endpoints of a wrap have distinct UVs but one normal.
            groups = {}
            for v in mesh.vertices:
                groups.setdefault(v.co.to_tuple(6), []).append(v.index)
            normals = [v.normal.copy() for v in mesh.vertices]
            for group in groups.values():
                if len(group) != 2:
                    continue
                a, b = group
                if normals[a].dot(normals[b]) > 0.5:
                    normals[a] = normals[b] = (normals[a] + normals[b]).normalized()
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


def bake_sheet():
    from complexion import SKIN, bake_skin
    from textiles import bake_clothes

    bpy.context.scene.unit_settings.system = "METRIC"
    w, h = 2400, 1536
    sheet = np.ones((h, w, 4), np.float32)
    bake_skin(sheet)
    bake_clothes(sheet, WEB / "public", SKIN)
    sheet[1260:1290, 940:970, :3] = [0.06, 0.045, 0.04]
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
    pixels = np.ascontiguousarray(sheet[::-1, 352:]).ravel()
    atlas.pixels.foreach_set(pixels)
    with TemporaryDirectory() as tmp:
        atlas.filepath_raw = str(Path(tmp) / "Fort.png")
        atlas.file_format = "PNG"
        atlas.save()
        packed = bpy.data.images.load(atlas.filepath_raw)
        packed.pack()
        packed.filepath = "//Fort.png"
    bpy.data.images.remove(atlas)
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
