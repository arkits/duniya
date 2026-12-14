"""Adapt the Ready Player Me example rig for Duniya, retaining its skin weights."""

import bpy as b, bmesh, random, math, os

b.ops.wm.read_factory_settings(use_empty=True)
b.ops.import_scene.gltf(filepath=os.path.abspath("scripts/source/resident.glb"))
rig = b.data.objects["Armature"]
for name in ["Wolf3D_Headwear", "Wolf3D_Beard"]:
    b.data.objects.remove(b.data.objects[name], do_unlink=True)
coat = b.data.objects["Wolf3D_Outfit_Top"]
bm = bmesh.new()
bm.from_mesh(coat.data)
bmesh.ops.bisect_plane(
    bm,
    geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
    plane_co=(0, 0, 0.954),
    plane_no=(0, 0, 1),
    clear_inner=True,
)
bm.to_mesh(coat.data)
bm.free()
for v in coat.data.vertices:
    if v.co.z < 1.15 and abs(v.co.x) < 0.25:
        v.co.x *= 1.072
        if v.co.y > 0:
            v.co.y *= 1.22
random.seed(49)
pieces = []


def material(name, c):
    m = b.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (
        *c,
        1,
    )
    m.node_tree.nodes.get("Principled BSDF").inputs["Roughness"].default_value = 0.81
    return m


hair = material("Black hair", (0.016, 0.011, 0.009))
canvas = material("Waxed cotton", (0.056, 0.055, 0.043))
leather = material("Leather", (0.113, 0.051, 0.025))
welt = material("Seams", (0.013, 0.014, 0.013))
metal = material("Buckles", (0.19, 0.167, 0.125))


def add(m):
    o = b.context.object
    o.data.materials.append(m)
    pieces.append(o)
    return o


def combine(name, bone):
    b.ops.object.select_all(action="DESELECT")
    for o in pieces:
        o.select_set(True)
    b.context.view_layer.objects.active = pieces[0]
    b.ops.object.convert(target="MESH")
    b.ops.object.join()
    o = b.context.object
    o.name = name
    b.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.vertex_groups.new(name=bone).add(list(range(len(o.data.vertices))), 1, "REPLACE")
    o.parent = rig
    o.modifiers.new("skin", "ARMATURE").object = rig
    pieces.clear()


def ellipsoid(loc, scale):
    b.ops.mesh.primitive_ico_sphere_add(subdivisions=2, location=loc)
    o = add(hair)
    o.scale = scale
    for p in o.data.polygons:
        p.use_smooth = True


ellipsoid((0, 0.007, 1.773), (0.102, 0.103, 0.082))
ellipsoid((0, 0.05, 1.737), (0.092, 0.053, 0.078))
for i in range(275):
    a = random.random() * math.tau
    t = random.uniform(0.04, 1.43 + 0.52 * math.sin(a))
    x, y, z = math.cos(a) * math.sin(t), math.sin(a) * math.sin(t), math.cos(t)
    ellipsoid(
        (0.092 * x, 0.006 + 0.098 * y, 1.77 + 0.083 * z),
        (0.009 + random.random() * 0.009, 0.022, 0.013 + random.random() * 0.008),
    )
combine("Curls", "Head")


def panel(x, y, z, w, d, h, r, m):
    b.ops.mesh.primitive_cube_add(size=1, location=(x, y, z))
    o = add(m)
    o.dimensions = (w, d, h)
    b.ops.object.transform_apply(location=False, rotation=False, scale=True)
    mod = o.modifiers.new("rolled seam", "BEVEL")
    mod.segments = 5
    mod.width = r
    o.modifiers.new("weighted", "WEIGHTED_NORMAL")
    return o


# Slung canvas pouch. Place seams in the same local frame as the body.
def sling(x, y, z, w, d, h, r, m):
    a = 0.53
    o = panel(
        x * math.cos(a) + z * math.sin(a) - 0.046,
        y,
        1.242 - x * math.sin(a) + z * math.cos(a),
        w,
        d,
        h,
        r,
        m,
    )
    o.rotation_euler.y = a


sling(0, 0.152, 0, 0.35, 0.134, 0.189, 0.055, welt)
sling(0, 0.175, 0, 0.347, 0.117, 0.178, 0.052, canvas)
sling(0, 0.219, -0.015, 0.307, 0.057, 0.118, 0.026, leather)
sling(0, 0.235, -0.015, 0.299, 0.035, 0.11, 0.017, canvas)
sling(0, 0.253, 0.013, 0.252, 0.006, 0.006, 0.002, welt)
sling(0.087, 0.257, 0.001, 0.009, 0.004, 0.026, 0.002, metal)
for i in range(22):
    sling(-0.126 + 0.012 * i, 0.253, -0.05, 0.006, 0.003, 0.0016, 0.0006, metal)
panel(0.102, 0.133, 1.412, 0.048, 0.031, 0.316, 0.011, welt).rotation_euler.y = 0.43
panel(0.162, 0.006, 1.535, 0.051, 0.255, 0.044, 0.014, welt)
panel(0.024, -0.138, 1.322, 0.047, 0.026, 0.536, 0.009, welt).rotation_euler.y = 0.583
panel(-0.155, -0.002, 1.102, 0.046, 0.262, 0.049, 0.014, welt)
panel(0.116, 0.151, 1.436, 0.057, 0.011, 0.026, 0.004, metal).rotation_euler.y = 0.43
combine("Daypack", "Spine2")
b.ops.export_scene.gltf(
    filepath=os.path.abspath("public/commuter.glb"),
    export_format="GLB",
    export_animations=False,
    export_morph=False,
)
