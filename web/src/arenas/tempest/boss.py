# Asura Vritra, the Storm-Titan: a procedural, rigged and animated boss.
#
#   blender -b -P arenas/tempest/boss.py            -> public/arenas/tempest/vritra.glb
#   blender -b -P arenas/tempest/boss.py -- --preview  also renders pose previews
#
# Original design for Duniya: a four-armed sea titan, horned and bearded, in
# weathered bronze, rising waist-deep from the sea. Built entirely from code:
# the body is a skin-modifier hull over a skeleton graph, subdivided, with
# muscle masses, a head, beard and mane of tapered tubes, bronze armour and
# two weapons parented to the hand bones. Origin = waist / water line.
# Blender units are metres; the titan stands ~19 m tall (10x a person).
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "public", "arenas", "tempest", "vritra.glb")
PREVIEW = "--preview" in sys.argv
PREVIEW_DIR = os.environ.get("PREVIEW_DIR", "/tmp")

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30

# ---------------------------------------------------------------- materials
MATS = {}


def material(name, rgb, rough=0.5, metal=0.0, emit=None, strength=1.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*rgb, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1)
        p.inputs["Emission Strength"].default_value = strength
    MATS[name] = m
    return m


SKIN = material("Skin", (0.16, 0.24, 0.29), 0.48)
BRONZE = material("Bronze", (0.52, 0.33, 0.13), 0.34, 1.0)
CLOTH = material("Cloth", (0.07, 0.085, 0.08), 0.85)
HAIR = material("Hair", (0.035, 0.045, 0.05), 0.62)
HORN = material("Horn", (0.2, 0.19, 0.16), 0.42)
STEEL = material("Steel", (0.55, 0.6, 0.66), 0.22, 1.0)
EYE = material("Eye", (0.4, 0.8, 1.0), 0.3, 0, (0.45, 0.85, 1.0), 12.0)
GLOW = material("Glow", (0.5, 0.8, 1.0), 0.3, 0, (0.5, 0.82, 1.0), 6.0)
MOUTH = material("Mouth", (0.02, 0.02, 0.025), 0.9)

# ---------------------------------------------------------------- helpers


def link(obj):
    bpy.context.collection.objects.link(obj)
    return obj


def mesh_object(name, verts, faces, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    me.materials.append(mat)
    for poly in me.polygons:
        poly.use_smooth = True
    return link(bpy.data.objects.new(name, me))


def frame_along(t, up_hint=Vector((0, 0, 1))):
    t = t.normalized()
    a = up_hint if abs(t.dot(up_hint)) < 0.95 else Vector((1, 0, 0))
    u = t.cross(a).normalized()
    v = t.cross(u).normalized()
    return u, v


def tube(name, pts, radii, mat, seg=10, cap=True, flat=1.0):
    """Tapered tube through points; radius 0 at an end makes a point."""
    pts = [Vector(p) for p in pts]
    verts, faces = [], []
    n = len(pts)
    prev_u = None
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        u, v = frame_along(t)
        if prev_u is not None:  # parallel transport to avoid twisting
            u = (prev_u - t * prev_u.dot(t)).normalized()
            v = t.cross(u).normalized()
        prev_u = u
        r = radii[i]
        for k in range(seg):
            a = 2 * math.pi * k / seg
            verts.append(p + (u * math.cos(a) + v * math.sin(a) * flat) * r)
    for i in range(n - 1):
        for k in range(seg):
            a, b = i * seg + k, i * seg + (k + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    if cap:
        verts.append(pts[0])
        c0 = len(verts) - 1
        verts.append(pts[-1])
        c1 = len(verts) - 1
        for k in range(seg):
            faces.append((c0, (k + 1) % seg, k))
            last = (n - 1) * seg
            faces.append((c1, last + k, last + (k + 1) % seg))
    return mesh_object(name, verts, faces, mat)


def ribbon(name, pts, widths, side, out, mat, thick=0.08):
    """Thin cloth strip: a flat box swept through points, ragged at the end."""
    verts, faces = [], []
    for p, w in zip(pts, widths):
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            verts.append(Vector(p) + side * w * sx + out * thick * sy)
    n = len(pts)
    for i in range(n - 1):
        for k in range(4):
            a, b = i * 4 + k, i * 4 + (k + 1) % 4
            faces.append((a, b, b + 4, a + 4))
    faces.append((3, 2, 1, 0))
    last = (n - 1) * 4
    faces.append((last, last + 1, last + 2, last + 3))
    return mesh_object(name, verts, faces, mat)


def ellipsoid(name, center, radii, mat, rot=(0, 0, 0), seg=16, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=seg, ring_count=rings, radius=1, location=center, rotation=rot
    )
    o = bpy.context.object
    o.name = name
    o.scale = radii
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return o


def arc(p0, p1, bend, steps=8):
    """Points on a quadratic curve from p0 to p1 bulging by vector `bend`."""
    p0, p1, bend = Vector(p0), Vector(p1), Vector(bend)
    mid = (p0 + p1) / 2 + bend
    return [
        (1 - t) ** 2 * p0 + 2 * (1 - t) * t * mid + t * t * p1
        for t in (i / (steps - 1) for i in range(steps))
    ]


def lerp(a, b, t):
    return a + (b - a) * t


# ---------------------------------------------------------------- skeleton
# Rest pose (Blender space, the titan faces -Y; his left is +X).
J = {
    "root": Vector((0, 0, -1.2)),
    "pelvis": Vector((0, 0, 0.0)),
    "spine": Vector((0, 0.1, 2.3)),
    "chest": Vector((0, 0.15, 5.9)),
    "neck": Vector((0, 0.05, 6.9)),
    "head": Vector((0, -0.05, 9.4)),
}
ARMS = {
    # side, pair: shoulder, elbow, wrist, hand tip
    ("L", "U"): [(2.7, 0.2, 5.6), (5.5, 0.35, 4.6), (8.0, 0.1, 3.8), (9.2, 0.0, 3.4)],
    ("L", "D"): [(2.35, 0.25, 3.9), (3.8, 0.1, 1.4), (4.9, -0.3, -0.9), (5.4, -0.4, -2.0)],
}
for (s, pair), pts in list(ARMS.items()):
    ARMS[("R", pair)] = [(-x, y, z) for x, y, z in pts]
LEGS = {"L": [(1.25, 0.1, -0.6), (1.6, 0.0, -4.4), (1.7, 0.3, -8.0)]}
LEGS["R"] = [(-x, y, z) for x, y, z in LEGS["L"]]

arm_data = bpy.data.armatures.new("VritraRig")
rig = link(bpy.data.objects.new("Vritra", arm_data))
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_data.edit_bones


def bone(name, head, tail, parent=None, roll=0.0, connect=False):
    b = eb.new(name)
    b.head, b.tail, b.roll = Vector(head), Vector(tail), roll
    if parent:
        b.parent = eb[parent]
        b.use_connect = connect
    return b


bone("root", J["root"], J["pelvis"])
bone("spine", J["pelvis"], J["spine"], "root", connect=True)
bone("chest", J["spine"], J["chest"], "spine", connect=True)
bone("neck", J["chest"], J["neck"], "chest", connect=True)
bone("head", J["neck"], J["head"], "neck", connect=True)
for (s, pair), (sh, el, wr, tip) in ARMS.items():
    sfx = f"_{pair}.{s}"
    bone("arm" + sfx, sh, el, "chest")
    bone("forearm" + sfx, el, wr, "arm" + sfx, connect=True)
    bone("hand" + sfx, wr, tip, "forearm" + sfx, connect=True)
for s, (hip, knee, foot) in LEGS.items():
    bone("thigh." + s, hip, knee, "root")
    bone("shin." + s, knee, foot, "thigh." + s, connect=True)
bpy.ops.object.mode_set(mode="OBJECT")

# ---------------------------------------------------------------- body hull
# Skin-modifier graph: (position, (radius x, radius y)) per node, edges by index.
nodes, edges = [], []


def node(p, r, parent=None):
    nodes.append((Vector(p), r))
    i = len(nodes) - 1
    if parent is not None:
        edges.append((parent, i))
    return i


hips = node((0, 0.1, -1.0), (2.3, 1.7))
waist = node((0, 0.05, 0.9), (2.05, 1.55), hips)
belly = node((0, 0.0, 2.4), (2.25, 1.6), waist)
ribs = node((0, 0.05, 4.0), (2.75, 1.85), belly)
chest = node((0, 0.12, 5.3), (2.95, 1.9), ribs)
neck0 = node((0, 0.15, 6.35), (1.15, 1.0), chest)
neck1 = node((0, 0.05, 7.2), (0.95, 0.9), neck0)
for (s, pair), (sh, el, wr, tip) in ARMS.items():
    big = 1.0 if pair == "U" else 0.9
    base = chest if pair == "U" else ribs
    sh_v = Vector(sh)
    a = node(sh_v * 0.82, (1.05 * big, 1.05 * big), base)
    b = node(sh_v, (1.2 * big, 1.05 * big), a)
    c = node(lerp(sh_v, Vector(el), 0.45), (0.95 * big, 0.88 * big), b)
    d = node(el, (0.66 * big, 0.66 * big), c)
    e = node(lerp(Vector(el), Vector(wr), 0.35), (0.78 * big, 0.7 * big), d)
    f = node(wr, (0.45 * big, 0.4 * big), e)
for s, (hip, knee, foot) in LEGS.items():
    a = node(hip, (1.35, 1.35), hips)
    b = node(knee, (0.95, 0.95), a)
    c = node(foot, (0.7, 0.7), b)

me = bpy.data.meshes.new("BodyGraph")
me.from_pydata([p for p, _ in nodes], edges, [])
body = link(bpy.data.objects.new("Body", me))
bpy.context.view_layer.objects.active = body
body.select_set(True)
skin = body.modifiers.new("skin", "SKIN")
skin.branch_smoothing = 0.6
for i, (_, r) in enumerate(nodes):
    sv = me.skin_vertices[0].data[i]
    sv.radius = r
    sv.use_root = i == 0
sub = body.modifiers.new("sub", "SUBSURF")
sub.levels = sub.render_levels = 2
bpy.ops.object.modifier_apply(modifier="skin")
bpy.ops.object.modifier_apply(modifier="sub")
body.data.materials.append(SKIN)
bpy.ops.object.shade_smooth()
# organic lumps
tex = bpy.data.textures.new("lumps", "CLOUDS")
tex.noise_scale = 1.4
disp = body.modifiers.new("lumps", "DISPLACE")
disp.texture = tex
disp.strength = 0.22
disp.mid_level = 0.5
bpy.ops.object.modifier_apply(modifier="lumps")

# ---------------------------------------------------------------- muscles
muscle_parts = []


def muscle(name, c, r, rot=(0, 0, 0), bonename=None):
    o = ellipsoid(name, c, r, SKIN, rot)
    muscle_parts.append((o, bonename))
    return o


for sx in (1, -1):
    s = "L" if sx > 0 else "R"
    muscle("pec", (1.35 * sx, -1.35, 5.0), (1.55, 0.75, 1.05), (0.25, 0, -0.25 * sx), "chest")
    muscle("trap", (1.4 * sx, 0.3, 6.25), (1.3, 1.0, 0.6), (0, 0.3 * sx, 0), "chest")
    for pair, scale in (("U", 1.0), ("D", 0.9)):
        sh, el, wr, tip = [Vector(p) for p in ARMS[(s, pair)]]
        d = (el - sh).normalized()
        delt = sh + d * 0.5 + Vector((0, 0, 0.35))
        muscle("delt", delt, (1.35 * scale, 1.2 * scale, 1.15 * scale), (0, 0, 0), f"arm_{pair}.{s}")
        bic = lerp(sh, el, 0.55) + Vector((0, -0.35, 0.1))
        ang = math.atan2(d.z, d.x)
        muscle("bicep", bic, (1.35 * scale, 0.75 * scale, 0.72 * scale), (0, -ang, 0), f"arm_{pair}.{s}")
        d2 = (wr - el).normalized()
        fore = lerp(el, wr, 0.3) + Vector((0, -0.1, 0.12))
        ang2 = math.atan2(d2.z, d2.x)
        muscle("fore", fore, (1.15 * scale, 0.62 * scale, 0.6 * scale), (0, -ang2, 0), f"forearm_{pair}.{s}")
# abdominal plates
for row in range(3):
    for sx in (1, -1):
        muscle("abs", (0.55 * sx, -1.5 + row * 0.04, 3.6 - row * 0.95), (0.55, 0.32, 0.42), (0, 0, 0), "spine")
muscle("serratus", (0, -1.2, 2.0), (1.1, 0.5, 0.6), (0, 0, 0), "spine")

# ---------------------------------------------------------------- head
head_parts = []


def head_part(o):
    head_parts.append(o)
    return o


H = Vector((0, -0.25, 8.05))  # head centre
head_part(ellipsoid("skull", H, (1.05, 1.15, 1.25), SKIN))
head_part(ellipsoid("jaw", H + Vector((0, -0.35, -0.75)), (0.95, 0.85, 0.65), SKIN))
head_part(ellipsoid("brow", H + Vector((0, -0.85, 0.3)), (1.0, 0.38, 0.28), SKIN, (0.25, 0, 0)))
head_part(ellipsoid("nose", H + Vector((0, -1.15, -0.15)), (0.22, 0.3, 0.42), SKIN, (-0.3, 0, 0)))
for sx in (1, -1):
    head_part(ellipsoid("cheek", H + Vector((0.55 * sx, -0.85, -0.15)), (0.38, 0.3, 0.3), SKIN))
    head_part(ellipsoid("eye", H + Vector((0.4 * sx, -1.02, 0.12)), (0.24, 0.08, 0.11), EYE, (0, 0, -0.25 * sx)))
    head_part(ellipsoid("ear", H + Vector((1.02 * sx, -0.05, 0.0)), (0.14, 0.32, 0.5), SKIN, (0, 0.3 * sx, 0)))
head_part(ellipsoid("mouth", H + Vector((0, -1.0, -0.62)), (0.42, 0.2, 0.16), MOUTH))

# Beard: a fan of drooping, pointed strands from the jaw and cheeks.
import random

random.seed(7)
for i in range(26):
    a = (i / 25 - 0.5) * 2.4  # angle across the jaw
    root = H + Vector((math.sin(a) * 0.95, -0.55 - math.cos(a) * 0.55, -0.45 - abs(a) * 0.15))
    length = 2.3 + random.uniform(-0.3, 0.7) - abs(a) * 0.5
    out = Vector((math.sin(a) * 0.5, -0.35 - 0.3 * random.random(), 0))
    tip = root + out * 0.6 + Vector((random.uniform(-0.2, 0.2), -0.25, -length))
    pts = arc(root, tip, out * 0.35 + Vector((0, -0.2, 0)), 6)
    radii = [0.32 * (1 - t / 5) ** 0.8 + 0.01 for t in range(6)]
    head_part(tube("beard", pts, radii, HAIR, seg=6))
# Moustache
for sx in (1, -1):
    pts = arc(H + Vector((0.12 * sx, -1.18, -0.42)), H + Vector((0.95 * sx, -0.95, -1.35)), Vector((0.35 * sx, -0.25, 0.2)), 6)
    head_part(tube("moustache", pts, [0.14, 0.15, 0.13, 0.1, 0.06, 0.01], HAIR, seg=6))
# Mane: wild strands sweeping back and down from the crown.
for i in range(34):
    a = (i / 33 - 0.5) * 3.6
    up = random.uniform(-0.2, 0.7)
    root = H + Vector((math.sin(a) * 0.85, 0.2 + math.cos(a) * 0.55, 0.55 + up * 0.6))
    back = Vector((math.sin(a) * 1.4, 1.2 + random.uniform(0, 1.0), -2.2 - random.uniform(0, 1.8)))
    tip = root + back
    bend = Vector((math.sin(a) * 0.8, 0.9, 1.0 + up))
    pts = arc(root, tip, bend, 7)
    radii = [0.34 * (1 - t / 6) ** 0.7 + 0.01 for t in range(7)]
    head_part(tube("mane", pts, radii, HAIR, seg=6))
# Horns: ridged, curving out, up and back from the temples.
for sx in (1, -1):
    pts = []
    for k in range(10):
        t = k / 9
        ang = t * 1.9
        pts.append(H + Vector((sx * (0.75 + 1.3 * math.sin(ang * 0.8)), 0.05 + 0.6 * t, 0.85 + 2.4 * t - 0.5 * t * t)))
    head_part(tube("horn", pts, [0.38 * (1 - k / 9) ** 0.9 + 0.015 for k in range(10)], HORN, seg=10))
    # smaller second horn
    pts2 = [H + Vector((sx * (0.45 + 0.6 * t), -0.35 + 0.2 * t, 1.1 + 1.3 * t)) for t in (k / 6 for k in range(7))]
    head_part(tube("horn2", pts2, [0.2 * (1 - k / 6) + 0.01 for k in range(7)], HORN, seg=8))
# Bronze crown band with spikes
crown = []
for k in range(24):
    a = 2 * math.pi * k / 24
    crown.append(H + Vector((math.cos(a) * 1.08, math.sin(a) * 1.18, 0.55)))
crown.append(crown[0])
head_part(tube("crown", crown, [0.12] * len(crown), BRONZE, seg=6, cap=False, flat=1.8))
for k in range(-3, 4):
    a = -math.pi / 2 + k * 0.32
    base = H + Vector((math.cos(a) * 1.1, math.sin(a) * 1.2, 0.6))
    head_part(tube("crownspike", [base, base + Vector((math.cos(a) * 0.15, math.sin(a) * 0.15, 0.8 - abs(k) * 0.15))], [0.13, 0.0], BRONZE, seg=6))

# ---------------------------------------------------------------- hands
hand_parts = {}


def make_hand(s, pair):
    sh, el, wr, tip = [Vector(p) for p in ARMS[(s, pair)]]
    d = (tip - wr).normalized()
    side = Vector((0, -1, 0))  # palm faces forward-ish in rest
    u = d.cross(Vector((0, 1, 0))).normalized()
    if u.length < 0.1:
        u = Vector((1, 0, 0))
    parts = []
    palm_c = wr + d * 0.55
    o = ellipsoid("palm", palm_c, (0.7, 0.32, 0.55), SKIN)
    # orient palm along d
    o.rotation_euler = d.to_track_quat("X", "Z").to_euler()
    bpy.context.view_layer.objects.active = o
    o.location = (0, 0, 0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    o.location = palm_c
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    parts.append(o)
    w = d.cross(Vector((0, 1, 0))).normalized()  # across the knuckles
    curl = Vector((0, -1, 0))
    for f in range(4):
        base = palm_c + d * 0.55 + w * (f - 1.5) * 0.24
        p1 = base + d * 0.42
        p2 = p1 + (d * 0.7 + curl * 0.25).normalized() * 0.36
        p3 = p2 + (d * 0.3 + curl * 0.7).normalized() * 0.3
        parts.append(tube("finger", [base, p1, p2, p3], [0.12, 0.11, 0.09, 0.02], SKIN, seg=6))
    tb = palm_c - d * 0.15 + curl * 0.2 + w * 0.4 * (1 if s == "L" else -1)
    parts.append(tube("thumb", [tb, tb + curl * 0.35 + d * 0.3, tb + curl * 0.55 + d * 0.55], [0.14, 0.11, 0.02], SKIN, seg=6))
    # titan hands read better oversized
    k = 1.55
    for o in parts:
        o.data.transform(o.matrix_world.inverted() @ Matrix.Translation(wr) @ Matrix.Scale(k, 4) @ Matrix.Translation(-wr) @ o.matrix_world)
    hand_parts[f"hand_{pair}.{s}"] = parts


for (s, pair) in ARMS:
    make_hand(s, pair)

# ---------------------------------------------------------------- armour
armour = []  # (object, bone)


def bracer(s, pair):
    sh, el, wr, tip = [Vector(p) for p in ARMS[(s, pair)]]
    a = lerp(el, wr, 0.55)
    b = lerp(el, wr, 0.97)
    k = 0.9 if pair == "U" else 0.82
    o = tube("bracer", [a, lerp(a, b, 0.5), b], [0.72 * k, 0.66 * k, 0.56 * k], BRONZE, seg=14)
    armour.append((o, f"forearm_{pair}.{s}"))
    for t in (0.05, 0.95):
        p = lerp(a, b, t)
        r = tube("bracerrim", [p - (b - a).normalized() * 0.06, p + (b - a).normalized() * 0.06], [0.78 * k, 0.78 * k], BRONZE, seg=14)
        armour.append((r, f"forearm_{pair}.{s}"))
    # armband on the bicep
    p = lerp(sh, el, 0.62)
    q = lerp(sh, el, 0.72)
    armour.append((tube("armband", [p, q], [0.98 * k, 0.95 * k], BRONZE, seg=14), f"arm_{pair}.{s}"))


for key in ARMS:
    bracer(*key)
# Pauldrons on the upper shoulders: layered bronze shells.
for sx in (1, -1):
    s = "L" if sx > 0 else "R"
    sh = Vector(ARMS[(s, "U")][0])
    for k in range(3):
        o = ellipsoid("pauldron", sh + Vector((0.45 * sx + 0.25 * k * sx, 0, 0.95 - k * 0.42)), (1.45 - k * 0.12, 1.35, 0.42), BRONZE, (0, 0.5 * sx + 0.12 * k * sx, 0))
        armour.append((o, f"arm_U.{s}"))
# Chest harness: crossed straps and a sun medallion.
for sx in (1, -1):
    pts = [Vector((2.2 * sx, 0.2, 6.2)), Vector((1.4 * sx, -1.55, 5.2)), Vector((0.3 * sx, -1.95, 3.9)), Vector((-0.9 * sx, -1.85, 2.6)), Vector((-1.9 * sx, -1.2, 1.3))]
    armour.append((tube("strap", pts, [0.16] * 5, BRONZE, seg=6, flat=2.5), "chest"))
med = ellipsoid("medallion", (0, -2.05, 3.55), (0.62, 0.18, 0.62), BRONZE, (0.1, 0, 0))
armour.append((med, "chest"))
armour.append((ellipsoid("gem", (0, -2.2, 3.55), (0.24, 0.1, 0.24), GLOW), "chest"))
# Gorget / collar
collar = [Vector((math.cos(a) * 1.55, 0.1 + math.sin(a) * 1.35, 6.45)) for a in (2 * math.pi * k / 20 for k in range(21))]
armour.append((tube("collar", collar, [0.24] * 21, BRONZE, seg=6, cap=False, flat=1.6), "chest"))
# Belt with a big front plate and hanging lappets
belt = [Vector((math.cos(a) * 2.25, 0.05 + math.sin(a) * 1.75, 0.55)) for a in (2 * math.pi * k / 28 for k in range(29))]
armour.append((tube("belt", belt, [0.42] * 29, BRONZE, seg=6, cap=False, flat=0.45), "root"))
plate = ellipsoid("beltplate", (0, -1.85, 0.35), (1.0, 0.3, 1.0), BRONZE, (0.15, 0, 0))
armour.append((plate, "root"))
for k in range(-2, 3):
    x = k * 0.48
    pts = [Vector((x, -1.85, -0.2)), Vector((x * 1.05, -2.0, -1.4)), Vector((x * 1.1, -2.05, -2.7))]
    armour.append((tube("lappet", pts, [0.26, 0.24, 0.2], BRONZE, seg=4, flat=0.3), "root"))
# Tattered cloth skirt
for k in range(22):
    a = 2 * math.pi * k / 22
    r = 2.35
    top = Vector((math.cos(a) * r, math.sin(a) * r * 0.78, 0.2))
    low = Vector((math.cos(a) * (r + 0.9), math.sin(a) * (r + 0.7) * 0.78, -3.5 - random.uniform(0, 1.5)))
    side = Vector((-math.sin(a), math.cos(a), 0))
    out = Vector((math.cos(a), math.sin(a), 0))
    pts = [top, lerp(top, low, 0.35) + out * 0.25, lerp(top, low, 0.7) + out * 0.1, low]
    armour.append((ribbon("skirt", pts, [0.75, 0.8, 0.7, 0.25], side, out, CLOTH), "root"))

# ---------------------------------------------------------------- weapons


def trident():
    parts = []
    L = 15.0
    parts.append(tube("shaft", [(0, 0, -L * 0.45), (0, 0, L * 0.55)], [0.16, 0.16], BRONZE, seg=10))
    top = L * 0.55
    for z in (-L * 0.45, top - 0.15):
        parts.append(tube("ferrule", [(0, 0, z - 0.15), (0, 0, z + 0.25)], [0.26, 0.26], BRONZE, seg=10))
    # grip wraps
    for k in range(6):
        z = -0.9 + k * 0.32
        parts.append(tube("wrap", [(0, 0, z), (0, 0, z + 0.14)], [0.2, 0.2], STEEL, seg=8))
    # crossbar sweeping into the side prongs
    for sx in (1, -1):
        pts = arc((0, 0, top), (sx * 1.6, 0, top + 2.6), (sx * 0.9, 0, -0.6), 9)
        pts += [Vector((sx * 1.45, 0, top + 3.3))]
        parts.append(tube("prong", pts, [0.2, 0.2, 0.19, 0.18, 0.17, 0.15, 0.13, 0.1, 0.06, 0.0], STEEL, seg=8, flat=0.55))
        # barb
        b0 = Vector((sx * 1.5, 0, top + 2.4))
        parts.append(tube("barb", [b0, b0 + Vector((sx * 0.45, 0, -0.55))], [0.12, 0.0], STEEL, seg=6))
    parts.append(tube("prong", [(0, 0, top), (0, 0, top + 2.4), (0, 0, top + 4.2)], [0.24, 0.2, 0.0], STEEL, seg=8, flat=0.5))
    parts.append(tube("edge", [(0, 0.0, top + 0.3), (0, 0, top + 3.9)], [0.07, 0.03], GLOW, seg=6))
    return parts


def spear():
    parts = []
    L = 12.0
    parts.append(tube("shaft", [(0, 0, -L * 0.35), (0, 0, L * 0.6)], [0.14, 0.14], BRONZE, seg=10))
    top = L * 0.6
    blade = [(0, 0, top), (0, 0, top + 0.6), (0, 0, top + 1.6), (0, 0, top + 2.8), (0, 0, top + 3.6)]
    parts.append(tube("blade", blade, [0.25, 0.55, 0.62, 0.35, 0.0], STEEL, seg=8, flat=0.18))
    parts.append(tube("edge", [(0, 0, top + 0.4), (0, 0, top + 3.4)], [0.06, 0.02], GLOW, seg=6))
    for sx in (1, -1):
        parts.append(tube("guard", arc((0, 0, top), (sx * 0.9, 0, top - 0.6), (sx * 0.2, 0, 0.3), 5), [0.16, 0.14, 0.12, 0.08, 0.0], BRONZE, seg=6))
    for k in range(5):
        z = -0.8 + k * 0.3
        parts.append(tube("wrap", [(0, 0, z), (0, 0, z + 0.13)], [0.18, 0.18], STEEL, seg=8))
    return parts


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    return o


# ---------------------------------------------------------------- skinning
def weight_all(o, bone_name):
    vg = o.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(o.data.vertices))), 1.0, "REPLACE")


# Body: automatic weights.
bpy.ops.object.select_all(action="DESELECT")
body.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type="ARMATURE_AUTO")

# Rigid parts get a single full-weight group, then join into the body mesh.
rigid = []
for o, bn in muscle_parts:
    weight_all(o, bn)
    rigid.append(o)
for o in head_parts:
    weight_all(o, "head")
    rigid.append(o)
for bn, parts in hand_parts.items():
    for o in parts:
        weight_all(o, bn)
        rigid.append(o)
for o, bn in armour:
    weight_all(o, bn)
    rigid.append(o)
# Muscles blend into the auto-weighted hull better if they share the hull's
# weights; copy them from the nearest body vertex instead of rigid binding.
from mathutils.kdtree import KDTree

kd = KDTree(len(body.data.vertices))
for v in body.data.vertices:
    kd.insert(v.co, v.index)
kd.balance()
names = {g.index: g.name for g in body.vertex_groups}
for o, bn in muscle_parts:
    for g in list(o.vertex_groups):
        o.vertex_groups.remove(g)
    groups = {}
    for v in o.data.vertices:
        co, idx, _ = kd.find(o.matrix_world @ v.co)
        for ge in body.data.vertices[idx].groups:
            nm = names[ge.group]
            if nm not in groups:
                groups[nm] = o.vertex_groups.new(name=nm)
            groups[nm].add([v.index], ge.weight, "REPLACE")

bpy.ops.object.select_all(action="DESELECT")
for o in rigid:
    o.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
body = bpy.context.object
body.name = "VritraBody"
# Baked cavity shading into vertex colours (exported as COLOR_0).
bpy.ops.object.mode_set(mode="VERTEX_PAINT")
bpy.ops.paint.vertex_color_dirt(blur_strength=1.0, blur_iterations=2, clean_angle=180, dirt_angle=70, dirt_only=False)
bpy.ops.object.mode_set(mode="OBJECT")

# Weapons parented to the hand bones.
arm_data.bones.active = None


def to_bone(objs, bone_name, name, grip, shaft_dir, blade_up):
    o = join(objs, name)
    # Build an orientation: weapon +Z -> shaft_dir, weapon +X -> blade_up projected
    z = Vector(shaft_dir).normalized()
    x = (Vector(blade_up) - z * Vector(blade_up).dot(z)).normalized()
    y = z.cross(x)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = grip
    o.matrix_world = m
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    arm_data.bones.active = arm_data.bones[bone_name]
    bpy.ops.object.parent_set(type="BONE", keep_transform=True)
    return o


def hand_frame(s, pair):
    """Grip point and rest axes of a hand bone: the weapon shaft runs along the
    bone's local X so a pose's twist hint for the hand aims the weapon."""
    m = arm_data.bones[f"hand_{pair}.{s}"].matrix_local
    x, y, z = (m.col[i].xyz.normalized() for i in range(3))
    return m.translation + y * 0.6, x, y, z


g, x, y, z = hand_frame("R", "D")
weapon_t = to_bone(trident(), "hand_D.R", "Trident", g + z * 0.2, x, -y)
g, x, y, z = hand_frame("L", "D")
weapon_s = to_bone(spear(), "hand_D.L", "Spear", g + z * 0.2, x, -y)

# ---------------------------------------------------------------- posing
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="POSE")
pb = rig.pose.bones
for p in pb:
    p.rotation_mode = "QUATERNION"
REST = {b.name: b.matrix_local.copy() for b in arm_data.bones}
ORDER = [b.name for b in arm_data.bones]  # parents precede children


def aim(name, direction, twist_hint=None):
    """Armature-space matrix for bone `name` pointing along `direction`."""
    rest = REST[name]
    ry = rest.col[1].xyz.normalized()
    rx = rest.col[0].xyz.normalized()
    y = Vector(direction).normalized()
    if twist_hint is None:
        q = ry.rotation_difference(y)
        x = q @ rx
    else:
        x = Vector(twist_hint)
    x = (x - y * x.dot(y)).normalized()
    z = x.cross(y)
    return Matrix((x, y, z)).transposed()


def apply_pose(pose, root_loc=(0, 0, 0), root_rot=(0, 0, 0)):
    """pose: {bone: direction | (direction, twist_hint)} in armature space."""
    for p in pb:
        p.rotation_quaternion = (1, 0, 0, 0)
        p.location = (0, 0, 0)
    bpy.context.view_layer.update()
    pb["root"].location = Vector(root_loc)
    from mathutils import Euler

    pb["root"].rotation_quaternion = Euler(root_rot).to_quaternion()
    bpy.context.view_layer.update()
    for name in ORDER:
        if name not in pose:
            continue
        spec = pose[name]
        direction, hint = (spec if isinstance(spec, tuple) and len(spec) == 2 and not isinstance(spec[0], (int, float)) else (spec, None))
        rot = aim(name, direction, hint)
        cur = pb[name].matrix.copy()
        m = rot.to_4x4()
        m.translation = cur.translation
        pb[name].matrix = m
        bpy.context.view_layer.update()


def key_all(frame):
    for p in pb:
        p.keyframe_insert("rotation_quaternion", frame=frame)
        if p.name == "root":
            p.keyframe_insert("location", frame=frame)


def V(*a):
    return Vector(a)


# Directions: -Y is toward the player, +X is the titan's left, +Z up.
IDLE = {
    "spine": V(0, -0.05, 1),
    "chest": V(0, -0.12, 1),
    "neck": V(0, -0.2, 1),
    "head": V(0, -0.12, 1),
    "arm_U.L": V(0.8, -0.1, 0.6),
    "forearm_U.L": V(0.3, -0.35, 0.9),
    "hand_U.L": (V(0.15, -0.3, 0.95), V(1, 0, 0)),
    "arm_U.R": V(-0.8, -0.1, 0.6),
    "forearm_U.R": V(-0.3, -0.35, 0.9),
    "hand_U.R": (V(-0.15, -0.3, 0.95), V(1, 0, 0)),
    # lower right arm levels the trident across the body toward his right
    "arm_D.R": V(-0.55, -0.35, -0.75),
    "forearm_D.R": V(0.25, -0.9, 0.15),
    "hand_D.R": (V(0.3, -0.9, 0.1), V(-0.8, -0.2, 0.55)),
    # lower left arm holds the spear upright out to his left
    "arm_D.L": V(0.75, -0.15, -0.6),
    "forearm_D.L": V(0.35, -0.55, 0.75),
    "hand_D.L": (V(0.3, -0.95, 0.0), V(0.25, 0.1, 0.95)),
}


def variant(base, **over):
    p = dict(base)
    for k, v in over.items():
        p[k.replace("__", ".")] = v
    return p


BREATHE = variant(
    IDLE,
    chest=V(0, -0.05, 1),
    head=V(0.08, -0.2, 1),
    arm_U__L=V(0.78, -0.05, 0.66),
    forearm_U__L=V(0.25, -0.25, 0.95),
    arm_U__R=V(-0.82, -0.15, 0.55),
    forearm_U__R=V(-0.35, -0.4, 0.85),
)
# Sweep (lightning strike): right upper arm rears back, then sweeps down at the player.
SWEEP_WIND = variant(
    IDLE,
    chest=V(-0.12, 0.1, 1),
    head=V(-0.05, -0.15, 1),
    arm_U__R=V(-0.7, 0.45, 0.6),
    forearm_U__R=V(-0.15, 0.3, 1),
    hand_U__R=(V(-0.05, 0.2, 1), V(1, 0, 0)),
)
SWEEP_HIT = variant(
    IDLE,
    chest=V(0.15, -0.3, 1),
    head=V(0.05, -0.45, 0.9),
    arm_U__R=V(-0.3, -0.9, 0.1),
    forearm_U__R=V(0.05, -1, -0.15),
    hand_U__R=(V(0.05, -1, -0.2), V(1, 0, 0)),
)
# Slam (wave): all arms high overhead, then crashing down into the sea.
SLAM_UP = variant(
    IDLE,
    spine=V(0, 0.1, 1),
    chest=V(0, 0.25, 1),
    head=V(0, -0.05, 1),
    arm_U__L=V(0.45, 0.1, 0.9),
    forearm_U__L=V(0.1, 0.05, 1),
    hand_U__L=(V(0, 0, 1), V(1, 0, 0)),
    arm_U__R=V(-0.45, 0.1, 0.9),
    forearm_U__R=V(-0.1, 0.05, 1),
    hand_U__R=(V(0, 0, 1), V(1, 0, 0)),
    arm_D__R=V(-0.7, 0.0, 0.7),
    forearm_D__R=V(-0.3, -0.2, 0.95),
    hand_D__R=(V(-0.2, -0.3, 0.95), V(0.95, 0, 0.2)),
    arm_D__L=V(0.7, 0.0, 0.7),
    forearm_D__L=V(0.3, -0.2, 0.95),
    hand_D__L=(V(0.2, -0.3, 0.95), V(0.2, -0.95, 0.2)),
)
SLAM_DOWN = variant(
    IDLE,
    spine=V(0, -0.35, 0.95),
    chest=V(0, -0.6, 0.8),
    neck=V(0, -0.5, 0.85),
    head=V(0, -0.55, 0.8),
    arm_U__L=V(0.55, -0.75, -0.3),
    forearm_U__L=V(0.25, -0.5, -0.85),
    hand_U__L=(V(0.1, -0.4, -0.9), V(1, 0, 0)),
    arm_U__R=V(-0.55, -0.75, -0.3),
    forearm_U__R=V(-0.25, -0.5, -0.85),
    hand_U__R=(V(-0.1, -0.4, -0.9), V(1, 0, 0)),
    arm_D__R=V(-0.5, -0.6, -0.6),
    forearm_D__R=V(-0.1, -0.7, -0.7),
    hand_D__R=(V(0, -0.6, -0.8), V(-0.9, 0, 0.3)),
    arm_D__L=V(0.5, -0.6, -0.6),
    forearm_D__L=V(0.1, -0.7, -0.7),
    hand_D__L=(V(0, -0.6, -0.8), V(0.3, -0.9, 0.2)),
)
STAGGER = variant(
    IDLE,
    spine=V(0, 0.25, 1),
    chest=V(0.1, 0.45, 0.9),
    head=V(0.15, 0.4, 0.9),
    arm_U__L=V(0.9, 0.3, 0.2),
    arm_U__R=V(-0.9, 0.3, 0.3),
)
FALLEN = variant(
    STAGGER,
    spine=V(0, 0.6, 0.8),
    chest=V(0, 0.8, 0.6),
    head=V(0, 0.8, 0.5),
    arm_U__L=V(0.8, 0.5, 0.3),
    arm_U__R=V(-0.8, 0.5, 0.3),
)

ACTIONS = []


def action(name, keys, loop=False):
    """keys: [(frame, pose, root_loc, root_rot)]"""
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data_create()
    rig.animation_data.action = act
    for frame, pose, loc, rot in keys:
        apply_pose(pose, loc, rot)
        key_all(frame)
    # stash in the NLA so the exporter sees every action
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, int(keys[0][0]), act)
    track.mute = True
    rig.animation_data.action = None
    ACTIONS.append(act)
    return act


Z0 = (0, 0, 0)
# Idle: 4 s heave with the swell; chest rises, upper arms flex.
action(
    "idle",
    [
        (1, IDLE, (0, 0, 0.0), (0.02, 0, 0)),
        (31, BREATHE, (0, 0, 0.45), (-0.01, 0.015, 0.02)),
        (61, IDLE, (0, 0, -0.1), (0.02, -0.015, 0)),
        (91, BREATHE, (0, 0, 0.35), (0.0, 0.01, -0.02)),
        (121, IDLE, (0, 0, 0.0), (0.02, 0, 0)),
    ],
    loop=True,
)
# Sweep: wind-up 0..1.25 s (telegraph), strike at 1.25 s, recover to 2 s.
action(
    "sweep",
    [
        (1, IDLE, Z0, (0.02, 0, 0)),
        (30, SWEEP_WIND, (0, 0, 0.3), (-0.03, 0, 0.25)),
        (38, SWEEP_WIND, (0, 0, 0.35), (-0.04, 0, 0.28)),
        (44, SWEEP_HIT, (0, -0.4, 0.0), (0.08, 0, -0.3)),
        (61, IDLE, Z0, (0.02, 0, 0)),
    ],
)
# Slam: arms rise over 2.3 s (telegraph), slam at 2.3 s, recover by 3.8 s.
action(
    "slam",
    [
        (1, IDLE, Z0, (0.02, 0, 0)),
        (40, SLAM_UP, (0, 0.3, 0.9), (-0.08, 0, 0)),
        (66, SLAM_UP, (0, 0.4, 1.3), (-0.12, 0, 0)),
        (72, SLAM_DOWN, (0, -0.8, -1.6), (0.2, 0, 0)),
        (100, SLAM_DOWN, (0, -0.7, -1.4), (0.18, 0, 0)),
        (115, IDLE, Z0, (0.02, 0, 0)),
    ],
)
action(
    "stagger",
    [
        (1, IDLE, Z0, (0.02, 0, 0)),
        (8, STAGGER, (0, 0.7, -0.3), (-0.12, 0, 0.05)),
        (28, IDLE, Z0, (0.02, 0, 0)),
    ],
)
action(
    "defeated",
    [
        (1, STAGGER, Z0, (-0.05, 0, 0)),
        (30, FALLEN, (0, 2.0, -3.0), (-0.35, 0, 0.1)),
        (90, FALLEN, (0, 4.5, -14.0), (-0.6, 0, 0.2)),
    ],
)
bpy.ops.object.mode_set(mode="OBJECT")
apply_pose(IDLE)

# ---------------------------------------------------------------- preview
if PREVIEW:
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.render.resolution_x, scene.render.resolution_y = 1000, 1000
    cam_data = bpy.data.cameras.new("cam")
    cam = link(bpy.data.objects.new("cam", cam_data))
    cam_data.lens = 50
    scene.camera = cam
    bpy.context.view_layer.objects.active = rig
    for label, pose, view in (
        ("rest", {}, (0, -34, 4)),
        ("idle", IDLE, (12, -34, 6)),
        ("slam", SLAM_UP, (10, -40, 6)),
        ("down", SLAM_DOWN, (10, -40, 6)),
        ("sweep", SWEEP_WIND, (-14, -38, 6)),
        ("side", IDLE, (40, -6, 4)),
    ):
        bpy.ops.object.mode_set(mode="POSE")
        apply_pose(pose)
        bpy.ops.object.mode_set(mode="OBJECT")
        cam.location = view
        d = Vector((0, 0, 3.5)) - Vector(view)
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(PREVIEW_DIR, f"vritra-{label}.png")
        bpy.ops.render.render(write_still=True)
    bpy.ops.object.mode_set(mode="POSE")
    apply_pose(IDLE)
    bpy.ops.object.mode_set(mode="OBJECT")

# ---------------------------------------------------------------- export
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    use_selection=False,
    export_apply=False,
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_force_sampling=True,
    export_frame_range=False,
    export_skins=True,
    export_morph=False,
    export_yup=True,
    export_vertex_color="ACTIVE",
    export_all_vertex_colors=False,
)
print("wrote", OUT, "tris", sum(len(p.vertices) - 2 for p in body.data.polygons))
