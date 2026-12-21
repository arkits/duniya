"""Run blender -b -t 4 -P scripts/strays.py from web/.

Regenerates scripts/Strays.blend and public/models/{cat,dog}.glb.
Keep any manual edits to the generated scene in a separate copy.

Each animal is one skin. Dimensions below are in shoulder heights, in
(right, forward, up) order. All joints have the same rest axes, so the
game can set the gait and look direction independently (crowd/strays.ts).
"""

from math import cos, sin, pi
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parents[1] / "public/models"


def rgb(code):
    return tuple((n / 255) ** 2.2 for n in bytes.fromhex(code))


def animal(cat):
    name = "Cat" if cat else "Dog"
    scale = 0.32 if cat else 0.59
    coat = rgb("d28139" if cat else "bd7841")
    dark = rgb("874221" if cat else "643b2b")
    cream = rgb("fff1d7")
    ink, pink = rgb("211a1a"), rgb("d98476")
    verts, faces, colors, weights = [], [], [], []

    def point(x, f, h):
        return Vector((x, -f, h)) * scale

    arm = bpy.data.armatures.new(name)
    rig = bpy.data.objects.new(name, arm)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")

    def joint(label, p, parent="back"):
        bone = arm.edit_bones.new(label)
        bone.head = point(*p)
        bone.tail = bone.head + Vector((0, 0.07 * scale, 0))
        if parent:
            bone.parent = arm.edit_bones[parent]
        return label

    # Join elliptical sections along the spine or down a limb. Sections
    # can blend into the next joint, including across the neck and tail.
    def loft(rows, n=12, lengthwise=False):
        start = len(verts)
        for i, (x, f, h, w, r, bone, paint) in enumerate(rows):
            for j in range(n):
                a = 2 * pi * j / n
                u, v = cos(a), sin(a)
                verts.append(
                    point(
                        x + w * u,
                        f if lengthwise else f + r * v,
                        h + r * v if lengthwise else h,
                    )
                )
                tint = paint(u, v) if callable(paint) else paint
                colors.append((*tint, 1))
                weights.append({bone: 1} if isinstance(bone, str) else bone)
                if i:
                    k = start + i * n
                    a, b = k + j, k + (j + 1) % n
                    faces.append((a - n, b - n, b, a))
        faces.append(tuple(range(start, start + n)))
        faces.append(tuple(reversed(range(len(verts) - n, len(verts)))))

    def oval(x, f, h, w, d, r, bone, paint, n=10):
        loft(
            [
                (x, f, h + r * sin(a), w * cos(a), d * cos(a), bone, paint)
                for a in (-1.48, -0.9, -0.4, 0.1, 0.58, 1.03, 1.48)
            ],
            n,
        )

    back = joint("back", (0, 0, 0.77), None)
    head = joint("head", (0, 0.45, 0.94))

    def bib(u, v):
        return cream if v < -0.52 else coat

    def bib_front(u, v):
        return cream if v > 0.54 else coat

    def saddle(u, v):
        return cream if v < -0.72 else dark if v > 0.68 else coat

    # Tucked belly, full rib cage, sloping breast and nape.
    body = [
        (-0.61, 0.76, 0.07, 0.09),
        (-0.54, 0.75, 0.17, 0.215),
        (-0.42, 0.74, 0.212, 0.265),
        (-0.26, 0.76, 0.19, 0.23),
        (-0.12, 0.755, 0.18, 0.214),
        (0.04, 0.735, 0.2, 0.25),
        (0.23, 0.735, 0.224, 0.285),
        (0.37, 0.755, 0.208, 0.28),
        (0.47, 0.79, 0.165, 0.23),
        (0.54, 0.83, 0.108, 0.15),
    ]
    loft(
        [
            (
                0,
                f,
                h,
                w,
                r,
                back,
                bib if f > 0.23 else (saddle if not cat or i in (2, 4, 6) else coat),
            )
            for i, (f, h, w, r) in enumerate(body)
        ],
        20,
        True,
    )
    loft(
        [
            (0, 0.32, 0.69, 0.14, 0.15, back, coat),
            (0, 0.39, 0.82, 0.189, 0.2, back, bib_front),
            (0, 0.45, 0.96, 0.16, 0.165, {back: 0.4, head: 0.6}, bib_front),
            (0, 0.53, 1.10, 0.133, 0.125, head, coat),
        ],
        16,
    )

    # Head, projecting muzzle, chin and nose leather.
    f, h = (0.56, 1.075) if cat else (0.57, 1.13)
    w = 0.218 if cat else 0.182
    loft(
        [
            (0, f + y, h + z, w * width, depth, head, color)
            for z, y, width, depth, color in [
                (-0.17, 0.03, 0.36, 0.068, cream),
                (-0.13, 0.03, 0.78, 0.129, cream),
                (-0.063, 0.01, 1, 0.167, coat),
                (0.024, 0, 0.98, 0.18, coat),
                (0.116, -0.019, 0.83, 0.14, coat),
                (0.172, -0.018, 0.49, 0.084, coat),
                (0.186, -0.022, 0.18, 0.036, coat),
            ]
        ],
        20,
    )
    nose = f + (0.222 if cat else 0.349)
    oval(0, nose - 0.086, h - 0.125, 0.086, 0.092, 0.042, head, cream)
    if not cat:
        loft(
            [
                (0, f + 0.07, h - 0.056, 0.133, 0.116, head, coat),
                (0, f + 0.18, h - 0.069, 0.101, 0.086, head, dark),
                (0, nose - 0.04, h - 0.08, 0.078, 0.056, head, ink),
            ],
            12,
            True,
        )
        oval(0, nose - 0.077, h - 0.119, 0.081, 0.09, 0.012, head, ink)
    oval(
        0,
        nose,
        h - 0.045,
        0.032 if cat else 0.062,
        0.022 if cat else 0.032,
        0.022 if cat else 0.036,
        head,
        pink if cat else ink,
    )
    for side in (-1, 1):
        if cat:
            oval(side * 0.045, f + 0.164, h - 0.081, 0.068, 0.062, 0.056, head, cream)
            for k in (-1, 0, 1):
                # Taper each whisker to a point beyond the cheek.
                loft(
                    [
                        (
                            side * 0.067,
                            f + 0.198,
                            h - 0.082 + k * 0.012,
                            0.0035,
                            0.0035,
                            head,
                            cream,
                        ),
                        (
                            side * 0.18,
                            f + 0.21,
                            h - 0.08 + k * 0.031,
                            0.0026,
                            0.0026,
                            head,
                            cream,
                        ),
                        (
                            side * 0.30,
                            f + 0.176,
                            h - 0.093 + k * 0.052,
                            0.0005,
                            0.0005,
                            head,
                            cream,
                        ),
                    ],
                    5,
                )
            # Forehead bars and cheek stripes.
            for i in range(2):
                oval(
                    side * (0.047 + i * 0.058),
                    f + 0.125 - i * 0.022,
                    h + 0.099,
                    0.014,
                    0.014,
                    0.049 - i * 0.013,
                    head,
                    dark,
                    7,
                )
                oval(
                    side * 0.198,
                    f + 0.045,
                    h - 0.021 - i * 0.028,
                    0.017,
                    0.037,
                    0.009,
                    head,
                    dark,
                    7,
                )
        # Dark lids, coloured iris, pupil and catchlight.
        x, y = side * w * 0.45, f + 0.141
        oval(x, y, h + 0.016, 0.045, 0.032, 0.037, head, ink)
        oval(
            x,
            y + 0.012,
            h + 0.016,
            0.037,
            0.026,
            0.031,
            head,
            rgb("b5c666" if cat else "a26834"),
        )
        oval(x, y + 0.023, h + 0.017, 0.016 if cat else 0.026, 0.019, 0.029, head, ink)
        oval(x - 0.009, y + 0.04, h + 0.03, 0.009, 0.006, 0.009, head, cream, 6)
        if not cat:
            oval(x, y - 0.016, h + 0.074, 0.035, 0.019, 0.014, head, rgb("eeb77f"))
        ear = joint("ear" + str(side), (side * 0.125, f - 0.01, h + 0.115), head)
        # Pricked ears with a recessed rose lining.
        tip = 0.332 if cat else 0.376
        loft(
            [
                (side * 0.123, f - 0.029, h + 0.064, 0.112, 0.073, ear, coat),
                (
                    side * 0.135,
                    f - 0.018,
                    h + 0.14,
                    0.103,
                    0.066,
                    ear,
                    lambda u, v: pink if v > 0.58 else dark,
                ),
                (
                    side * 0.17,
                    f - 0.033,
                    h + 0.238,
                    0.058,
                    0.046,
                    ear,
                    lambda u, v: pink if v > 0.64 else dark,
                ),
                (side * 0.203, f - 0.057, h + tip, 0.009, 0.01, ear, dark),
            ],
            12,
        )

        for front in (True, False):
            # Opposing elbows and stifles. Keep the paw horizontal when
            # the carpus or hock flexes.
            leg = ("fore" if front else "hind") + str(side)
            x = side * 0.139
            hip = 0.343 if front else -0.383
            knee = hip + (-0.069 if front else 0.104)
            ankle = hip + (0.018 if front else -0.02)
            upper = joint(leg, (x, hip, 0.761))
            lower = joint(leg + "Shin", (x, knee, 0.415), upper)
            paw = joint(leg + "Paw", (x, ankle, 0.071), lower)
            bend = {upper: 0.45, lower: 0.55}
            loft(
                [
                    (x, hip, 0.932, 0.052, 0.075, upper, coat),
                    (x, hip, 0.797, 0.104, 0.14 if front else 0.186, upper, coat),
                    (x, knee, 0.564, 0.085, 0.086 if front else 0.14, upper, coat),
                    (x, knee, 0.415, 0.06, 0.068, bend, coat),
                    (
                        x,
                        ankle if front else hip - 0.084,
                        0.265,
                        0.042,
                        0.048,
                        lower,
                        coat,
                    ),
                    (
                        x,
                        ankle if front else hip - 0.063,
                        0.188,
                        0.037,
                        0.04,
                        lower,
                        cream,
                    ),
                    (x, ankle, 0.07, 0.041, 0.049, lower, cream),
                    (x, ankle, 0.04, 0.033, 0.039, paw, cream),
                ],
                10,
            )
            oval(x, ankle + 0.024, 0.045, 0.061, 0.085, 0.045, paw, cream)
            for toe in (-1, 0, 1):
                oval(
                    x + toe * 0.03,
                    ankle + 0.083,
                    0.028,
                    0.023,
                    0.04,
                    0.026,
                    paw,
                    cream,
                    7,
                )

    # A high hooked tail for the cat, a loose sickle for the dog.
    arc = (
        [
            (-0.506, 0.836),
            (-0.684, 0.934),
            (-0.78, 1.14),
            (-0.804, 1.38),
            (-0.725, 1.568),
            (-0.59, 1.60),
            (-0.53, 1.536),
        ]
        if cat
        else [
            (-0.48, 0.84),
            (-0.694, 0.916),
            (-0.86, 1.036),
            (-0.943, 1.199),
            (-0.902, 1.346),
            (-0.807, 1.394),
            (-0.729, 1.37),
        ]
    )
    parent = back
    rows = []
    for i, (y, z) in enumerate(arc):
        bone = joint("tail" + str(i), (0, y, z), parent)
        radius = (0.069 - i * 0.004) if i < 6 else 0.015
        rows.append(
            (
                0,
                y,
                z,
                radius,
                radius,
                {bone: 0.6, parent: 0.4},
                cream if i >= 5 else dark if cat and i % 2 else coat,
            )
        )
        parent = bone
    # Tail sections perpendicular to the curve, including the curled tip.
    start = len(verts)
    loft(rows, 10)
    for i, (y, z) in enumerate(arc):
        a, b = arc[max(0, i - 1)], arc[min(i + 1, len(arc) - 1)]
        tangent = Vector((b[0] - a[0], b[1] - a[1])).normalized()
        for j in range(10):
            k = start + 10 * i + j
            d = -verts[k].y - y * scale
            verts[k].y = -y * scale - d * tangent.y
            verts[k].z = z * scale - d * tangent.x

    bpy.ops.object.mode_set(mode="OBJECT")
    mesh = bpy.data.meshes.new(name + "Coat")
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = rig
    obj.modifiers.new("Gait", "ARMATURE").object = rig
    for bone in arm.bones:
        obj.vertex_groups.new(name=bone.name)
    attr = mesh.color_attributes.new(name="Fur", type="BYTE_COLOR", domain="POINT")
    for i, (color, group) in enumerate(zip(colors, weights)):
        attr.data[i].color = color
        for label, influence in group.items():
            obj.vertex_groups[label].add([i], influence, "REPLACE")
    for p in mesh.polygons:
        p.use_smooth = True
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    obj.select_set(True)
    bpy.ops.export_scene.gltf(
        use_selection=True,
        filepath=str(OUT / (name.lower() + ".glb")),
        export_vertex_color="ACTIVE",
        export_materials="NONE",
        export_animations=False,
    )

    # In the editable scene the two rigs stand side by side. Each GLB
    # above is centred on its own origin for the game.
    rig.location.x = 0.31 if cat else -0.24
    arm.display_type = "STICK"
    material = bpy.data.materials.new(name + " Fur")
    nodes = material.node_tree.nodes
    fur = nodes.new("ShaderNodeVertexColor")
    fur.layer_name = "Fur"
    fur.location = (-520, 300)
    shader = nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = 1
    material.node_tree.links.new(fur.outputs["Color"], shader.inputs["Base Color"])
    mesh.materials.append(material)


bpy.ops.wm.read_factory_settings(use_empty=True)
animal(True)
animal(False)
bpy.ops.object.select_all(action="DESELECT")
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        view = area.spaces.active
        view.shading.color_type = "VERTEX"
        view.region_3d.view_distance = 2.1
        view.region_3d.view_location = (0, 0, 0.39)
        view.region_3d.view_rotation = Vector((-0.5, 1, -0.3)).to_track_quat("-Z", "Y")
bpy.ops.wm.save_as_mainfile(
    filepath=str(Path(__file__).with_name("Strays.blend")), compress=True
)
