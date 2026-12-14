"""Procedural build of "Asura Mahishasura, the Horns of the Abyss".

An original buffalo-headed demon for the mill boss arena: metaball body,
tube-built horns, strand mane, bronze armour, a spiked mace and a crescent
cleaver, skinned to a small armature with idle / walk / stomp / slam /
stagger / death clips.

  /Applications/Blender.app/Contents/MacOS/Blender -b -P arenas/mill/scripts/mahishasura.py
  (append `-- --preview DIR` to also render workbench previews)

Writes public/arenas/mill/mahishasura.glb. Materials are named; the game
replaces them with its own (lava-cracked skin etc.), so only base colours
matter here. Blender axes: Z up, the demon faces -Y. The character's right
(mace hand) is -X.
"""

import bpy, bmesh, math, os, random, sys
from mathutils import Vector, Matrix, Quaternion, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT = os.path.join(ROOT, "public", "arenas", "mill", "mahishasura.glb")
argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
PREVIEW = argv[argv.index("--preview") + 1] if "--preview" in argv else None
rng = random.Random(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30

# ---------------------------------------------------------------- skeleton
# name: (head, tail, parent, radius used for skin weights)
BONES = {
    "root": ((0, 0, 0), (0, 0, 0.6), None, 0),
    "hips": ((0, 0.1, 3.0), (0, 0.05, 3.8), "root", 0.75),
    "spine": ((0, 0.05, 3.8), (0, 0.0, 4.7), "hips", 0.8),
    "chest": ((0, 0.0, 4.7), (0, -0.15, 5.6), "spine", 0.95),
    "neck": ((0, -0.15, 5.6), (0, -0.5, 6.05), "chest", 0.45),
    "head": ((0, -0.5, 6.05), (0, -1.3, 6.15), "neck", 0.45),
    "tail1": ((0, 0.6, 3.05), (0, 1.25, 2.6), "hips", 0.12),
    "tail2": ((0, 1.25, 2.6), (0, 1.6, 1.8), "tail1", 0.1),
    "tail3": ((0, 1.6, 1.8), (0, 1.7, 1.0), "tail2", 0.08),
}
for s, x in (("L", 1), ("R", -1)):
    BONES.update(
        {
            f"clavicle.{s}": ((0.3 * x, 0.05, 5.35), (1.15 * x, 0.1, 5.5), "chest", 0.5),
            f"upperarm.{s}": ((1.15 * x, 0.1, 5.5), (1.65 * x, 0.0, 4.25), f"clavicle.{s}", 0.42),
            f"forearm.{s}": ((1.65 * x, 0.0, 4.25), (1.9 * x, -0.4, 3.15), f"upperarm.{s}", 0.36),
            f"hand.{s}": ((1.9 * x, -0.4, 3.15), (1.98 * x, -0.55, 2.7), f"forearm.{s}", 0.3),
            f"thigh.{s}": ((0.62 * x, 0.1, 3.0), (0.78 * x, -0.25, 1.65), "hips", 0.5),
            f"shin.{s}": ((0.78 * x, -0.25, 1.65), (0.84 * x, 0.12, 0.42), f"thigh.{s}", 0.36),
            f"foot.{s}": ((0.84 * x, 0.12, 0.42), (0.84 * x, -0.32, 0.06), f"shin.{s}", 0.3),
        }
    )
# Marker bone at the mace head: the game reads its world position at impact.
BONES["mace_tip"] = ((-2.05, -1.55, 0.85), (-2.05, -1.55, 1.25), "hand.R", 0)

arm_data = bpy.data.armatures.new("MahishasuraRig")
rig = bpy.data.objects.new("Mahishasura", arm_data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for name, (h, t, parent, _) in BONES.items():
    b = arm_data.edit_bones.new(name)
    b.head, b.tail = Vector(h), Vector(t)
    b.align_roll(Vector((0, -1, 0)) if abs(Vector(t)[1] - Vector(h)[1]) < 0.5 * (Vector(t) - Vector(h)).length else Vector((0, 0, 1)))
for name, (_, _, parent, _) in BONES.items():
    if parent:
        b = arm_data.edit_bones[name]
        b.parent = arm_data.edit_bones[parent]
        b.use_connect = (b.head - b.parent.tail).length < 1e-4
arm_data.edit_bones["mace_tip"].use_deform = False
arm_data.edit_bones["root"].use_deform = False
bpy.ops.object.mode_set(mode="OBJECT")


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length


DEFORM = [n for n, v in BONES.items() if v[3] > 0]


def skin_weights(obj, allowed=None):
    """Inverse-distance weights to the nearest bone segments."""
    names = allowed or DEFORM
    groups = {n: obj.vertex_groups.new(name=n) for n in names}
    segs = {n: (Vector(BONES[n][0]), Vector(BONES[n][1]), BONES[n][3]) for n in names}
    for v in obj.data.vertices:
        p = obj.matrix_world @ v.co
        ws = []
        for n, (a, b, r) in segs.items():
            d = max(seg_dist(p, a, b) - r, 0.03)
            ws.append((1.0 / d**4, n))
        ws.sort(reverse=True)
        ws = ws[:3]
        total = sum(w for w, _ in ws)
        for w, n in ws:
            if w / total > 0.02:
                groups[n].add([v.index], w / total, "REPLACE")


def rigid(obj, bone):
    obj.vertex_groups.new(name=bone).add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


# ---------------------------------------------------------------- materials
def material(name, color, metal=0.0, rough=0.6, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = (*color, 1)
    m.metallic = metal
    m.roughness = rough
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Metallic"].default_value = metal
    p.inputs["Roughness"].default_value = rough
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1)
        p.inputs["Emission Strength"].default_value = 4.0
    return m


MAT = {
    "Skin": material("Skin", (0.09, 0.085, 0.085), rough=0.55),
    "Bronze": material("Bronze", (0.55, 0.38, 0.16), metal=1, rough=0.38),
    "Horn": material("Horn", (0.32, 0.29, 0.25), rough=0.5),
    "Hair": material("Hair", (0.12, 0.085, 0.06), rough=0.8),
    "Cloth": material("Cloth", (0.2, 0.15, 0.11), rough=0.9),
    "Eyes": material("Eyes", (1, 0.45, 0.1), emit=(1, 0.35, 0.05)),
    "Iron": material("Iron", (0.17, 0.14, 0.12), metal=0.8, rough=0.55),
    "Steel": material("Steel", (0.45, 0.43, 0.4), metal=1, rough=0.3),
    "Hoof": material("Hoof", (0.06, 0.05, 0.045), rough=0.45),
    "Wood": material("Wood", (0.25, 0.15, 0.08), rough=0.7),
}


def new_obj(name, bm, mat):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(MAT[mat])
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return o


# ---------------------------------------------------------------- body (metaballs)
mb = bpy.data.metaballs.new("BodyMeta")
mb.resolution = 0.045
mb.render_resolution = 0.045
mb.threshold = 0.22
mbo = bpy.data.objects.new("BodyMeta", mb)
scene.collection.objects.link(mbo)


GROW = 1.3  # at threshold 0.22 a lone element's surface sits at ~0.72 x radius


def blob(c, r, q=None, kind="ELLIPSOID", stiff=2.0):
    e = mb.elements.new(type=kind)
    e.co = Vector(c)
    e.radius = 1.0
    e.size_x, e.size_y, e.size_z = (k * GROW for k in r)
    e.stiffness = stiff
    if q:
        e.rotation = q


def capsule(a, b, r, stiff=2.0):
    a, b = Vector(a), Vector(b)
    d = b - a
    e = mb.elements.new(type="CAPSULE")
    e.co = (a + b) / 2
    e.radius = r * GROW
    e.size_x = d.length / 2
    e.stiffness = stiff
    e.rotation = Vector((1, 0, 0)).rotation_difference(d.normalized())


def B(n, i):
    return Vector(BONES[n][i])


# torso
blob((0, 0.1, 3.15), (0.95, 0.68, 0.6))
blob((0, 0.0, 3.85), (0.85, 0.62, 0.62))
blob((0, -0.05, 4.85), (1.2, 0.85, 0.85))
for x in (1, -1):
    blob((0.5 * x, -0.62, 5.0), (0.62, 0.38, 0.48))  # pecs
    blob((1.18 * x, 0.02, 5.35), (0.62, 0.6, 0.62))  # deltoids
    blob((0.45 * x, -0.55, 4.25), (0.3, 0.25, 0.25))  # abs
    blob((0.45 * x, -0.55, 3.85), (0.28, 0.24, 0.22))
    blob((0.55 * x, 0.55, 3.1), (0.5, 0.45, 0.5))  # glutes
    blob((0.95 * x, -0.1, 4.6), (0.3, 0.45, 0.6))  # lats
blob((0, 0.3, 5.5), (0.95, 0.62, 0.55))  # trapezius hump
for x in (1, -1):
    blob((0.55 * x, -0.25, 5.75), (0.45, 0.4, 0.35))  # neck slabs
    blob((0.85 * x, -0.45, 4.35), (0.25, 0.3, 0.45))  # serratus
    blob((0.7 * x, -0.35, 3.75), (0.35, 0.35, 0.35))  # obliques
capsule((0, -0.05, 5.45), (0, -0.5, 6.0), 0.52)
# arms and legs
for s, x in (("L", 1), ("R", -1)):
    capsule(B(f"upperarm.{s}", 0), B(f"upperarm.{s}", 1), 0.42)
    mid = B(f"upperarm.{s}", 0).lerp(B(f"upperarm.{s}", 1), 0.5)
    blob(mid + Vector((0.05 * x, -0.28, 0)), (0.38, 0.36, 0.5))  # bicep
    blob(mid + Vector((0.05 * x, 0.25, 0)), (0.36, 0.34, 0.48))  # tricep
    fa, fb = B(f"forearm.{s}", 0), B(f"forearm.{s}", 1)
    capsule(fa, fa.lerp(fb, 0.45), 0.42)
    capsule(fa.lerp(fb, 0.4), fb, 0.3)
    blob(fa.lerp(fb, 0.3) + Vector((0.12 * x, -0.12, 0)), (0.36, 0.34, 0.5))  # forearm flexors
    hb = B(f"hand.{s}", 0).lerp(B(f"hand.{s}", 1), 0.45)
    blob(hb, (0.3, 0.34, 0.36))
    ta, tb = B(f"thigh.{s}", 0), B(f"thigh.{s}", 1)
    capsule(ta, tb, 0.55)
    blob(ta.lerp(tb, 0.45) + Vector((0, -0.25, 0)), (0.48, 0.45, 0.7))  # quads
    sa, sb = B(f"shin.{s}", 0), B(f"shin.{s}", 1)
    capsule(sa, sb, 0.34)
    blob(sa.lerp(sb, 0.3) + Vector((0, 0.22, 0)), (0.38, 0.4, 0.55))  # calves
# head: broad buffalo skull, heavy brow, long muzzle, under-jaw.
# Authored small, then scaled about the top of the neck.
HS, HP = 1.28, Vector((0, -0.45, 6.0))


def H(c):
    return HP + (Vector(c) - HP) * HS


def HR(r):
    return tuple(k * HS for k in r)


blob(H((0, -0.62, 6.35)), HR((0.52, 0.52, 0.46)))
blob(H((0, -0.88, 6.5)), HR((0.56, 0.24, 0.17)))  # brow
capsule(H((0, -0.9, 6.22)), H((0, -1.32, 5.88)), 0.32 * HS)
blob(H((0, -1.38, 5.82)), HR((0.36, 0.26, 0.27)))  # muzzle
for x in (1, -1):
    blob(H((0.3 * x, -0.88, 6.12)), HR((0.22, 0.25, 0.24)))  # cheeks
    blob(H((0.17 * x, -1.52, 5.86)), HR((0.11, 0.08, 0.09)))  # nostril rims
capsule(H((0, -0.66, 5.86)), H((0, -1.15, 5.5)), 0.2 * HS)  # dropped jaw

bpy.context.view_layer.objects.active = mbo
mbo.select_set(True)
bpy.ops.object.convert(target="MESH")
body = bpy.context.view_layer.objects.active
body.name = "Body"
body.data.materials.clear()
body.data.materials.append(MAT["Skin"])
dec = body.modifiers.new("dec", "DECIMATE")
dec.ratio = min(1.0, 22000 / max(1, len(body.data.polygons)))
bpy.ops.object.modifier_apply(modifier="dec")
for p in body.data.polygons:
    p.use_smooth = True
print("body faces", len(body.data.polygons))

parts = {k: [] for k in MAT}


def add(obj, mat, bone=None):
    if bone:
        rigid(obj, bone)
    parts[mat].append(obj)


# ---------------------------------------------------------------- helpers
def tube(path, radii, sides=10, ridge=0.0, name="tube"):
    """Rings along a polyline; radii per point; optional ring ridges."""
    bm = bmesh.new()
    rings = []
    n = len(path)
    for i, p in enumerate(path):
        p = Vector(p)
        t = (Vector(path[min(i + 1, n - 1)]) - Vector(path[max(i - 1, 0)])).normalized()
        a = t.orthogonal().normalized()
        b = t.cross(a)
        r = radii[i] * (1 + (ridge if i % 2 else 0))
        rings.append([bm.verts.new(p + (a * math.cos(k / sides * 6.283) + b * math.sin(k / sides * 6.283)) * r) for k in range(sides)])
    for i in range(n - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            bm.faces.new((rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]))
    tip = bm.verts.new(Vector(path[-1]) + (Vector(path[-1]) - Vector(path[-2])).normalized() * radii[-1])
    for k in range(sides):
        bm.faces.new((rings[-1][k], rings[-1][(k + 1) % sides], tip))
    bm.faces.new(list(reversed(rings[0])))
    for f in bm.faces:
        f.smooth = True
    return bm


def bezier(p0, p1, p2, p3, n):
    out = []
    for i in range(n):
        t = i / (n - 1)
        u = 1 - t
        out.append(Vector(p0) * u**3 + Vector(p1) * 3 * u * u * t + Vector(p2) * 3 * u * t * t + Vector(p3) * t**3)
    return out


def prim(kind, loc, scale=(1, 1, 1), rot=(0, 0, 0), **kw):
    getattr(bpy.ops.mesh, "primitive_" + kind + "_add")(location=loc, rotation=rot, **kw)
    o = bpy.context.active_object
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    for p in o.data.polygons:
        p.use_smooth = kind not in ("cube",)
    return o


# ---------------------------------------------------------------- horns, eyes, ears, nose ring
for x in (1, -1):
    path = [H(p) for p in bezier((0.4 * x, -0.62, 6.62), (1.25 * x, -0.45, 6.6), (1.65 * x, -0.55, 7.25), (1.15 * x, -0.95, 7.75), 18)]
    radii = [(0.24 * (1 - i / 17) ** 0.8 + 0.015) * HS for i in range(18)]
    add(new_obj("Horn", tube(path, radii, 12, ridge=0.05), "Horn"), "Horn", "head")
    add(prim("uv_sphere", H((0.27 * x, -1.04, 6.36)), HR((0.09, 0.07, 0.06)), segments=12, ring_count=8), "Eyes", "head")
    ear = prim("uv_sphere", H((0.68 * x, -0.5, 6.38)), HR((0.32, 0.09, 0.13)), (0, 0.35 * x, 0.3 * x), segments=12, ring_count=8)
    add(ear, "Skin", "head")
    for k, (fx, fz) in enumerate(((0.2, 5.62), (0.1, 5.58))):  # fangs
        add(prim("cone", H((fx * x, -1.32 + 0.1 * k, fz + 0.1)), HR((1, 1, 1)), (math.radians(165), 0, 0), vertices=6, radius1=0.04, depth=0.2), "Horn", "head")
ring = prim("torus", H((0, -1.6, 5.74)), (HS, HS, HS), (math.radians(80), 0, 0), major_radius=0.13, minor_radius=0.025, major_segments=20, minor_segments=6)
add(ring, "Bronze", "head")


# ---------------------------------------------------------------- hair strands
def strands(count, sample, length, droop, width, bone_of, mat="Hair"):
    bm = bmesh.new()
    owners = []
    for _ in range(count):
        root, normal = sample()
        L = length * (0.6 + 0.8 * rng.random())
        d0 = (normal + Vector((rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), 0))).normalized()
        pts = []
        p = root.copy()
        d = d0
        for i in range(5):
            pts.append(p.copy())
            d = (d + Vector((0, 0, -droop))).normalized()
            p = p + d * (L / 4)
        side = d0.cross(Vector((0, 0, 1)))
        if side.length < 0.1:
            side = Vector((1, 0, 0))
        side.normalize()
        prev = None
        for i, q in enumerate(pts):
            w = width * (1 - i / 4) + 0.004
            off = d0.cross(side).normalized() * w * 0.6
            ring = [bm.verts.new(q + side * w), bm.verts.new(q - side * w), bm.verts.new(q + off)]
            if prev:
                for k in range(3):
                    k2 = (k + 1) % 3
                    bm.faces.new((prev[k], prev[k2], ring[k2], ring[k]))
            prev = ring
        owners.append((bone_of(root), 15))
    o = new_obj("Hair", bm, mat)
    # per-strand rigid weights
    vg = {}
    vi = 0
    for bone, n in owners:
        if bone not in vg:
            vg[bone] = o.vertex_groups.new(name=bone)
        vg[bone].add(list(range(vi, vi + n)), 1.0, "REPLACE")
        vi += n
    parts[mat].append(o)


def on_ellipsoid(c, r, zmin=-1, ymin=-1, ymax=1, xmin=0):
    def f():
        while True:
            v = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
            if v.z >= zmin and ymin <= v.y <= ymax and abs(v.x) >= xmin:
                return Vector(c) + Vector((v.x * r[0], v.y * r[1], v.z * r[2])), v

    return f


# mane: crown, nape, shoulders, back of neck, beard
strands(420, on_ellipsoid(H((0, -0.3, 6.35)), HR((0.62, 0.62, 0.52)), zmin=-0.4, ymin=-0.25), 1.25, 1.1, 0.085, lambda p: "head" if p.y < -0.35 else "neck")
strands(380, on_ellipsoid((0, 0.1, 5.75), (1.25, 0.85, 0.55), zmin=0.0), 1.2, 0.8, 0.09, lambda p: "chest" if abs(p.x) < 0.7 else ("clavicle.L" if p.x > 0 else "clavicle.R"))
# fringe between the horns and long locks framing the face
strands(120, on_ellipsoid(H((0, -0.6, 6.45)), HR((0.55, 0.45, 0.42)), zmin=0.45, ymin=-0.7, ymax=0.2, xmin=0.3), 0.7, 1.0, 0.06, lambda p: "head")
strands(220, on_ellipsoid(H((0, -0.5, 6.15)), HR((0.66, 0.5, 0.5)), zmin=-0.6, ymin=-0.6, ymax=0.3, xmin=0.7), 1.3, 1.3, 0.07, lambda p: "head" if p.z > 5.9 else "neck")
strands(120, on_ellipsoid(H((0, -0.95, 5.62)), HR((0.38, 0.3, 0.18)), zmin=-1, ymin=-0.2), 0.5, 1.0, 0.04, lambda p: "head")
# shaggy fetlocks over the hooves
for s, x in (("L", 1), ("R", -1)):
    strands(90, on_ellipsoid((0.84 * x, 0.0, 0.75), (0.36, 0.36, 0.3), zmin=-0.3), 0.55, 1.2, 0.05, lambda p, s=s: f"shin.{s}")
# tail tuft
strands(50, on_ellipsoid((0, 1.7, 1.05), (0.12, 0.12, 0.12)), 0.6, 1.4, 0.04, lambda p: "tail3")
tail = new_obj("Tail", tube([B("tail1", 0), B("tail1", 1), B("tail2", 1), B("tail3", 1)], [0.13, 0.1, 0.08, 0.05], 8), "Skin")
skin_weights(tail, ["tail1", "tail2", "tail3"])
parts["Skin"].append(tail)

# ---------------------------------------------------------------- claws
# Hooked talons curl out over each fist's knuckles.
for s, x in (("L", 1), ("R", -1)):
    ha, hb = B(f"hand.{s}", 0), B(f"hand.{s}", 1)
    down = (hb - ha).normalized()
    fwd = Vector((0, -1, 0))
    side = down.cross(fwd).normalized()
    for k in range(4):
        root = ha.lerp(hb, 0.7) + fwd * 0.32 + side * ((k - 1.5) * 0.15)
        path = [root, root + fwd * 0.22 + down * 0.08, root + fwd * 0.3 + down * 0.3, root + fwd * 0.18 + down * 0.5]
        add(new_obj("Claw", tube(path, [0.075, 0.06, 0.04, 0.012], 6), "Horn"), "Horn", f"hand.{s}")

# ---------------------------------------------------------------- hooves
for s, x in (("L", 1), ("R", -1)):
    for k in (-1, 1):
        h = prim("cone", (0.84 * x + 0.13 * k, -0.12, 0.22), (1, 1.25, 1), vertices=10, radius1=0.2, radius2=0.25, depth=0.44)
        add(h, "Hoof", f"foot.{s}")

# ---------------------------------------------------------------- armour
for s, x in (("L", 1), ("R", -1)):
    # layered pauldrons
    for i, (z, r) in enumerate(((5.72, 0.78), (5.45, 0.72), (5.2, 0.62))):
        p = prim("uv_sphere", (1.42 * x, 0.02, z + 0.12), (r * 1.25, r * 1.2, r * 0.6), segments=20, ring_count=10)
        bm = bmesh.new()
        bm.from_mesh(p.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.05 * r], context="VERTS")
        bm.to_mesh(p.data)
        bm.free()
        p.rotation_euler = (0, -0.55 * x, 0)
        bpy.context.view_layer.objects.active = p
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        sol = p.modifiers.new("s", "SOLIDIFY")
        sol.thickness = 0.06
        bpy.ops.object.modifier_apply(modifier="s")
        add(p, "Bronze", f"clavicle.{s}" if i == 0 else f"upperarm.{s}")
    boss = prim("uv_sphere", (1.95 * x, -0.05, 5.62), (0.2, 0.2, 0.2), segments=12, ring_count=8)
    add(boss, "Bronze", f"clavicle.{s}")
    # bracers and arm rings
    fa, fb = B(f"forearm.{s}", 0), B(f"forearm.{s}", 1)
    for t, r, d in ((0.5, 0.52, 0.75), (0.8, 0.44, 0.14)):
        c = fa.lerp(fb, t)
        q = Vector((0, 0, 1)).rotation_difference((fb - fa).normalized())
        br = prim("cylinder", c, (r, r, d / 2), q.to_euler(), vertices=20)
        add(br, "Bronze", f"forearm.{s}")
    ua, ub = B(f"upperarm.{s}", 0), B(f"upperarm.{s}", 1)
    q = Vector((0, 0, 1)).rotation_difference((ub - ua).normalized())
    add(prim("torus", ua.lerp(ub, 0.62), (1, 1, 1), q.to_euler(), major_radius=0.58, minor_radius=0.06, major_segments=24, minor_segments=6), "Bronze", f"upperarm.{s}")
    # anklets above the fetlocks
    sa, sb = B(f"shin.{s}", 0), B(f"shin.{s}", 1)
    q = Vector((0, 0, 1)).rotation_difference((sb - sa).normalized())
    add(prim("cylinder", sa.lerp(sb, 0.55), (0.5, 0.5, 0.18), q.to_euler(), vertices=20), "Bronze", f"shin.{s}")
    add(prim("torus", sa.lerp(sb, 0.45), (1, 1, 1), q.to_euler(), major_radius=0.5, minor_radius=0.05, major_segments=24, minor_segments=6), "Bronze", f"shin.{s}")
# belt with a demon-face buckle
belt = prim("cylinder", (0, 0.08, 3.42), (1.1, 0.88, 0.16), vertices=32)
add(belt, "Bronze", "hips")
add(prim("torus", (0, 0.08, 3.27), (1.11, 0.89, 1), major_radius=1, minor_radius=0.05, major_segments=32, minor_segments=6), "Bronze", "hips")
buckle = prim("cylinder", (0, -0.9, 3.38), (0.42, 0.12, 0.46), (math.radians(90), 0, 0), vertices=6)
add(buckle, "Bronze", "hips")
for x in (1, -1):  # buckle: brow horns, eye sockets, fangs
    add(prim("cone", (0.22 * x, -0.98, 3.68), (1, 1, 1), (0, 0.8 * x, 0), vertices=6, radius1=0.06, depth=0.22), "Bronze", "hips")
    add(prim("uv_sphere", (0.11 * x, -1.0, 3.47), (0.055, 0.03, 0.04), segments=8, ring_count=6), "Eyes", "hips")
    add(prim("cone", (0.09 * x, -0.98, 3.2), (1, 1, 1), (math.pi, 0, 0), vertices=5, radius1=0.035, depth=0.14), "Bronze", "hips")
# neck torque
add(prim("torus", (0, -0.3, 5.68), (1.02, 0.95, 1), (0.45, 0, 0), major_radius=0.74, minor_radius=0.06, major_segments=28, minor_segments=8), "Bronze", "neck")


# ---------------------------------------------------------------- loincloth (front/back tattered flaps)
def flap(y, sign, width, length, bone_top, x0=0.0):
    bm = bmesh.new()
    nx, nz = 3, 8
    grid = []
    for j in range(nz + 1):
        row = []
        for i in range(nx + 1):
            u = i / nx - 0.5
            v = j / nz
            jag = 0.0 if j < nz else rng.uniform(0, 0.2)
            z = 3.3 - v * length + jag
            yy = y + sign * (0.12 * v + 0.05 * math.cos(u * 3))
            row.append(bm.verts.new((x0 + u * width * (1 + 0.25 * v), yy, z)))
        grid.append(row)
    for j in range(nz):
        for i in range(nx):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    o = new_obj("Cloth", bm, "Cloth")
    sol = o.modifiers.new("s", "SOLIDIFY")
    sol.thickness = 0.03
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier="s")
    skin_weights(o, ["hips", "thigh.L", "thigh.R"])
    parts["Cloth"].append(o)


for k in range(5):  # front strips under the buckle
    flap(-0.92 - 0.02 * k, -1, 0.32 + 0.05 * (k % 2), 1.0 + 0.45 * (1 - abs(k - 2) / 2), "hips", x0=(k - 2) * 0.27)
for k in range(6):  # back and hip strips
    flap(0.9, 1, 0.36, 0.9 + 0.3 * (k % 3) / 2, "hips", x0=(k - 2.5) * 0.3)

# ---------------------------------------------------------------- weapons
# Mace (right hand, -X): shaft from the fist down-forward to a spiked head.
ha = B("hand.R", 0).lerp(B("hand.R", 1), 0.5)
tip = Vector(BONES["mace_tip"][0])
axis = (tip - ha).normalized()
grip_top = ha - axis * 0.55
q = Vector((0, 0, 1)).rotation_difference(axis)
shaft_len = (tip - grip_top).length
add(prim("cylinder", grip_top.lerp(tip, 0.5), (0.1, 0.1, shaft_len / 2), q.to_euler(), vertices=12), "Wood", "hand.R")
for t in (0.02, 0.3, 0.55, 0.92):
    add(prim("cylinder", grip_top.lerp(tip, t), (0.14, 0.14, 0.06), q.to_euler(), vertices=12), "Iron", "hand.R")
add(prim("uv_sphere", tip, (0.62, 0.62, 0.62), segments=24, ring_count=14), "Iron", "hand.R")
for i in range(26):  # fibonacci spikes
    phi = math.acos(1 - 2 * (i + 0.5) / 26)
    th = math.pi * (1 + 5**0.5) * i
    n = Vector((math.cos(th) * math.sin(phi), math.sin(th) * math.sin(phi), math.cos(phi)))
    sq = Vector((0, 0, 1)).rotation_difference(n)
    add(prim("cone", tip + n * 0.72, (1, 1, 1), sq.to_euler(), vertices=6, radius1=0.12, depth=0.42), "Iron", "hand.R")
# Crescent cleaver (left hand): grip along the fist, a broad hooked blade.
hb = B("hand.L", 0).lerp(B("hand.L", 1), 0.5)
bm = bmesh.new()
outline = []
for i in range(15):  # outer serrated edge then inner curve
    t = i / 14
    a = -0.3 + t * 2.3
    r = 1.15 + (0.07 if i % 2 else 0)
    outline.append((math.cos(a) * r - 0.6, math.sin(a) * r * 0.75 + 0.2))
for i in range(12):
    t = 1 - i / 11
    a = -0.1 + t * 1.9
    outline.append((math.cos(a) * 0.75 - 0.45, math.sin(a) * 0.5 + 0.2))
vs = [bm.verts.new((x, 0, y)) for x, y in outline]
f = bm.faces.new(vs)
ext = bmesh.ops.extrude_face_region(bm, geom=[f])
for v in [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]:
    v.co.y += 0.05
blade = new_obj("Blade", bm, "Steel")
blade.data.transform(Matrix.Rotation(-0.25, 4, "Y") @ Matrix.Scale(1.0, 4))
blade.data.transform(Matrix.Translation(hb + Vector((0.05, -0.75, -0.25))))
add(blade, "Steel", "hand.L")
handle_axis = Vector((0, -1, 0.1)).normalized()
add(prim("cylinder", hb + Vector((0, -0.15, 0)), (0.08, 0.08, 0.55), Vector((0, 0, 1)).rotation_difference(handle_axis).to_euler(), vertices=10), "Wood", "hand.L")

# ---------------------------------------------------------------- join per material + skin
skin_weights(body)
parts["Skin"].insert(0, body)
final = []
for mat, objs in parts.items():
    if not objs:
        continue
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
        o.data.materials.clear()
        o.data.materials.append(MAT[mat])
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = mat
    o.parent = rig
    m = o.modifiers.new("Armature", "ARMATURE")
    m.object = rig
    final.append(o)

# ---------------------------------------------------------------- animation
pb = rig.pose.bones
for b in pb:
    b.rotation_mode = "QUATERNION"


def arm_rot(name, euler_deg):
    """Rotation given in armature axes (relative to the parent) -> bone local."""
    R = Euler([math.radians(a) for a in euler_deg], "XYZ").to_matrix()
    rest = rig.data.bones[name].matrix_local.to_3x3()
    return (rest.inverted() @ R @ rest).to_quaternion()


def key(action_pose, frame):
    for b in pb:
        b.rotation_quaternion = Quaternion()
        b.location = Vector()
    for name, val in action_pose.items():
        if name == "loc":
            pb["root"].location = rig.data.bones["root"].matrix_local.to_3x3().inverted() @ Vector(val)
            continue
        pb[name].rotation_quaternion = arm_rot(name, val)
    for b in pb:
        b.keyframe_insert("rotation_quaternion", frame=frame)
        b.keyframe_insert("location", frame=frame)


def mirror(pose):
    out = dict(pose)
    for n, v in pose.items():
        if n.endswith(".L"):
            out[n[:-1] + "R"] = (v[0], -v[1], -v[2])
    return out


def action(name, frames):
    act = bpy.data.actions.new(name)
    rig.animation_data_create()
    rig.animation_data.action = act
    for f, pose in frames:
        key(pose, f)
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, int(frames[0][0]), act)
    rig.animation_data.action = None
    return act


REST = {}
# Arm abduction is a rotation about the forward (Y) axis: -Y lifts the left
# arm outward, mirror() flips it for the right.
arms_low = mirror({"upperarm.L": (-12, -20, 0), "forearm.L": (-32, 0, 0), "hand.L": (-10, 0, 0)})
# predatory crouch shared by the idle poses
HUNCH = {"spine": (12, 0, 0), "chest": (8, 0, 0), "neck": (-10, 0, 0), "thigh.L": (-20, 0, 0), "thigh.R": (-20, 0, 0), "shin.L": (32, 0, 0), "shin.R": (32, 0, 0), "foot.L": (-12, 0, 0), "foot.R": (-12, 0, 0), "loc": (0, 0, -0.32)}
# idle: slow heavy breathing, shoulders heave, head sways, tail swings.
breath_in = {**arms_low, **HUNCH, "chest": (4, 0, 0), "spine": (13, 0, 0), "neck": (-6, 0, 0), "head": (-8, 0, 4), "clavicle.L": (0, 6, 0), "clavicle.R": (0, -6, 0), "tail2": (0, 15, 0), "tail3": (0, 20, 0)}
breath_out = {**arms_low, **HUNCH, "chest": (12, 0, 0), "spine": (14, 0, 0), "neck": (-12, 0, 0), "head": (0, 0, -4), "clavicle.L": (0, -3, 0), "clavicle.R": (0, 3, 0), "tail2": (0, -15, 0), "tail3": (0, -20, 0), "loc": (0, 0, -0.4)}
action("Idle", [(1, breath_in), (36, breath_out), (72, breath_in)])

# walk: heavy lumbering stride with torso roll.
def walk_pose(ph):
    s = math.sin(ph)
    return {
        "loc": (0, 0, -0.12 * abs(math.cos(ph))),
        "hips": (0, 0, 8 * s),
        "spine": (8, 0, -6 * s),
        "chest": (6, 4 * s, -6 * s),
        "head": (-6, 0, 6 * s),
        "thigh.L": (-28 * s, 0, 0),
        "thigh.R": (28 * s, 0, 0),
        "shin.L": (max(0, 35 * math.sin(ph + 1.3)), 0, 0),
        "shin.R": (max(0, 35 * math.sin(ph + 1.3 + math.pi)), 0, 0),
        "upperarm.L": (18 * s - 10, -18, 0),
        "upperarm.R": (-18 * s - 10, 18, 0),
        "forearm.L": (-18, 0, 0),
        "forearm.R": (-18, 0, 0),
        "tail2": (0, 12 * s, 0),
    }


action("Walk", [(1 + i * 6, walk_pose(i / 6 * math.pi * 2)) for i in range(7)])

# stomp: lift the right hoof high, slam it down (impact at frame 26).
stomp_up = {**arms_low, "thigh.R": (-75, 0, -6), "shin.R": (70, 0, 0), "spine": (-8, 0, 6), "chest": (-6, 0, 0), "upperarm.L": (0, -45, 0), "upperarm.R": (0, 45, 0), "head": (-12, 0, 0)}
stomp_down = {**arms_low, "thigh.R": (-8, 0, 0), "shin.R": (6, 0, 0), "thigh.L": (-12, 0, 0), "shin.L": (20, 0, 0), "spine": (18, 0, 0), "chest": (10, 0, 0), "head": (12, 0, 0), "upperarm.L": (0, -35, 0), "upperarm.R": (0, 35, 0), "loc": (0, 0, -0.3)}
action("Stomp", [(1, breath_in), (18, stomp_up), (26, stomp_down), (34, stomp_down), (48, breath_in)])

# slam: telegraphed overhead mace strike. Wind-up 1-36, hold to 42,
# strike lands at frame 48 (1.6 s), recover to 78.
slam_up = {
    "upperarm.R": (-160, 32, -12),
    "forearm.R": (-30, 0, 0),
    "hand.R": (-25, 0, 0),
    "clavicle.R": (0, 0, 15),
    "upperarm.L": (-40, -50, 0),
    "forearm.L": (-30, 0, 0),
    "spine": (-10, 0, -8),
    "chest": (-8, 0, -10),
    "head": (6, 0, 0),
    "thigh.R": (10, 0, 0),
    "thigh.L": (-30, 0, 0),
    "shin.L": (30, 0, 0),
    "loc": (0, 0.2, 0.05),
}
slam_down = {
    "upperarm.R": (-61, 0, 8),
    "forearm.R": (-8, 0, 0),
    "hand.R": (10, 0, 0),
    "upperarm.L": (-10, -45, 0),
    "forearm.L": (-30, 0, 0),
    "spine": (30, 0, 8),
    "chest": (20, 0, 6),
    "head": (-14, 0, 0),
    "thigh.R": (20, 0, 0),
    "shin.R": (30, 0, 0),
    "thigh.L": (-55, 0, 0),
    "shin.L": (55, 0, 0),
    "loc": (0, -0.5, -0.6),
}
action("Slam", [(1, breath_in), (36, slam_up), (42, slam_up), (48, slam_down), (60, slam_down), (78, breath_in)])

# stagger: reel back, knees buckle, head lolls.
stag = {**arms_low, "spine": (-14, 0, 8), "chest": (-10, 6, 0), "head": (20, 0, 18), "thigh.L": (-35, 0, 0), "shin.L": (55, 0, 0), "thigh.R": (-30, 0, 0), "shin.R": (50, 0, 0), "upperarm.L": (20, -40, 0), "upperarm.R": (20, 40, 0), "loc": (0, 0.35, -0.6)}
stag2 = {**stag, "head": (28, 0, -10), "spine": (-6, 0, -6)}
action("Stagger", [(1, breath_in), (8, stag), (60, stag2), (90, breath_in)])

# death: fall to the knees and slump forward.
kneel = {**arms_low, "thigh.L": (-90, 0, 0), "shin.L": (100, 0, 0), "thigh.R": (-85, 0, 0), "shin.R": (100, 0, 0), "spine": (25, 0, 0), "chest": (20, 0, 0), "head": (30, 0, 0), "upperarm.L": (-10, -10, 0), "upperarm.R": (-10, 10, 0), "loc": (0, 0, -1.55)}
slump = {**kneel, "spine": (45, 0, 0), "chest": (25, 0, 0), "head": (40, 0, 0), "upperarm.L": (-35, -20, 0), "upperarm.R": (-35, 20, 0)}
action("Death", [(1, breath_in), (20, kneel), (45, slump), (60, slump)])

# report the mace tip at the slam impact for the fight rules
scene.frame_set(1)
for t in rig.animation_data.nla_tracks:
    t.mute = t.name != "Slam"
scene.frame_set(48)
tipw = rig.matrix_world @ rig.pose.bones["mace_tip"].head
print("MACE_TIP_AT_IMPACT (blender xyz)", tuple(round(c, 2) for c in tipw))
for t in rig.animation_data.nla_tracks:
    t.mute = False

if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.render.resolution_x, scene.render.resolution_y = 700, 800
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    shots = [("head", "Idle", 1, (-3.5, -7, 6.8), (0, -0.9, 6.2)), ("front", "Idle", 1, (0, -16, 4.2)), ("side", "Idle", 1, (16, 0, 4.2)), ("q", "Idle", 1, (-9, -12, 4.5)), ("slamup", "Slam", 40, (-14, -9, 4.2)), ("slamdown", "Slam", 49, (-14, -9, 4.2)), ("stomp", "Stomp", 18, (-9, -12, 4)), ("walk", "Walk", 10, (12, -10, 4)), ("death", "Death", 50, (-9, -12, 4))]
    for name, act, frame, pos, *aim in shots:
        for t in rig.animation_data.nla_tracks:
            t.mute = t.name != act
        scene.frame_set(frame)
        cam.location = pos
        d = Vector(aim[0] if aim else (0, 0, 3.6)) - Vector(pos)
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = 50
        scene.render.filepath = os.path.join(PREVIEW, name + ".png")
        bpy.ops.render.render(write_still=True)
    for t in rig.animation_data.nla_tracks:
        t.mute = False

# ---------------------------------------------------------------- export
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
for o in final:
    o.select_set(True)
scene.frame_set(1)
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    use_selection=True,
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_skins=True,
    export_morph=False,
    export_apply=False,
    export_texcoords=False,
    export_yup=True,
    export_meshopt_compression_enable=True,
    export_meshopt_extension="EXT_meshopt_compression",
)
print("wrote", OUT, os.path.getsize(OUT))
