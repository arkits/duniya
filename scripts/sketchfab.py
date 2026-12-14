"""Prepare credited Sketchfab GLBs. Run Blender -b -P scripts/sketchfab.py -- /path/to/downloads
Source files are named after the first six characters of their Sketchfab UID.
"""

import os, sys, math
import bpy as b, bmesh
from mathutils import Vector, Matrix

src = sys.argv[-1]


def read(key):
    b.ops.wm.read_factory_settings(use_empty=True)
    b.ops.import_scene.gltf(filepath=os.path.join(src, key + ".glb"))
    meshes = [o for o in b.context.scene.objects if o.type == "MESH"]
    for o in meshes:
        m = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = m
    for o in list(b.context.scene.objects):
        if o.type != "MESH":
            b.data.objects.remove(o, do_unlink=True)
    b.ops.object.select_all(action="SELECT")
    b.context.view_layer.objects.active = meshes[0]
    b.ops.object.transform_apply(location=True, rotation=True, scale=True)
    b.ops.object.join()
    return b.context.object


def save(name):
    b.ops.export_scene.gltf(
        filepath=os.path.abspath("public/models/" + name + ".glb"),
        export_format="GLB",
        export_animations=False,
        export_cameras=False,
        export_image_format="AUTO",
        export_vertex_color="ACTIVE",
    )


for key, name in [
    ("a3f451", "residency"),
    ("4066fe", "chawl"),
    ("134ead", "hospital"),
    ("f40f5a", "omni"),
]:
    o = read(key)
    # Bake duplicate material references down to a single slot per texture.
    unique = {}
    remap = []
    for m in o.data.materials:
        key = m.name.split(".")[0]
        if key not in unique:
            unique[key] = m
        remap.append(list(unique).index(key))
    indices = [remap[p.material_index] for p in o.data.polygons]
    o.data.materials.clear()
    for m in unique.values():
        o.data.materials.append(m)
    for p, i in zip(o.data.polygons, indices):
        p.material_index = i
    save(name)
o = read("c47209")
o.name = "Premier"
# Separate bodywork from the scanned wheels, fitting the game's articulated wheels.
bm = bmesh.new()
bm.from_mesh(o.data)
remove = []
for f in bm.faces:
    x, y, z = f.calc_center_median()
    if (
        abs(x) > 0.249
        and (y - (-0.657 if y < 0 else 0.519)) ** 2 + (z + 0.253) ** 2 < 0.145**2
    ):
        remove.append(f)
bmesh.ops.delete(bm, geom=remove, context="FACES")
bm.to_mesh(o.data)
bm.free()
scale = 2.18
o.data.transform(
    Matrix.Translation((0, 0, 0.397 * scale))
    @ Matrix.Rotation(math.pi, 4, "Z")
    @ Matrix.Scale(scale, 4)
)
m = o.modifiers.new("road mesh", "DECIMATE")
m.ratio = 0.091
b.ops.object.modifier_apply(modifier=m.name)
o.data.materials[0].name = "PremierPaint"
b.ops.import_scene.gltf(filepath=os.path.abspath("public/kaali.glb"))
for w in list(b.context.scene.objects):
    if w == o:
        continue
    if not w.name.startswith("Wheel"):
        b.data.objects.remove(w, do_unlink=True)
        continue
    w.location.x = math.copysign(0.309 * scale, w.location.x)
    w.location.y = (0.657 if w.location.y > 0 else -0.519) * scale
    w.scale = (0.9, 1, 1)


def box(name, c, xyz, dim):
    b.ops.mesh.primitive_cube_add(size=1, location=xyz)
    p = b.context.object
    p.name = name
    p.dimensions = dim
    b.ops.object.transform_apply(location=False, rotation=False, scale=True)
    p.modifiers.new("rolled", "BEVEL").width = 0.008
    mat = b.data.materials.get(name) or b.data.materials.new(name)
    mat.use_nodes = True
    mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (
        *c,
        1,
    )
    p.data.materials.append(mat)


for side in [-1, 1]:
    box(
        "a71512",
        (0.45, 0.01, 0.003),
        (side * 0.611, -2.07, 0.624),
        (0.193, 0.052, 0.076),
    )
box("Taxi plate", (0.92, 0.43, 0.015), (0, -2.128, 0.551), (0.495, 0.042, 0.13))
b.ops.object.text_add(location=(0, -2.152, 0.55), rotation=(math.pi / 2, 0, 0))
t = b.context.object
t.data.body = "MH 01 BK 2746"
t.data.size = 0.07
t.data.align_x = "CENTER"
t.data.align_y = "CENTER"
t.data.extrude = 0.002
ink = b.data.materials.new("ink")
ink.use_nodes = True
ink.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (
    0.006,
    0.006,
    0.006,
    1,
)
t.data.materials.append(ink)
b.ops.object.convert(target="MESH")
save("premier")

o = read("f40f5a")
o.name = "Omni"
bm = bmesh.new()
bm.from_mesh(o.data)
remove = []
for f in bm.faces:
    x, y, z = f.calc_center_median()
    if (
        abs(y) > 0.162
        and (x - (0.324 if x > 0 else -0.411)) ** 2 + (z + 0.215) ** 2 < 0.114**2
    ):
        remove.append(f)
bmesh.ops.delete(bm, geom=remove, context="FACES")
bm.to_mesh(o.data)
bm.free()
o.data.transform(
    Matrix.Translation((0, 0, 0.327 * 2.74))
    @ Matrix.Rotation(math.pi / 2, 4, "Z")
    @ Matrix.Scale(2.74, 4)
)
o.data.materials[0].name = "OmniPaint"
b.ops.import_scene.gltf(filepath=os.path.abspath("public/kaali.glb"))
for w in list(b.context.scene.objects):
    if w == o:
        continue
    if not w.name.startswith("Wheel"):
        b.data.objects.remove(w, do_unlink=True)
        continue
    w.location.x = math.copysign(0.659, w.location.x)
    w.location.y = (0.324 if w.location.y > 0 else -0.411) * 2.74
for side in [-1, 1]:
    box(
        "a71512",
        (0.45, 0.01, 0.003),
        (side * 0.633, -1.874, 0.653),
        (0.093, 0.065, 0.18),
    )
save("omni")
