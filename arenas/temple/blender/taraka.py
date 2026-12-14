# Asuri Taraka, the Blood-Moon Matriarch: procedural boss model for the temple arena.
#
#   blender -b -P arenas/temple/blender/taraka.py
#
# Writes public/arenas/temple/taraka.glb. Everything is built from code: a skin-modifier
# body around a four-armed armature, rigid armour/jewellery/weapons parented to bones,
# distance-based skin weights, and keyframed actions (idle, telegraph, slam, hit, death).
# The model is built at human scale (1.86 m); the game scales it x3.
# Blender convention: character faces -Y, its left side is +X.
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Matrix, Quaternion, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(HERE, "../../../public/arenas/temple/taraka.glb"))
if "--" in sys.argv and len(sys.argv) > sys.argv.index("--") + 1:
    OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
os.makedirs(os.path.dirname(OUT), exist_ok=True)
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30

# ---------------------------------------------------------------- materials
def material(name, color, rough=0.5, metal=0.0, emit=None, strength=0.0, double=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1)
        p.inputs["Emission Strength"].default_value = strength
    m.use_backface_culling = not double
    return m

M = {
    "skin": material("Skin", (0.085, 0.08, 0.15), 0.52),
    "gold": material("Gold", (0.95, 0.66, 0.26), 0.3, 1.0),
    "darkgold": material("DarkGold", (0.55, 0.36, 0.14), 0.42, 1.0),
    "cloth": material("Cloth", (0.32, 0.025, 0.03), 0.82, double=True),
    "clothdark": material("ClothDark", (0.07, 0.03, 0.03), 0.9, double=True),
    "hair": material("Hair", (0.015, 0.012, 0.014), 0.55, double=True),
    "steel": material("Steel", (0.62, 0.6, 0.6), 0.32, 1.0),
    "blood": material("BladeEdge", (0.35, 0.03, 0.03), 0.4, 0.6),
    "iron": material("Iron", (0.18, 0.17, 0.17), 0.5, 1.0),
    "eye": material("Eye", (1, 0.1, 0.05), 0.3, emit=(1, 0.08, 0.03), strength=12),
    "gem": material("Gem", (0.6, 0.02, 0.02), 0.15, emit=(1, 0.05, 0.02), strength=3),
    "horn": material("Horn", (0.09, 0.07, 0.065), 0.45),
    "lip": material("Lip", (0.05, 0.015, 0.03), 0.45),
    "wood": material("Wood", (0.16, 0.08, 0.04), 0.7),
}

# ---------------------------------------------------------------- skeleton
J = {
    "root": (0, 0, 0),
    "hips": (0, 0.0, 1.0),
    "spine": (0, 0.01, 1.17),
    "chest": (0, 0.0, 1.35),
    "neck": (0, 0.015, 1.53),
    "head": (0, 0.0, 1.62),
    "headtop": (0, 0.0, 1.86),
}
SIDE = {
    "thigh": (0.105, 0.0, 0.96),
    "knee": (0.2, -0.04, 0.53),
    "ankle": (0.27, 0.0, 0.09),
    "toe": (0.29, -0.14, 0.02),
    "shoulder_u": (0.16, 0.015, 1.47),
    "elbow_u": (0.42, 0.04, 1.58),
    "wrist_u": (0.56, -0.02, 1.83),
    "hand_u": (0.6, -0.04, 1.92),
    "shoulder_l": (0.15, 0.0, 1.38),
    "elbow_l": (0.37, -0.02, 1.16),
    "wrist_l": (0.54, -0.15, 1.02),
    "hand_l": (0.6, -0.2, 0.98),
}
for k, (x, y, z) in SIDE.items():
    J[k + ".L"] = (x, y, z)
    J[k + ".R"] = (-x, y, z)
V = {k: Vector(v) for k, v in J.items()}

BONES = [  # name, head, tail, parent
    ("root", "root", None, None),
    ("hips", "hips", "spine", "root"),
    ("spine", "spine", "chest", "hips"),
    ("chest", "chest", "neck", "spine"),
    ("neck", "neck", "head", "chest"),
    ("head", "head", "headtop", "neck"),
]
for s in ("L", "R"):
    BONES += [
        (f"thigh.{s}", f"thigh.{s}", f"knee.{s}", "hips"),
        (f"shin.{s}", f"knee.{s}", f"ankle.{s}", f"thigh.{s}"),
        (f"foot.{s}", f"ankle.{s}", f"toe.{s}", f"shin.{s}"),
    ]
    for a in ("u", "l"):
        BONES += [
            (f"upperarm_{a}.{s}", f"shoulder_{a}.{s}", f"elbow_{a}.{s}", "chest"),
            (f"forearm_{a}.{s}", f"elbow_{a}.{s}", f"wrist_{a}.{s}", f"upperarm_{a}.{s}"),
            (f"hand_{a}.{s}", f"wrist_{a}.{s}", f"hand_{a}.{s}", f"forearm_{a}.{s}"),
        ]

arm_data = bpy.data.armatures.new("TarakaRig")
rig = bpy.data.objects.new("Taraka", arm_data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for name, h, t, parent in BONES:
    b = arm_data.edit_bones.new(name)
    b.head = V[h]
    b.tail = V[t] if t else V[h] + Vector((0, 0, 0.25))
    if parent:
        b.parent = arm_data.edit_bones[parent]
        b.use_connect = False
    # Consistent roll: bone Z axis toward the character's back where possible.
    b.align_roll(Vector((0, 1, 0)) if abs((b.tail - b.head).normalized().y) < 0.9 else Vector((0, 0, 1)))
bpy.ops.object.mode_set(mode="OBJECT")
REST = {b.name: b.matrix_local.copy() for b in arm_data.bones}
SEG = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in arm_data.bones}


def link(obj):
    scene.collection.objects.link(obj)
    return obj


def mesh_from_bm(name, bm, mat):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = True
    return link(bpy.data.objects.new(name, me))


def to_bone(obj, bone):
    """Rigidly attach obj (already placed in world space) to a bone."""
    mw = obj.matrix_world.copy()
    obj.parent = rig
    obj.parent_type = "BONE"
    obj.parent_bone = bone
    bpy.context.view_layer.update()
    obj.matrix_world = mw


def apply_all(obj):
    bpy.context.view_layer.objects.active = obj
    for o in bpy.context.selected_objects:
        o.select_set(False)
    obj.select_set(True)
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
    return (a + ab * t - p).length


def skin_weights(obj, bones, falloff=0.035, keep=3):
    """Smooth weights from distance to bone segments (robust where bone heat fails)."""
    groups = {b: obj.vertex_groups.new(name=b) for b in bones}
    for v in obj.data.vertices:
        p = obj.matrix_world @ v.co
        d = sorted((seg_dist(p, *SEG[b]), b) for b in bones)
        near = d[:keep]
        w = [math.exp(-(x - near[0][0]) / falloff) for x, _ in near]
        s = sum(w)
        for (x, b), wi in zip(near, w):
            if wi / s > 0.02:
                groups[b].add([v.index], wi / s, "REPLACE")
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    obj.parent = rig


# ---------------------------------------------------------------- body (skin modifier)
nodes = {}  # name -> (pos, (rx, ry))
def node(name, pos, r, k=1.32):
    r = r if isinstance(r, tuple) else (r, r)
    nodes[name] = (Vector(pos), (r[0] * k, r[1] * k))
edges = []
def chain(*names):
    for a, b in zip(names, names[1:]):
        edges.append((a, b))

node("pelvis", (0, 0.01, 0.93), (0.15, 0.11))
node("hips", J["hips"], (0.15, 0.105))
node("waist", (0, 0.01, 1.12), (0.105, 0.08))
node("ribs", (0, 0.0, 1.27), (0.125, 0.09))
node("chest", J["chest"], (0.14, 0.095))
node("upper", (0, 0.01, 1.45), (0.12, 0.08))
node("neck", J["neck"], 0.048)
node("head", J["head"], 0.05)
chain("pelvis", "hips", "waist", "ribs", "chest", "upper", "neck", "head")
for s, sx in (("L", 1), ("R", -1)):
    def P(k):
        return J[k + "." + s]
    def mid(a, b, t):
        return tuple(x + (y - x) * t for x, y in zip(P(a), P(b)))
    node("thigh" + s, P("thigh"), 0.095)
    node("thighm" + s, mid("thigh", "knee", 0.45), 0.08)
    node("knee" + s, P("knee"), 0.052)
    node("calf" + s, mid("knee", "ankle", 0.3), 0.06)
    node("ankle" + s, P("ankle"), 0.034)
    node("heel" + s, (P("ankle")[0], 0.03, 0.03), 0.03)
    node("toe" + s, P("toe"), 0.026)
    edges.append(("pelvis", "thigh" + s))
    chain("thigh" + s, "thighm" + s, "knee" + s, "calf" + s, "ankle" + s, "toe" + s)
    edges.append(("ankle" + s, "heel" + s))
    for a, r0 in (("u", 0.05), ("l", 0.046)):
        node("sh" + a + s, P("shoulder_" + a), r0 + 0.008)
        node("bi" + a + s, mid("shoulder_" + a, "elbow_" + a, 0.45), r0)
        node("el" + a + s, P("elbow_" + a), 0.034)
        node("fa" + a + s, mid("elbow_" + a, "wrist_" + a, 0.35), 0.038)
        node("wr" + a + s, P("wrist_" + a), 0.026)
        node("pa" + a + s, mid("wrist_" + a, "hand_" + a, 0.6), (0.04, 0.022))
        node("fi" + a + s, P("hand_" + a), 0.024)
        edges.append(("upper" if a == "u" else "chest", "sh" + a + s))
        chain("sh" + a + s, "bi" + a + s, "el" + a + s, "fa" + a + s, "wr" + a + s, "pa" + a + s, "fi" + a + s)

names = list(nodes)
me = bpy.data.meshes.new("Body")
me.from_pydata([nodes[n][0] for n in names], [(names.index(a), names.index(b)) for a, b in edges], [])
body = link(bpy.data.objects.new("Body", me))
skin = body.modifiers.new("Skin", "SKIN")
skin.use_smooth_shade = True
for i, n in enumerate(names):
    sv = me.skin_vertices[0].data[i]
    sv.radius = nodes[n][1]
    sv.use_root = n == "hips"
sub = body.modifiers.new("Sub", "SUBSURF")
sub.levels = 2
apply_all(body)
body.data.materials.append(M["skin"])
# Breasts and glutes as soft swellings blended into the body mesh.
for v in body.data.vertices:
    p = v.co
    for sx in (1, -1):
        c = Vector((0.07 * sx, -0.08, 1.33))
        d = (p - c).length
        if d < 0.09 and p.y < 0:
            v.co += Vector((0.2 * sx, -1, 0.1)).normalized() * 0.05 * (1 - d / 0.09) ** 2
        c = Vector((0.07 * sx, 0.1, 0.92))
        d = (p - c).length
        if d < 0.1 and p.y > 0:
            v.co += Vector((0, 1, -0.2)).normalized() * 0.03 * (1 - d / 0.1) ** 2
for p in body.data.polygons:
    p.use_smooth = True

body_bones = [b for b, *_ in BONES if b != "root"]
skin_weights(body, body_bones)

# ---------------------------------------------------------------- head
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=20, radius=1)
for v in bm.verts:
    x, y, z = v.co
    # Narrow jaw and chin, fuller cranium, slight forward face.
    jaw = max(0.0, -z)
    v.co = Vector((x * (0.088 - 0.03 * jaw), y * (0.1 - 0.012 * jaw) - 0.01 * jaw, z * 0.125))
    if v.co.y < -0.06 and abs(v.co.x) < 0.02 and -0.02 < v.co.z < 0.03:  # nose bridge
        v.co.y -= 0.012 * (1 - abs(v.co.x) / 0.02)
head = mesh_from_bm("Head", bm, M["skin"])
head.location = (0, -0.005, 1.71)
bpy.context.view_layer.update()
to_bone(head, "head")


def sphere(name, mat, pos, scale, bone, segs=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=max(6, segs // 2), radius=1)
    o = mesh_from_bm(name, bm, mat)
    o.location = pos
    o.scale = scale
    bpy.context.view_layer.update()
    to_bone(o, bone)
    return o


for sx in (1, -1):
    sphere("Eye", M["eye"], (0.032 * sx, -0.088, 1.728), (0.02, 0.007, 0.011), "head", 10)
    # pointed ears
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.018, radius2=0.0, depth=0.07)
    ear = mesh_from_bm("Ear", bm, M["skin"])
    ear.location = (0.09 * sx, 0.0, 1.73)
    ear.rotation_euler = (0, math.radians(70 * sx), 0)
    bpy.context.view_layer.update()
    to_bone(ear, "head")
    sphere("Earring", M["gold"], (0.092 * sx, -0.005, 1.66), (0.014, 0.014, 0.024), "head", 8)
sphere("Lips", M["lip"], (0, -0.093, 1.648), (0.022, 0.008, 0.008), "head", 10)
sphere("Brow", M["skin"], (0, -0.092, 1.75), (0.05, 0.012, 0.01), "head", 10)
sphere("Nose", M["skin"], (0, -0.1, 1.69), (0.011, 0.014, 0.022), "head", 8)
sphere("ThirdEye", M["gem"], (0, -0.098, 1.775), (0.006, 0.004, 0.011), "head", 8)

# ---------------------------------------------------------------- crown and horns
def cone(name, mat, pos, r1, r2, depth, rot=(0, 0, 0), segs=8, bone="head"):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r1, radius2=r2, depth=depth)
    o = mesh_from_bm(name, bm, mat)
    o.location = pos
    o.rotation_euler = rot
    bpy.context.view_layer.update()
    to_bone(o, bone)
    return o


def torus(name, mat, pos, R, r, scale=(1, 1, 1), rot=(0, 0, 0), bone="head", seg=(32, 8)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=seg[0], minor_segments=seg[1])
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(mat)
    o.location = pos
    o.scale = scale
    o.rotation_euler = rot
    for p in o.data.polygons:
        p.use_smooth = True
    bpy.context.view_layer.update()
    to_bone(o, bone)
    return o


cone("CrownBand", M["gold"], (0, 0.0, 1.8), 0.098, 0.105, 0.05, segs=20)
torus("CrownRim", M["gold"], (0, 0, 1.776), 0.098, 0.008, (1, 1.12, 1))
cone("CrownSpire", M["gold"], (0, -0.04, 1.93), 0.045, 0.0, 0.22, rot=(math.radians(-8), 0, 0))
sphere("CrownGem", M["gem"], (0, -0.1, 1.81), (0.016, 0.01, 0.022), "head", 10)
for i, sx in enumerate((1, -1, 0.55, -0.55)):
    h = 0.15 if abs(sx) < 1 else 0.11
    cone("CrownPoint", M["gold"], (0.07 * sx, -0.06 + 0.02 * abs(sx), 1.86), 0.03, 0.0, h,
         rot=(math.radians(-10), math.radians(18 * sx), 0))


def tube(name, mat, pts, r0, r1, bone=None, res=10):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = 1.0
    cu.bevel_resolution = 2
    cu.resolution_u = res
    sp = cu.splines.new("NURBS")
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        t = i / (len(pts) - 1)
        sp.points[i].co = (*p, 1)
        sp.points[i].radius = r0 + (r1 - r0) * t
    sp.use_endpoint_u = True
    sp.order_u = 3
    o = link(bpy.data.objects.new(name, cu))
    bpy.context.view_layer.objects.active = o
    for x in bpy.context.selected_objects:
        x.select_set(False)
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.active_object
    o.data.materials.clear()
    o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth = True
    if bone:
        to_bone(o, bone)
    return o


for sx in (1, -1):  # swept-back horns rising from the crown
    tube("Horn", M["horn"], [(0.075 * sx, 0.0, 1.82), (0.13 * sx, 0.03, 1.92), (0.15 * sx, 0.02, 2.04),
                             (0.12 * sx, -0.03, 2.12), (0.09 * sx, -0.02, 2.17)], 0.024, 0.002, "head")

# ---------------------------------------------------------------- hair
hair_parts = []
for i in range(110):
    a = random.uniform(-2.3, 2.3)  # around the back of the head
    side = math.sin(a)
    back = math.cos(a)
    sx, sy = 0.085 * side, 0.07 * back + 0.02
    if back < -0.2:
        continue
    length = random.uniform(0.55, 0.95)
    wild = random.uniform(0.05, 0.16)
    pts = [(sx, sy, 1.78 + random.uniform(-0.02, 0.03))]
    for k in range(1, 6):
        t = k / 5
        pts.append((sx * (1.3 + 2.6 * t) + random.uniform(-wild, wild) * t * 1.5,
                    sy + 0.06 * t + 0.12 * back * t + random.uniform(-wild, wild) * t * 0.6,
                    1.78 - length * t ** 1.1 + 0.04 * math.sin(t * 6 + i)))
    hair_parts.append(tube("Hair", M["hair"], pts, 0.027, 0.005, res=6))
bpy.ops.object.select_all(action="DESELECT")
for o in hair_parts:
    o.select_set(True)
bpy.context.view_layer.objects.active = hair_parts[0]
bpy.ops.object.join()
hair = bpy.context.active_object
hair.name = "Hair"
skin_weights(hair, ["head", "neck", "chest", "spine"], falloff=0.08, keep=2)

# ---------------------------------------------------------------- armour and jewellery
for sx in (1, -1):  # breast cups
    o = sphere("Cup", M["cloth"], (0.072 * sx, -0.115, 1.335), (0.08, 0.06, 0.07), "chest", 16)
    torus("CupRim", M["gold"], (0.072 * sx, -0.13, 1.335), 0.07, 0.007, (1, 0.6, 0.95),
          rot=(math.radians(80), 0, 0), bone="chest", seg=(20, 6))
    # pauldrons on the upper shoulders
    sphere("Pauldron", M["gold"], (0.2 * sx, 0.01, 1.52), (0.08, 0.075, 0.045), "upperarm_u." + ("L" if sx > 0 else "R"), 14)
    cone("PauldronSpike", M["darkgold"], (0.25 * sx, 0.01, 1.56), 0.025, 0.0, 0.08,
         rot=(0, math.radians(-50 * sx), 0), bone="upperarm_u." + ("L" if sx > 0 else "R"))
torus("Collar", M["gold"], (0, -0.01, 1.5), 0.075, 0.014, (1.1, 0.95, 1), rot=(math.radians(-15), 0, 0), bone="chest")
for k in range(3):
    torus("Necklace", M["gold"], (0, -0.03 - 0.012 * k, 1.47 - 0.05 * k), 0.09 + 0.02 * k, 0.005,
          (1, 0.8, 1), rot=(math.radians(-35 + 6 * k), 0, 0), bone="chest", seg=(24, 5))
sphere("Pendant", M["gem"], (0, -0.135, 1.4), (0.02, 0.01, 0.03), "chest", 10)
torus("Belt", M["gold"], (0, 0.0, 1.0), 0.155, 0.02, (1.02, 0.78, 1.4), bone="hips", seg=(32, 8))
sphere("Buckle", M["gold"], (0, -0.125, 1.0), (0.05, 0.015, 0.045), "hips", 12)
sphere("BuckleGem", M["gem"], (0, -0.14, 1.0), (0.016, 0.008, 0.016), "hips", 8)

for s, sx in (("L", 1), ("R", -1)):
    for a in ("u", "l"):
        for bone, f0, f1, r in ((f"forearm_{a}.{s}", 0.45, 0.95, 0.045), (f"upperarm_{a}.{s}", 0.35, 0.5, 0.058)):
            h, t = SEG[bone]
            c = h + (t - h) * ((f0 + f1) / 2)
            ln = (t - h).length * (f1 - f0)
            bm = bmesh.new()
            bmesh.ops.create_cone(bm, cap_ends=False, segments=14, radius1=r * 0.92, radius2=r, depth=ln)
            o = mesh_from_bm("Bracer", bm, M["gold"])
            o.location = c
            o.rotation_euler = (t - h).to_track_quat("Z", "Y").to_euler()
            bpy.context.view_layer.update()
            to_bone(o, bone)
    # anklets
    h, t = SEG[f"shin.{s}"]
    torus("Anklet", M["gold"], h + (t - h) * 0.85, 0.042, 0.008, bone=f"shin.{s}", seg=(16, 6))

# Skirt: flared, torn hem, worn over the hips and weighted to the legs.
bm = bmesh.new()
rings, segs = 9, 40
verts = []
for i in range(rings):
    t = i / (rings - 1)
    z = 1.0 - 0.72 * t
    row = []
    for j in range(segs):
        a = j / segs * math.tau
        r = 0.165 + 0.27 * t ** 1.2
        torn = 0.0
        if i == rings - 1:
            torn = random.uniform(0.0, 0.1) + 0.06 * math.sin(j * 1.7)
        # open slit at the front between the legs
        row.append(bm.verts.new((math.sin(a) * r * 1.08, math.cos(a) * r * 0.86 + 0.01, z + torn)))
    verts.append(row)
for i in range(rings - 1):
    for j in range(segs):
        if j in (segs // 2,) and i > 2:  # front slit
            continue
        bm.faces.new((verts[i][j], verts[i][(j + 1) % segs], verts[i + 1][(j + 1) % segs], verts[i + 1][j]))
skirt = mesh_from_bm("Skirt", bm, M["cloth"])
skin_weights(skirt, ["hips", "thigh.L", "thigh.R", "shin.L", "shin.R"], falloff=0.12, keep=3)

# Gold band around the upper skirt and hanging belt ornaments.
bm = bmesh.new()
band = []
for z, r in ((0.93, 0.192), (0.86, 0.212)):
    band.append([bm.verts.new((math.sin(j / 40 * math.tau) * r * 1.1, math.cos(j / 40 * math.tau) * r * 0.88 + 0.01, z))
                 for j in range(40)])
for j in range(40):
    bm.faces.new((band[0][j], band[0][(j + 1) % 40], band[1][(j + 1) % 40], band[1][j]))
sash = mesh_from_bm("Sash", bm, M["gold"])
skin_weights(sash, ["hips", "thigh.L", "thigh.R"], falloff=0.15, keep=2)
for k in range(11):
    a = (k - 5) * 0.32
    x, y = math.sin(a) * 0.2, -math.cos(a) * 0.17 + 0.01
    cone("Ornament", M["gold"], (x, y - 0.012, 0.8), 0.014, 0.0, 0.08, rot=(math.pi, 0, 0), segs=6, bone="hips")
    sphere("Bead", M["gem"] if k % 2 else M["gold"], (x, y - 0.012, 0.85), (0.012, 0.012, 0.012), "hips", 6)

# Gold front panel and dark rag strips.
for k, (x, w, ln, mat) in enumerate(((0, 0.09, 0.62, "gold"), (0.12, 0.05, 0.75, "clothdark"),
                                     (-0.12, 0.05, 0.72, "clothdark"), (0.0, 0.11, 0.7, "cloth"))):
    back = k == 3
    bm = bmesh.new()
    y = 0.14 if back else -0.15
    y = 0.155 if back else -0.165
    dy = 0.16 if back else -0.17
    q = [bm.verts.new(p) for p in ((x - w, y, 1.0), (x + w, y, 1.0), (x + w * 0.8, y + dy, 1.0 - ln),
                                   (x - w * 0.8, y + dy, 1.0 - ln))]
    bm.faces.new(q)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=4, use_grid_fill=True)
    panel = mesh_from_bm("Panel", bm, M[mat])
    skin_weights(panel, ["hips", "thigh.L", "thigh.R"], falloff=0.2, keep=2)

# ---------------------------------------------------------------- weapons
def blade(name, bone, flip):
    """Curved, crescent-backed sword. Built along +Z from the grip, then attached."""
    outline = []
    for i in range(13):  # outer (cutting) edge
        t = i / 12
        outline.append((0.03 + 0.26 * math.sin(t * math.pi * 0.9) * (1 - 0.25 * t), 0.08 + 0.7 * t))
    for i in range(12, -1, -1):  # inner spine
        t = i / 12
        outline.append((0.0 + 0.14 * math.sin(t * math.pi * 0.85) * t, 0.08 + 0.6 * t))
    bm = bmesh.new()
    vs = [bm.verts.new((x * flip, 0, z)) for x, z in outline]
    f = bm.faces.new(vs)
    ex = bmesh.ops.extrude_face_region(bm, geom=[f])
    nv = [g for g in ex["geom"] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=nv, vec=(0, 0.012, 0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    o = mesh_from_bm(name, bm, M["steel"])
    o.data.materials.append(M["blood"])
    for p in o.data.polygons:
        p.use_smooth = False
    # grip, guard and pommel
    parts = [o]
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.016, radius2=0.016, depth=0.2)
    g = mesh_from_bm("Grip", bm, M["wood"])
    g.location = (0, 0.006, -0.02)
    parts.append(g)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    gu = mesh_from_bm("Guard", bm, M["gold"])
    gu.location = (0.0, 0.006, 0.085)
    gu.scale = (0.12, 0.03, 0.025)
    parts.append(gu)
    bpy.ops.object.select_all(action="DESELECT")
    for x in parts:
        x.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    h, t = SEG[bone]
    # Grip in the fist; the blade sweeps up and outward, flat face to the front.
    d = Vector((flip * 0.74, -0.12, 0.66)).normalized()
    yax = (Vector((0, 1, 0)) - d * d.y).normalized()  # blade face normal toward the back
    xax = yax.cross(d)
    rot = Matrix((xax, yax, d)).transposed().to_4x4()
    o.matrix_world = Matrix.Translation(t - d * 0.02) @ rot 
    o.scale = (0.95, 0.95, 0.95)
    bpy.context.view_layer.update()
    to_bone(o, bone)
    return o


blade("BladeL", "hand_u.L", 1)
blade("BladeR", "hand_u.R", -1)

# Trident held in the lower right hand, prongs down in the water (as in the arena framing).
tri = []
bm = bmesh.new()
bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.018, radius2=0.018, depth=1.75)
shaft = mesh_from_bm("Shaft", bm, M["iron"])
shaft.location = (0, 0, 0)
tri.append(shaft)
for k in range(5):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.022, minor_radius=0.006, major_segments=12, minor_segments=4,
                                     location=(0, 0, 0.75 - k * 0.38))
    o = bpy.context.active_object
    o.data.materials.append(M["gold"])
    tri.append(o)
# prongs: head at -Z end
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1)
cross = mesh_from_bm("Cross", bm, M["iron"])
cross.location = (0, 0, -0.88)
cross.scale = (0.2, 0.025, 0.03)
tri.append(cross)
for px, ln in ((0, 0.32), (0.09, 0.24), (-0.09, 0.24)):
    pts = [(px, 0, -0.88), (px * 1.3, 0, -0.88 - ln * 0.5), (px * 1.05, 0, -0.88 - ln)]
    if px:
        pts = [(px * 0.6, 0, -0.88), (px * 1.25, 0, -0.95), (px * 1.15, 0, -0.88 - ln)]
    tri.append(tube("Prong", M["steel"], pts, 0.016, 0.002, res=4))
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=6, radius=0.03)
tri.append(mesh_from_bm("TriGem", bm, M["gem"]))
tri[-1].location = (0, 0, -0.85)
bpy.ops.object.select_all(action="DESELECT")
for o in tri:
    o.select_set(True)
bpy.context.view_layer.objects.active = shaft
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
bpy.ops.object.join()
trident = bpy.context.active_object
trident.name = "Trident"
hand = V["hand_l.R"]
# Grip at shaft z=+0.25; shaft runs down and out so the prong tips (z=-1.2) touch the water
# beside the right foot.
d = Vector((0.5, 0.55, 0.66)).normalized()
trident.matrix_world = (Matrix.Translation(hand) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
                        @ Matrix.Translation((0, 0, -0.25)))
bpy.context.view_layer.update()
to_bone(trident, "hand_l.R")


# Sockets (empties) for VFX anchors.
def socket(name, pos, bone):
    e = bpy.data.objects.new(name, None)
    link(e)
    e.location = pos
    bpy.context.view_layer.update()
    to_bone(e, bone)


socket("orb_l.L", V["hand_l.L"] + Vector((0.03, -0.05, 0.06)), "hand_l.L")
socket("orb_u.L", V["hand_u.L"] + Vector((0, -0.04, 0.05)), "hand_u.L")
socket("orb_u.R", V["hand_u.R"] + Vector((0, -0.04, 0.05)), "hand_u.R")
socket("trident_tip", trident.matrix_world @ Vector((0, 0, -1.2)), "hand_l.R")
socket("eyes", (0, -0.1, 1.73), "head")
socket("chest_fx", (0, -0.12, 1.3), "chest")

# ---------------------------------------------------------------- animation
def qdelta(bone, axis, deg):
    """Rotation about an armature-space axis expressed in the bone's local frame."""
    R = Quaternion(Vector(axis), math.radians(deg))
    B = REST[bone].to_quaternion()
    return B.inverted() @ R @ B


def pose(spec):
    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion()
        pb.location = Vector()
    for bone, ops in spec.items():
        pb = rig.pose.bones[bone]
        q = Quaternion()
        for op in ops:
            if op[0] == "loc":
                B = REST[bone].to_quaternion()
                pb.location = B.inverted() @ Vector(op[1])
            else:
                q = qdelta(bone, op[0], op[1]) @ q
        pb.rotation_quaternion = q


def key(frame):
    for pb in rig.pose.bones:
        pb.keyframe_insert("rotation_quaternion", frame=frame)
        pb.keyframe_insert("location", frame=frame)


X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)


def idle_spec(ph):
    s, c = math.sin(ph), math.cos(ph)
    s2 = math.sin(ph * 2)
    return {
        "root": [("loc", (0.015 * s, 0, 0.012 * s2))],
        "hips": [(Y, 2.5 * s), (Z, 3 * c)],
        "spine": [(Y, -1.5 * s), (X, 1.5 * s2)],
        "chest": [(X, -2 * s2), (Z, -3 * c)],
        "neck": [(Z, 4 * math.sin(ph + 1))],
        "head": [(Z, 5 * math.sin(ph + 1)), (X, 3 * s2)],
        "upperarm_u.L": [(Y, -6 * s - 4), (X, 4 * c)],
        "upperarm_u.R": [(Y, 6 * math.sin(ph + 0.8) + 4), (X, -4 * c)],
        "forearm_u.L": [(Y, -8 * math.sin(ph + 0.6))],
        "forearm_u.R": [(Y, 8 * math.sin(ph + 1.4))],
        "hand_u.L": [(X, 10 * math.sin(ph + 1.2))],
        "hand_u.R": [(X, -10 * math.sin(ph + 2))],
        "upperarm_l.L": [(Y, -5 * math.sin(ph + 2)), (X, -6 * c)],
        "forearm_l.L": [(X, -10 * math.sin(ph + 2.4))],
        "hand_l.L": [(Z, 15 * s)],
        "upperarm_l.R": [(Y, 3 * s)],
        "thigh.L": [(Y, -2 * s)],
        "thigh.R": [(Y, -2 * s)],
    }


TELEGRAPH = {  # rears up, trident raised high, blades thrown wide
    "root": [("loc", (0, 0.04, 0.06))],
    "spine": [(X, -8)],
    "chest": [(X, -10)],
    "head": [(X, -14)],
    "upperarm_u.L": [(Y, -28), (X, 10)],
    "upperarm_u.R": [(Y, 28), (X, 10)],
    "forearm_u.L": [(Y, -20)],
    "forearm_u.R": [(Y, 20)],
    "upperarm_l.R": [(X, -95), (Y, 25)],
    "forearm_l.R": [(X, -30)],
    "upperarm_l.L": [(X, -60), (Y, -25)],
    "forearm_l.L": [(X, -40)],
    "hand_l.L": [(X, -30)],
    "thigh.L": [(X, -6)],
    "thigh.R": [(X, -6)],
}
SLAM = {  # drives the trident into the floor, crouching forward
    "root": [("loc", (0, -0.08, -0.17))],
    "hips": [(X, 12)],
    "spine": [(X, 14)],
    "chest": [(X, 16)],
    "head": [(X, -8)],
    "upperarm_u.L": [(Y, 25), (X, -20)],
    "upperarm_u.R": [(Y, -25), (X, -20)],
    "forearm_u.L": [(Y, 30)],
    "forearm_u.R": [(Y, -30)],
    "upperarm_l.R": [(X, -50), (Y, -5)],
    "forearm_l.R": [(X, -15)],
    "upperarm_l.L": [(X, -20), (Y, 30)],
    "thigh.L": [(X, -42), (Y, -4)],
    "thigh.R": [(X, -42), (Y, 4)],
    "shin.L": [(X, 71)],
    "shin.R": [(X, 71)],
    "foot.L": [(X, -41)],
    "foot.R": [(X, -41)],
}
HIT = {
    "root": [("loc", (0, 0.05, -0.02))],
    "spine": [(X, -9)],
    "chest": [(X, -9), (Z, 8)],
    "head": [(X, -12), (Z, 10)],
    "upperarm_u.L": [(Y, 14)],
    "upperarm_u.R": [(Y, -14)],
}
KNEEL = {
    "root": [("loc", (0, -0.05, -0.55))],
    "hips": [(X, 20)],
    "spine": [(X, 18)],
    "chest": [(X, 20)],
    "head": [(X, 25)],
    "thigh.L": [(X, -45), (Y, -10)],
    "thigh.R": [(X, -45), (Y, 10)],
    "shin.L": [(X, 115)],
    "shin.R": [(X, 115)],
    "foot.L": [(X, -30)],
    "foot.R": [(X, -30)],
    "upperarm_u.L": [(Y, 55)],
    "upperarm_u.R": [(Y, -55)],
    "forearm_u.L": [(Y, 40)],
    "forearm_u.R": [(Y, -40)],
    "upperarm_l.L": [(Y, 30)],
    "upperarm_l.R": [(Y, -20)],
}
FALLEN = {**KNEEL, "root": [("loc", (0, -0.1, -0.5)), (X, 62)], "head": [(X, 10)]}

rig.animation_data_create()
actions = []


def record(name, frames):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data.action = act
    for f, spec in frames:
        pose(spec)
        key(f)
    actions.append(act)
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, act)
    track.mute = True
    rig.animation_data.action = None


record("idle", [(1 + i * 6, idle_spec(i / 20 * math.tau)) for i in range(21)])
record("telegraph", [(1, idle_spec(0)), (14, TELEGRAPH), (36, {**TELEGRAPH, "root": [("loc", (0, 0.05, 0.08))]})])
record("slam", [(1, TELEGRAPH), (7, SLAM), (24, SLAM)])
record("hit", [(1, idle_spec(0)), (4, HIT), (14, idle_spec(0))])
record("death", [(1, idle_spec(0)), (12, HIT), (34, KNEEL), (60, FALLEN)])
pose({})

# ---------------------------------------------------------------- export
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_yup=True,
    export_apply=False,
    export_skins=True,
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_def_bones=False,
    export_morph=False,
    export_materials="EXPORT",
    export_cameras=False,
    export_lights=False,
)
print("INFO wrote", OUT, os.path.getsize(OUT))
