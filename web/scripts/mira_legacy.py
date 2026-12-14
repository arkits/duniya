"""Build public/mira-legacy.glb — Meera "Mira" Rao, archived Nodeaxis adaptation.

Run headless from the repo root:
  /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/mira_legacy.py [-- --rebake] [--stop STAGE] [--blend out.blend]

Base: "Modern Indian Woman" by Nodeaxis Interactive (CC-BY 4.0, scripts/source/characters/dl/830d8e.glb):
head, arms, hands, eyes, teeth and the Mixamo-style T-pose skeleton. Everything she wears is rebuilt here:
the polo becomes an oxblood leather jacket over a charcoal henley, the jeans become cargo trousers, the
sneakers become lace-up boots, and gloves, watch, belt, holster, sling bag, pulled-back hair and a braid
are modelled procedurally. Clothing textures are baked with Cycles from procedural shaders into three
atlases and cached in scripts/source/characters/mira/ (pass --rebake to regenerate them).
"""
import bpy, bmesh, sys, os, math, random, re
import numpy as np
from mathutils import Vector, Matrix, Quaternion
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(ROOT, 'scripts/source/characters/dl/830d8e.glb')
TEX = os.path.join(ROOT, 'scripts/source/characters/mira')
OUT = os.path.join(ROOT, 'public/mira-legacy.glb')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
REBAKE = '--rebake' in ARGS
STOP = ARGS[ARGS.index('--stop') + 1] if '--stop' in ARGS else None
BLEND = ARGS[ARGS.index('--blend') + 1] if '--blend' in ARGS else None
HEIGHT = 1.72
os.makedirs(TEX, exist_ok=True)
random.seed(7)
rng = np.random.default_rng(7)
C = bpy.context
D = bpy.data


def log(*a):
    print('[mira]', *a, flush=True)


# ---------------------------------------------------------------- utilities
def obj_by_mat(name):
    for o in D.objects:
        if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name == name:
            return o


def new_obj(name, mesh):
    o = D.objects.new(name, mesh)
    C.scene.collection.objects.link(o)
    return o


def mesh_from(name, verts, faces, uvs=None):
    me = D.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    if uvs is not None:
        lay = me.uv_layers.new(name='UVMap')
        for li, loop in enumerate(me.loops):
            lay.data[li].uv = uvs[loop.vertex_index]
    for p in me.polygons:
        p.use_smooth = True
    return new_obj(name, me)


def dup(o, name):
    n = o.copy()
    n.data = o.data.copy()
    n.name = name
    n.data.name = name
    C.scene.collection.objects.link(n)
    return n


def keep_faces(o, pred):
    """Delete faces of o whose centre (world) fails pred(center, normal)."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    kill = [f for f in bm.faces if not pred(f.calc_center_median(), f.normal)]
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def push(o, fn, smooth_normals=True):
    """Move each vertex along its normal by fn(co, normal)."""
    me = o.data
    n = [v.normal.copy() for v in me.vertices]
    for v, nn in zip(me.vertices, n):
        v.co = v.co + nn * fn(v.co, nn)
    me.update()


def tri_count(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def decimate(o, ratio):
    m = o.modifiers.new('dec', 'DECIMATE')
    m.ratio = ratio
    m.use_collapse_triangulate = True
    apply_mod(o, m)


def apply_mod(o, m):
    # move to the top of the stack so armature modifiers do not block it
    with C.temp_override(object=o, active_object=o):
        bpy.ops.object.modifier_move_to_index(modifier=m.name, index=0)
        bpy.ops.object.modifier_apply(modifier=m.name)


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- stage 1: base
def stage_base():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=SRC)
    for o in list(D.objects):
        if o.name == 'Icosphere':
            D.objects.remove(o)
    arm = next(o for o in D.objects if o.type == 'ARMATURE')
    if arm.animation_data:
        arm.animation_data_clear()
    for a in list(D.actions):
        D.actions.remove(a)
    for pb in arm.pose.bones:
        pb.matrix_basis.identity()
    C.view_layer.update()
    # scale so the head (1.729 m in the source) leaves room for the hair shell under HEIGHT
    k = 0.988 / 1.978  # undo the Sketchfab 1.978 wrapper scale too
    meshes = [o for o in D.objects if o.type == 'MESH']
    for o in meshes + [arm]:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = Matrix.Scale(k, 4) @ mw
    for o in list(D.objects):
        if o.type == 'EMPTY':
            D.objects.remove(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes + [arm]:
        o.select_set(True)
    C.view_layer.objects.active = arm
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in meshes:
        o.parent = arm
        o.matrix_parent_inverse.identity()
        for m in o.modifiers:
            if m.type == 'ARMATURE':
                m.object = arm
    arm.name = 'Armature'
    arm.data.name = 'Armature'
    # strip glTF numeric suffixes, drop the root joint so Hips is the root bone
    for o in meshes:
        for vg in o.vertex_groups:
            vg.name = re.sub(r'_\d+$', '', vg.name)
    C.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones
    for b in list(eb):
        b.name = re.sub(r'_\d+$', '', b.name)
    for b in list(eb):
        if b.name in ('_rootJoint',) or b.name.endswith('_End') or re.match(r'.*(Thumb|Index|Middle|Ring|Pinky)4$', b.name):
            eb.remove(b)
    bpy.ops.object.mode_set(mode='OBJECT')
    names = {b.name for b in arm.data.bones}
    for o in meshes:
        for vg in list(o.vertex_groups):
            if vg.name not in names:
                used = sum(1 for v in o.data.vertices for g in v.groups if g.group == vg.index and g.weight > 1e-4)
                if used:
                    log('WARNING dropping used group', o.name, vg.name, used)
                o.vertex_groups.remove(vg)
    # remove what Mira does not wear
    for mat in ('glasses', 'haircut', 'AvatarLeftCornea', 'AvatarRightCornea'):
        D.objects.remove(obj_by_mat(mat))
    names = {'AvatarBody': 'Body', 'AvatarHead': 'Head', 'AvatarEyelashes': 'Lashes',
             'AvatarLeftEyeball': 'EyeL', 'AvatarRightEyeball': 'EyeR', 'AvatarTeethLower': 'TeethLo',
             'AvatarTeethUpper': 'TeethUp', 'outfit_top': 'SrcTop', 'outfit_bottom': 'SrcBottom',
             'outfit_shoes': 'SrcShoes'}
    for m, n in names.items():
        o = obj_by_mat(m)
        o.name = n
        o.data.name = n
    shape_eyes()
    shape_jaw()
    zmin = min(v.co.z for o in D.objects if o.type == 'MESH' for v in o.data.vertices)
    log('base ok; floor', round(zmin, 4), 'head top', round(max(v.co.z for v in D.objects['Head'].data.vertices), 4))
    return arm



def shape_eyes(upper=0.0017, lower=0.0006):
    """Relax the source's wide-open stare: lower the upper lids so they cover the top of the iris and lift
    the lower lids a little. Lids and lashes move together; vertices stay outside the eyeball."""
    eyes = []
    for n in ('EyeL', 'EyeR'):
        co = np.array([v.co[:] for v in D.objects[n].data.vertices])
        eyes.append(Vector(((co.min(0) + co.max(0)) / 2).tolist()))
    for o in (D.objects['Head'], D.objects['Lashes']):
        for v in o.data.vertices:
            for c in eyes:
                d = v.co - c
                if d.y > -0.002 or d.length > 0.03:
                    continue
                fx = math.exp(-(d.x / 0.0095) ** 2)
                up = smoothstep(0.0, 0.0035, d.z) * (1 - smoothstep(0.007, 0.017, d.z))
                lo = smoothstep(0.0, 0.003, -d.z) * (1 - smoothstep(0.008, 0.014, -d.z))
                dz = -upper * fx * up + lower * fx * lo
                if dz:
                    r0 = d.length
                    nd = d + Vector((0, 0, dz))
                    if nd.length < r0:  # slide over the eyeball, never into it
                        nd = nd.normalized() * r0
                    v.co = c + nd
        o.data.update()


def shape_jaw(narrow=0.085, chin=0.003):
    """Slim the source's round lower face towards an adult oval: narrow the jaw and cheeks below the
    cheekbones and lengthen the chin a little. Teeth follow so they stay inside the mouth."""
    for n in ('Head', 'TeethLo', 'TeethUp'):
        me = D.objects[n].data
        for v in me.vertices:
            x, y, z = v.co
            wz = smoothstep(1.465, 1.505, z) * (1 - smoothstep(1.555, 1.605, z))
            wy = smoothstep(0.045, -0.005, y)
            k = narrow * wz * wy * smoothstep(0.01, 0.045, abs(x))
            v.co.x = x * (1 - k)
            wc = smoothstep(-0.03, -0.06, y) * smoothstep(1.53, 1.49, z) * smoothstep(0.045, 0.02, abs(x)) * smoothstep(1.45, 1.48, z)
            v.co.z -= chin * wc
        me.update()


def parts(o):
    """Connected vertex islands of o: list of (index set, min corner, max corner)."""
    me = o.data
    adj = [[] for _ in me.vertices]
    for e in me.edges:
        a, b = e.vertices
        adj[a].append(b)
        adj[b].append(a)
    seen = [False] * len(me.vertices)
    out = []
    for s0 in range(len(me.vertices)):
        if seen[s0]:
            continue
        comp, stack = [], [s0]
        seen[s0] = True
        while stack:
            x = stack.pop()
            comp.append(x)
            for y in adj[x]:
                if not seen[y]:
                    seen[y] = True
                    stack.append(y)
        cs = np.array([me.vertices[i].co[:] for i in comp])
        out.append((set(comp), Vector(cs.min(0)), Vector(cs.max(0))))
    return out


def delete_verts(o, idx):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in idx], context='VERTS')
    bm.to_mesh(o.data)
    bm.free()


def weld(o, dist=0.0015):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bm.to_mesh(o.data)
    bm.free()


def bvh_of(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.transform(o.matrix_world)
    t = BVHTree.FromBMesh(bm)
    bm.free()
    return t


def onto(tree, p, off):
    """Closest point on a surface pushed off along its normal."""
    q, n, _, _ = tree.find_nearest(Vector(p))
    if (Vector(p) - q).dot(n) < 0 and False:
        n = -n
    return q + n * off, n


def skin(o, src, arm):
    """Copy deform weights from src (nearest face, interpolated) and bind o to the armature."""
    for vg in src.vertex_groups:
        if vg.name not in o.vertex_groups:
            o.vertex_groups.new(name=vg.name)
    m = o.modifiers.new('dt', 'DATA_TRANSFER')
    m.object = src
    m.use_vert_data = True
    m.data_types_verts = {'VGROUP_WEIGHTS'}
    m.vert_mapping = 'POLYINTERP_NEAREST'
    m.layers_vgroup_select_src = 'ALL'
    m.layers_vgroup_select_dst = 'NAME'
    with C.temp_override(object=o, active_object=o):
        bpy.ops.object.datalayer_transfer  # noqa (keeps operator registered)
        bpy.ops.object.modifier_apply(modifier=m.name)
    bind(o, arm)


def bind(o, arm):
    o.parent = arm
    o.matrix_parent_inverse.identity()
    if not any(m.type == 'ARMATURE' for m in o.modifiers):
        o.modifiers.new('Armature', 'ARMATURE').object = arm


def weights_of(o, names):
    """Per-vertex summed weight of the named groups."""
    ids = {o.vertex_groups[n].index for n in names if n in o.vertex_groups}
    return [sum(g.weight for g in v.groups if g.group in ids) for v in o.data.vertices]


def tube_along(name, pts, radius, seg=8, closed=False, radii=None):
    """Sweep a circle along a polyline."""
    verts, faces, uvs = [], [], []
    n = len(pts)
    pts = [Vector(p) for p in pts]
    acc = 0.0
    for i, p in enumerate(pts):
        a = pts[(i - 1) % n] if (closed or i > 0) else p
        b = pts[(i + 1) % n] if (closed or i < n - 1) else p
        t = (b - a).normalized()
        ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        u = t.cross(ref).normalized()
        w = t.cross(u)
        r = radii[i] if radii else radius
        if i:
            acc += (p - pts[i - 1]).length
        for k in range(seg):
            ang = 2 * math.pi * k / seg
            verts.append(p + (u * math.cos(ang) + w * math.sin(ang)) * r)
            uvs.append((k / seg, acc * 10))
    rows = n if closed else n - 1
    for i in range(rows):
        for k in range(seg):
            a = i * seg + k
            b = i * seg + (k + 1) % seg
            c = ((i + 1) % n) * seg + (k + 1) % seg
            d = ((i + 1) % n) * seg + k
            faces.append((a, b, c, d))
    return mesh_from(name, verts, faces, uvs)


def boundary_loops(o):
    """Ordered boundary vertex loops (world coords)."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    edges = [e for e in bm.edges if e.is_boundary]
    nbr = {}
    for e in edges:
        a, b = e.verts
        nbr.setdefault(a.index, []).append(b.index)
        nbr.setdefault(b.index, []).append(a.index)
    co = {v.index: v.co.copy() for v in bm.verts}
    bm.free()
    loops, used = [], set()
    for s0 in nbr:
        if s0 in used:
            continue
        loop, prev, cur = [s0], None, s0
        used.add(s0)
        while True:
            nx = [x for x in nbr[cur] if x != prev and x not in used]
            if not nx:
                break
            prev, cur = cur, nx[0]
            used.add(cur)
            loop.append(cur)
        loops.append([co[i] for i in loop])
    return loops


def patch(name, tree, center, normal, up, w, h, depth, nu=8, nv=10, crown=0.6, edge=0.15, axis=None):
    """A pillowy rectangular panel conforming to a surface: pockets, flaps, plates.
    With axis=(a, b) the panel wraps around that line (a limb) instead of projecting flat."""
    normal = Vector(normal).normalized()
    up = (Vector(up) - normal * Vector(up).dot(normal)).normalized()
    side = up.cross(normal)
    center = Vector(center)
    verts, faces, uvs = [], [], []
    if axis:
        a, b = Vector(axis[0]), Vector(axis[1])
        ad = (b - a).normalized()
        on_axis = lambda p: a + ad * (p - a).dot(ad)
        c0 = on_axis(center)
        hit = tree.ray_cast(c0 + normal * 0.4, -normal, 0.8)
        R = (hit[0] - c0).length if hit[0] else 0.08
    for j in range(nv + 1):
        for i in range(nu + 1):
            s, t = i / nu, j / nv
            if axis:
                ct = on_axis(center + up * (t - 0.5) * h)
                dirn = Quaternion(ad, (s - 0.5) * w / R) @ normal
                p = ct + dirn * 0.4
                hit = tree.ray_cast(p, -dirn, 0.8)
            else:
                p = center + side * (s - 0.5) * w + up * (t - 0.5) * h + normal * 0.3
                hit = tree.ray_cast(p, -normal, 0.6)
            q, n = (hit[0], hit[1]) if hit[0] else tree.find_nearest(p)[:2]
            e = min(s, 1 - s, t, 1 - t)
            prof = crown + (1 - crown) * smoothstep(0, edge, e)
            verts.append(q + n * depth * prof)
            uvs.append((s, t))
    for j in range(nv):
        for i in range(nu):
            a0 = j * (nu + 1) + i
            faces.append((a0, a0 + 1, a0 + nu + 2, a0 + nu + 1))
    o = mesh_from(name, verts, faces, uvs)
    if sum((p.normal for p in o.data.polygons), Vector()).dot(normal) < 0:
        # wrapping about a downward limb axis mirrors the grid; keep the panel facing out
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        bm.to_mesh(o.data)
        bm.free()
    return o


def rim(o, thick):
    """Give a single-sided panel a thickness edge (solidify rim only)."""
    m = o.modifiers.new('sol', 'SOLIDIFY')
    m.thickness = thick
    m.offset = -1
    m.use_rim = True
    m.use_rim_only = True
    m.use_even_offset = True
    apply_mod(o, m)


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    C.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    objs[0].data.name = name
    return objs[0]


def slice_loop(o, co, no, keep=None, bins=96, center=None, envelope=0):
    """Ordered outermost contour of o cut by a plane (world coords)."""
    co, no = Vector(co), Vector(no).normalized()
    bm = bmesh.new()
    bm.from_mesh(o.data)
    res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    pts = [g.co.copy() for g in res['geom_cut'] if isinstance(g, bmesh.types.BMVert)]
    bm.free()
    if keep:
        pts = [p for p in pts if keep(p)]
    cen = Vector(center) if center is not None else sum(pts, Vector()) / len(pts)
    cen = cen - no * (cen - co).dot(no)
    a1 = (no.cross(Vector((0, 0, 1))) if abs(no.z) < 0.9 else Vector((1, 0, 0))).normalized()
    a2 = no.cross(a1)
    best = {}
    for p in pts:
        k = int((math.atan2((p - cen).dot(a2), (p - cen).dot(a1)) + math.pi) / (2 * math.pi) * bins) % bins
        if k not in best or (p - cen).length > (best[k] - cen).length:
            best[k] = p
    keys = sorted(best)
    if envelope:
        # radial envelope: running max bridges dips (openings, collars), running mean smooths it
        r = {k: (best[k] - cen).length for k in keys}
        rm = {k: max(r.get((k + d) % bins, 0) for d in range(-envelope, envelope + 1)) for k in keys}
        rs = {k: sum(rm.get((k + d) % bins, rm[k]) for d in range(-envelope, envelope + 1)) / (2 * envelope + 1) for k in keys}
        out = []
        for k in keys:
            ang = (k + 0.5) / bins * 2 * math.pi - math.pi
            out.append(cen + (a1 * math.cos(ang) + a2 * math.sin(ang)) * rs[k])
        return out
    return [best[k] for k in keys]


def smooth_loop(loop, n=3, closed=True):
    for _ in range(n):
        m = len(loop)
        loop = [loop[i] if not closed and i in (0, m - 1) else
                (loop[i - 1] + loop[i] * 2 + loop[(i + 1) % m]) / 4 for i in range(m)]
    return loop


def ribbon(name, loop, tree, width, thick, off, closed=True, axis=None, center=None):
    """Flat strap following a contour on a surface: belts, slings, leg straps, watch band."""
    verts, faces, uvs = [], [], []
    m = len(loop)
    acc = 0
    for i, p in enumerate(loop):
        if tree is None:
            q, nrm = p, (p - Vector(center)).normalized()
        else:
            q, nrm, _, _ = tree.find_nearest(p)
        a = loop[i - 1] if (closed or i) else p
        b = loop[(i + 1) % m] if (closed or i < m - 1) else p
        t = (b - a).normalized()
        sv = Vector(axis) if axis is not None else t.cross(nrm)
        sv = (sv - t * sv.dot(t)).normalized()
        nrm = t.cross(sv).normalized() if t.cross(sv).dot(nrm) > 0 else -t.cross(sv).normalized()
        base = q + nrm * off
        if i:
            acc += (p - loop[i - 1]).length
        for (sa, sb), u in zip(((-1, 0), (1, 0), (1, 1), (-1, 1)), (0, .25, .5, .75)):
            verts.append(base + sv * sa * width / 2 + nrm * sb * thick)
            uvs.append((u, acc * 8))
    rows = m if closed else m - 1
    for i in range(rows):
        for k in range(4):
            a, b = i * 4 + k, i * 4 + (k + 1) % 4
            c, d = ((i + 1) % m) * 4 + (k + 1) % 4, ((i + 1) % m) * 4 + k
            faces.append((a, b, c, d))
    return mesh_from(name, verts, faces, uvs)


def smooth_boundary(o, pred, iters=6, tree=None, fix=None):
    """Relax jagged open edges (face-selection cuts) along themselves."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    vs = [v for v in bm.verts if v.is_boundary and pred(v.co)]
    for _ in range(iters):
        new = {}
        for v in vs:
            nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
            if len(nb) == 2:
                new[v] = v.co * 0.5 + (nb[0].co + nb[1].co) * 0.25
        for v, c in new.items():
            v.co = c
            if tree is not None:
                q, n, _, _ = tree.find_nearest(c)
                v.co = q + n * fix
    bm.to_mesh(o.data)
    bm.free()


def tag(o, part, luv=True):
    """Label faces with a part id and keep their local UVs for procedural texturing."""
    me = o.data
    a = me.attributes.get('part') or me.attributes.new('part', 'FLOAT', 'FACE')
    a.data.foreach_set('value', [float(part)] * len(me.polygons))
    l = me.attributes.get('luv') or me.attributes.new('luv', 'FLOAT2', 'CORNER')
    if luv and me.uv_layers:
        uv = np.empty(len(me.loops) * 2, np.float32)
        me.uv_layers[0].data.foreach_get('uv', uv)
    else:
        uv = np.full(len(me.loops) * 2, -1, np.float32)
    l.data.foreach_set('vector', uv)
    return o


def cylinder(name, p0, p1, r, seg=16):
    """Capped cylinder between two points with cap UVs centred at (0.5, 0.5)."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    me = D.meshes.new(name)
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    rot = d.normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=r, depth=d.length,
                          matrix=Matrix.Translation((p0 + p1) / 2) @ rot, calc_uvs=True)
    bm.to_mesh(me)
    bm.free()
    o = new_obj(name, me)
    for p in me.polygons:
        p.use_smooth = len(p.vertices) == 4
    return o


def half_open(z):
    """Half-width of the open jacket front at height z (m)."""
    if z > 1.43:
        return 0.0
    return 0.018 + 0.042 * smoothstep(1.43, 1.30, z) + 0.016 * smoothstep(1.20, 0.95, z)


# ---------------------------------------------------------------- stage 2: clothing geometry
def stage_dress(arm):
    top, bottom, shoes, body = (D.objects[n] for n in ('SrcTop', 'SrcBottom', 'SrcShoes', 'Body'))
    # ---------- henley: the polo body panels without collar, sleeves, cuffs
    hen = dup(top, 'Henley')
    kill = set()
    for idx, mn, mx in parts(hen):
        if mn.z > 1.39 or mn.x > 0.13 or mx.x < -0.13:
            kill |= idx
    delete_verts(hen, kill)
    weld(hen)
    keep_faces(hen, lambda c, n: (c.y < 0.01 or c.z > 1.36) and c.z > 0.985
               and not (c.z > 1.405 and c.y < 0 and abs(c.x) < 0.075))
    push(hen, lambda co, n: -0.001 - 0.008 * smoothstep(1.08, 1.0, co.z))
    smooth_boundary(hen, lambda c: c.z > 1.37, 8)
    tag(hen, 10, False)
    # ---------- jacket shell: the whole polo, loosened, opened at the front
    jac = dup(top, 'Jacket')
    kill = set()
    for idx, mn, mx in parts(jac):
        size = mx - mn
        if (mn.y < -0.1 and size.z < 0.16 and size.x < 0.08) or (abs(mn.x) > 0.2 and size.x < 0.07) \
                or (mn.z < 0.95 and size.z < 0.075):
            kill |= idx  # henley placket, short-sleeve cuffs, polo hem bands
    delete_verts(jac, kill)
    bm = bmesh.new()
    bm.from_mesh(jac.data)
    bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts if v.co.z < 1.40], dist=0.003)
    bm.to_mesh(jac.data)
    bm.free()
    # longer body: extrude the hem down over the hips (clear of the trousers), ending in a leather waistband
    btree = bvh_of(bottom)
    bm = bmesh.new()
    bm.from_mesh(jac.data)
    hem_edges = [e for e in bm.edges if e.is_boundary and all(v.co.z < 0.975 for v in e.verts)]
    for step, dz in enumerate((0.016, 0.017, 0.017, 0.016)):
        res = bmesh.ops.extrude_edge_only(bm, edges=hem_edges)
        nv = [g for g in res['geom'] if isinstance(g, bmesh.types.BMVert)]
        for v in nv:
            v.co.z -= dz
            r = Vector((v.co.x, v.co.y - 0.01, 0))
            if step == 0:
                v.co -= r.normalized() * 0.003
            q, n, _, _ = btree.find_nearest(v.co)
            if q is not None and (v.co - q).dot(n) < 0.009:
                v.co = v.co + n * (0.009 - (v.co - q).dot(n))
        hem_edges = [g for g in res['geom'] if isinstance(g, bmesh.types.BMEdge) and all(x in nv for x in g.verts)]
        # even out the polo's wavy hem so the waistband runs level
        for _ in range(4):
            new = {}
            for v in nv:
                nb = [e.other_vert(v) for e in v.link_edges if e in hem_edges]
                if len(nb) == 2:
                    new[v] = v.co.z * 0.4 + (nb[0].co.z + nb[1].co.z) * 0.3
            for v, zz in new.items():
                v.co.z = zz
    bm.to_mesh(jac.data)
    bm.free()

    def loosen(co, n):
        base = 0.010 + 0.008 * smoothstep(1.12, 0.95, co.z)
        if abs(co.x) > 0.15 and co.z > 1.28:
            base = 0.011
        if co.z > 1.40 and abs(co.x) < 0.09:
            base = 0.004  # collar
        return base
    push(jac, loosen)

    def closed(c, n):
        return not (c.y < -0.02 and abs(c.x) < half_open(c.z))
    keep_faces(jac, closed)
    # snap the cut edge onto the opening curve
    bm = bmesh.new()
    bm.from_mesh(jac.data)
    for v in bm.verts:
        if v.is_boundary and v.co.y < -0.02 and v.co.z < 1.41:
            h = half_open(v.co.z)
            if abs(v.co.x) < h + 0.015:
                v.co.x = math.copysign(h, v.co.x if abs(v.co.x) > 1e-4 else 1)
    bm.to_mesh(jac.data)
    bm.free()
    smooth_boundary(jac, lambda c: c.y < -0.02 and 1.36 < c.z < 1.47 and abs(c.x) < 0.09, 8)
    tag(jac, 1, False)
    # ---------- sleeves to mid forearm, from the arm skin
    slv = dup(body, 'Sleeves')
    keep_faces(slv, lambda c, n: 0.205 < abs(c.x) < 0.515)
    weld(slv)

    def sleeve_off(co, n):
        x = abs(co.x)
        bunch = 0.006 * smoothstep(0.44, 0.50, x) + 0.004 * smoothstep(0.34, 0.40, x) * (1 - smoothstep(0.40, 0.45, x))
        wr = 0.0035 * math.sin(x * 140 + co.z * 60) * math.sin(co.y * 90 + x * 40)
        return 0.0125 + 0.003 * smoothstep(0.30, 0.22, x) + bunch + wr
    push(slv, sleeve_off)
    tag(slv, 1, False)
    jac_tree = None
    cuffs = []
    for loop in boundary_loops(slv):
        if abs(loop[0].x) > 0.4 and len(loop) > 6:
            cuffs.append(tag(tube_along('Cuff', loop, 0.0065, seg=8, closed=True), 5))
    for cf in cuffs:
        skin(cf, body, arm)
    hem = [l for l in boundary_loops(jac) if min(p.z for p in l) < 0.92 and len(l) > 20]
    log('jacket hem loops', [len(l) for l in hem])
    jac = join([jac, slv] + cuffs, 'Jacket')
    rim(jac, 0.0035)
    bind(jac, arm)
    jt = bvh_of(jac)
    # chest flap pockets with snaps
    jdet = []
    for sx in (-1, 1):
        pk = patch('JPocket', jt, (sx * 0.106, -0.3, 1.262), (0, -1, 0), (0, 0, 1), 0.086, 0.105, 0.0035, 6, 7, 0.9, 0.12)
        fl = patch('JFlap', jt, (sx * 0.106, -0.3, 1.318), (0, -1, 0), (0, 0, 1), 0.094, 0.038, 0.0085, 6, 3, 0.85, 0.2)
        tag(pk, 2)
        tag(fl, 3)
        rim(fl, 0.003)
        hit = jt.ray_cast(Vector((sx * 0.106, -0.3, 1.306)), Vector((0, 1, 0)), 1)
        snap = tag(cylinder('JSnap', hit[0] + hit[1] * 0.007, hit[0] + hit[1] * 0.0115, 0.0055, 12), 4)
        jdet += [pk, fl, snap]
    for o in jdet:
        skin(o, jac, arm)
    jac = join([jac] + jdet, 'Jacket')

    # ---------- cargo trousers from the jeans
    pants = dup(bottom, 'Pants')
    weld(pants, 0.002)
    decimate(pants, 0.88)
    tag(pants, 11, False)

    def relax(co, n):
        out = max(0.0, Vector((n.x * (1 if co.x * n.x > 0 else 0.35), n.y, 0)).length)
        legs = smoothstep(0.98, 0.80, co.z)
        return 0.003 + legs * (0.005 + 0.007 * out)
    push(pants, relax)
    pt = bvh_of(pants)
    pdet = []
    bones = arm.data.bones
    leg = {sx: (bones[n + 'UpLeg'].head_local.copy(), bones[n + 'Leg'].head_local.copy()) for sx, n in ((1, 'Left'), (-1, 'Right'))}
    # cargo pocket on her left thigh (+x), rear flap pockets
    for c, nrm, w, h, d, fz, ax in (((0.1, 0, 0.585), (0.96, -0.28, 0), 0.12, 0.16, 0.014, 0.675, leg[1]),
                                    ((0.085, 0.3, 0.885), (0.25, 1, 0), 0.115, 0.12, 0.004, 0.95, None),
                                    ((-0.085, 0.3, 0.885), (-0.25, 1, 0), 0.115, 0.12, 0.004, 0.95, None)):
        pdet.append(tag(patch('PPocket', pt, c, nrm, (0, 0, 1), w, h, d, 6, 7, 0.75, 0.18, axis=ax), 12))
        fl = tag(patch('PFlap', pt, (c[0], c[1], fz), nrm, (0, 0, 1), w + 0.012, 0.045, d + 0.006, 6, 3, 0.85, 0.2, axis=ax), 13)
        rim(fl, 0.003)
        pdet.append(fl)
    # belt and buckle
    belt = ribbon('Belt', smooth_loop(slice_loop(pants, (0, 0, 0.987), (0, 0, 1), center=(0, 0.01, 0.987)), 2), pt, 0.036, 0.004, 0.004,
                  axis=(0, 0, 1))
    tag(belt, 26)
    bk = patch('Buckle', bvh_of(belt), (0, -0.3, 0.987), (0, -1, 0), (0, 0, 1), 0.056, 0.04, 0.008, 4, 3, 0.95, 0.15)
    tag(bk, 27)
    rim(bk, 0.006)
    # drop-leg holster on her right thigh (-x)
    hol = []
    for z in (0.716, 0.612):
        lp = slice_loop(pants, (-0.09, 0, z), (0, 0, 1), keep=lambda p: p.x < -0.005, center=(-0.09, 0.0, z))
        hol.append(tag(ribbon('HolStrap', smooth_loop(lp, 2), pt, 0.032, 0.003, 0.004, axis=(0, 0, 1)), 28))
    side = Vector((-0.86, -0.5, 0)).normalized()
    hc = Vector((-0.095, -0.005, 0.66))
    hol.append(tag(patch('HolPlate', pt, hc, side, (0, 0, 1), 0.075, 0.2, 0.009, 4, 8, 0.95, 0.12, axis=leg[-1]), 29))
    hol.append(tag(patch('HolBody', pt, hc + Vector((0, 0, 0.012)), side, (0, 0, 1), 0.056, 0.17, 0.042, 6, 10, 0.9, 0.4, axis=leg[-1]), 30))
    hol.append(tag(patch('HolLeg', pt, Vector((-0.1, -0.03, 0.87)), Vector((-0.95, -0.3, 0)), (0, 0, 1), 0.032, 0.22, 0.007, 2, 10, 0.95, 0.1), 31))
    for o in pdet:
        skin(o, pants, arm)
    pants = join([pants] + pdet, 'Pants')
    for o in hol + [belt, bk]:
        skin(o, pants, arm)

    # ---------- boots: snug leather shafts to mid-shin; the trousers tuck in and blouse over the top
    arm_bones = arm.data.bones
    shafts = []
    for sx in (-1, 1):
        ank = arm_bones[('Left' if sx > 0 else 'Right') + 'Foot'].head_local
        knee = arm_bones[('Left' if sx > 0 else 'Right') + 'Leg'].head_local
        axis_at = lambda z: ank + (knee - ank) * ((z - ank.z) / (knee.z - ank.z))
        rows, seg = [], 20
        zs = [0.035, 0.06, 0.09, 0.12, 0.15, 0.18, 0.205, 0.215]
        for z in zs:
            c = axis_at(z)
            rx = 0.046 + 0.010 * smoothstep(0.10, 0.21, z) + 0.008 * smoothstep(0.08, 0.03, z)
            ry = 0.052 + 0.008 * smoothstep(0.10, 0.21, z) + 0.022 * smoothstep(0.09, 0.03, z)
            ring = []
            for k in range(seg):
                a = 2 * math.pi * k / seg
                y = math.sin(a) * ry
                if y < 0 and z < 0.09:
                    y *= 1.0 + 0.4 * smoothstep(0.09, 0.035, z)  # instep
                ring.append(Vector((c.x + math.cos(a) * rx, c.y + y + 0.004, z)))
            rows.append(ring)
        rows[-1] = [rows[-2][k] + (rows[-2][k] - axis_at(0.205)) * 0.06 + Vector((0, 0, 0.01)) for k in range(seg)]
        verts = [p for r in rows for p in r]
        faces = [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k)
                 for i in range(len(rows) - 1) for k in range(seg)]
        uvs = [(k / seg, i / len(rows)) for i in range(len(rows)) for k in range(seg)]
        sh = tag(mesh_from('BootShaft', verts, faces, uvs), 21)
        rim(sh, 0.004)
        shafts.append(sh)
        # tuck: pull trouser verts below the boot top inside the shaft, blouse them just above
        for v in pants.data.vertices:
            if v.co.x * sx > 0 and v.co.z < 0.25:
                c = axis_at(v.co.z)
                d = Vector((v.co.x - c.x, v.co.y - c.y, 0))
                if v.co.z < 0.205:
                    lim = 0.040
                    if d.length > lim:
                        v.co.x, v.co.y = c.x + d.x / d.length * lim, c.y + d.y / d.length * lim
                else:
                    v.co.x += d.x * 0.10 * smoothstep(0.25, 0.21, v.co.z)
                    v.co.y += d.y * 0.10 * smoothstep(0.25, 0.21, v.co.z)
                    v.co.z -= 0.012 * smoothstep(0.25, 0.21, v.co.z)
    pants.data.update()
    boots = tag(dup(shoes, 'Boots'), 20, False)
    me = boots.data
    for sx in (-1, 1):
        vs = [v for v in me.vertices if v.co.x * sx > 0]
        cx = sum(v.co.x for v in vs) / len(vs)
        cy = sum(v.co.y for v in vs) / len(vs)
        for v in vs:
            v.co.x = cx + (v.co.x - cx) * 1.12
            v.co.y = cy + (v.co.y - cy) * 1.05
            if v.co.z < 0.02:  # chunky lugged sole lip
                d = Vector((v.co.x - cx, (v.co.y - cy) * 0.5, 0))
                v.co += d.normalized() * 0.004 * smoothstep(0.02, 0.005, v.co.z)
    me.update()
    for sh in shafts:
        skin(sh, pants, arm)
    boots = join([boots] + shafts, 'Boots')

    # ---------- fingerless gloves and a watch on the left wrist
    glove = dup(body, 'Gloves')
    tips = weights_of(glove, [f'{s}Hand{f}{k}' for s in ('Left', 'Right') for f in ('Index', 'Middle', 'Ring', 'Pinky') for k in (2, 3)]
                      + [f'{s}HandThumb3' for s in ('Left', 'Right')])
    me = glove.data
    bad = {i for i, w in enumerate(tips) if w > 0.45}
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    kill = [f for f in bm.faces if abs(f.calc_center_median().x) < 0.615 or any(v.index in bad for v in f.verts)]
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(me)
    bm.free()
    weld(glove)
    push(glove, lambda co, n: 0.0022 + 0.0012 * smoothstep(0.64, 0.62, abs(co.x)))
    tag(glove, 22, False)
    rim(glove, 0.002)
    bt = bvh_of(body)
    band = ribbon('Watch', smooth_loop(slice_loop(body, (0.621, 0, 1.38), (1, 0, 0), keep=lambda p: p.x < 0.64), 2), bt,
                  0.02, 0.004, 0.0015, axis=(1, 0, 0))
    tag(band, 23)
    hit = bt.ray_cast(Vector((0.622, -0.04, 1.5)), Vector((0, 0, -1)), 1)
    n = hit[1]
    case = tag(cylinder('Case', hit[0] + n * 0.003, hit[0] + n * 0.0135, 0.0185, 20), 24)
    bez = tag(cylinder('Bezel', hit[0] + n * 0.0125, hit[0] + n * 0.0155, 0.0165, 20), 25)
    gear_hand = join([glove, band, case, bez], 'Gloves')
    skin(gear_hand, body, arm)
    gear = join([gear_hand, belt, bk] + hol, 'Gear')

    # ---------- olive crossbody sling: strap sliced from the jacket along a sash plane
    A, B, Cc = Vector((-0.105, 0.0, 1.46)), Vector((0.16, -0.10, 0.985)), Vector((0.16, 0.12, 1.00))
    pn = (B - A).cross(Cc - A).normalized()
    torso = dup(jac, 'W_sash')
    keep_faces(torso, lambda c, n: abs(c.x) < 0.2 and c.z > 0.95)
    loop = slice_loop(torso, A, pn, keep=lambda p: Vector((p.x, p.y - 0.0, 0)).length < 0.24, bins=90, envelope=3)
    D.objects.remove(torso)
    loop = smooth_loop(loop, 2)
    cen = sum(loop, Vector()) / len(loop)
    loop = [p + ((p - cen) - pn * (p - cen).dot(pn)).normalized() * 0.004 for p in loop]
    strap = tag(ribbon('BagStrap', loop, None, 0.034, 0.0035, 0.0, axis=pn, center=cen), 14)
    m = len(loop)
    # pouch: a fanny-pack sling lying across her upper back, below the left shoulder blade, along the strap
    back = [p for p in loop if p.y > 0.05]
    pc = min(back, key=lambda p: abs(p.z - 1.255) + abs(p.x - 0.03))
    pouch = bpy.data.meshes.new('Pouch')
    bm = bmesh.new()
    bm.loops.layers.uv.new('UVMap')
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=16, radius=1, calc_uvs=True)
    tang = Vector((.83, -.05, -.55)).normalized()   # her left end lower, like the strap
    nrm = Vector((.10, 1, .02)).normalized()
    nrm = (nrm - tang * nrm.dot(tang)).normalized()
    up = nrm.cross(tang).normalized()
    if up.z < 0:
        up = -up
    centre = Vector((pc.x + 0.035, 0, pc.z - 0.02))
    hit = jt.ray_cast(centre + Vector((0, 0.5, 0)), Vector((0, -1, 0)), 1)
    centre.y = hit[0].y if hit[0] else 0.1
    sp = lambda a, e: math.copysign(abs(a) ** e, a)
    for v in bm.verts:
        x, y, z = v.co  # z runs along the bag (poles at its ends), x up, y out from her back
        L = z
        env = max(0.0, 1 - L * L)
        along = sp(L, 0.75) * 0.165
        hgt = 0.066 * env ** 0.32 + 0.004
        dep = (0.050 * env ** 0.45 + 0.004) if y > 0 else (0.010 * env ** 0.5 + 0.002)
        upc = sp(x, 0.62) * hgt + 0.012 * L * L - (0.008 * env if x < 0 else 0)
        out = sp(y, 0.7) * dep + (0.012 if y > 0 else 0.012) - 0.045 * L * L
        v.co = centre + tang * along + up * upc + nrm * (out + 0.004)
    bm.to_mesh(pouch)
    bm.free()
    pouch = tag(new_obj('Pouch', pouch), 15)
    for pl in pouch.data.polygons:
        pl.use_smooth = True
    bag = join([strap, pouch], 'Bag')
    skin(bag, jac, arm)
    for o in (hen, pants, boots, gear, bag):
        bind(o, arm)
    log('tris jacket', tri_count(jac), 'henley', tri_count(hen), 'pants', tri_count(pants), 'boots', tri_count(boots),
        'gear', tri_count(gear), 'bag', tri_count(bag))
    return dict(jacket=jac, henley=hen, pants=pants, boots=boots, gear=gear, bag=bag)



def image_of(mat_name, socket='Base Color'):
    m = D.materials[mat_name]
    bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    def walk(sock):
        for l in sock.links:
            n = l.from_node
            if n.type == 'TEX_IMAGE':
                return n.image
            for i in n.inputs:
                r = walk(i)
                if r:
                    return r
    return walk(bsdf.inputs[socket])


def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def dijkstra(me, seeds):
    import heapq
    adj = [[] for _ in me.vertices]
    for e in me.edges:
        a, b = e.vertices
        d = (me.vertices[a].co - me.vertices[b].co).length
        adj[a].append((b, d))
        adj[b].append((a, d))
    dist = [1e9] * len(me.vertices)
    h = []
    for s0 in seeds:
        dist[s0] = 0
        h.append((0, s0))
    heapq.heapify(h)
    while h:
        d, x = heapq.heappop(h)
        if d > dist[x]:
            continue
        for y, w in adj[x]:
            if d + w < dist[y]:
                dist[y] = d + w
                heapq.heappush(h, (d + w, y))
    return dist


GATHER = Vector((0.010, 0.078, 1.565))   # where the hair is gathered into the braid: back of the head, just off centre
HAIR_UV = dict(cap=(0.0, 0.0, 1.0, 0.5), card=(0.0, 0.5, 0.5, 1.0), braid=(0.5, 0.5, 0.875, 1.0), dark=(0.9, 0.9, 0.98, 0.98))


def sub_uv(region, u, v):
    u0, v0, u1, v1 = HAIR_UV[region]
    return (u0 + (u1 - u0) * u, v0 + (v1 - v0) * v)


def hairline(c):
    """True above Mira's hairline: high forehead, swept back over the ears, low at the nape."""
    phi = abs(math.atan2(c.x, -(c.y + 0.01)))
    knots = ((0, 1.676), (0.45, 1.667), (0.8, 1.648), (1.15, 1.630), (1.45, 1.633), (1.85, 1.616), (2.2, 1.565),
             (2.6, 1.528), (math.pi, 1.518))
    for (a0, z0), (a1, z1) in zip(knots, knots[1:]):
        if phi <= a1:
            zh = z0 + (z1 - z0) * (phi - a0) / (a1 - a0)
            break
    if abs(c.x) > 0.079 and c.z < 1.635 and 1.1 < phi < 2.1:
        return False  # ears
    return c.z > zh


def swept_cards(cap, seed=11):
    """Alpha-tested hair cards combed from the hairline back to the gather point, lying just above the cap.
    They break up the cap's silhouette and give the pulled-back hair visible strands and volume."""
    r = random.Random(seed)
    tree = bvh_of(cap)
    me = cap.data
    bm = bmesh.new()
    bm.from_mesh(me)
    edge = [v.co.copy() for v in bm.verts if v.is_boundary]
    bm.free()
    centre = Vector((0, -0.01, 1.60))
    edge.sort(key=lambda p: math.atan2(p.x, -(p.y - centre.y)))
    verts, faces, uvs = [], [], []
    layers = ((110, 0.0, 0.0018, 0.004), (50, 0.2, 0.004, 0.007))
    for count, jitter0, lift0, lift1 in layers:
        for k in range(count):
            i = int((k + r.random() * 0.8) / count * len(edge)) % len(edge)
            start = edge[i]
            if (start - GATHER).length < 0.03:
                continue
            u0 = r.uniform(0.0, 0.74)
            width = r.uniform(0.016, 0.026)
            t0 = r.uniform(0.08, 0.16) + jitter0 * r.random()
            lift = r.uniform(lift0, lift1)
            sway = r.uniform(-0.006, 0.006)
            base = len(verts)
            nseg = 9
            prev = None
            pts = []
            for j in range(nseg + 1):
                t = t0 + (0.97 - t0) * j / nseg
                p = start.lerp(GATHER, t)
                q, n, _, _ = tree.find_nearest(p)
                pts.append((q, n, t))
            for _ in range(3):  # smooth out jumps where the nearest surface point switches
                pts = [pts[j] if j in (0, nseg) else
                       ((pts[j - 1][0] + pts[j][0] * 2 + pts[j + 1][0]) / 4,
                        (pts[j - 1][1] + pts[j][1] * 2 + pts[j + 1][1]).normalized(), pts[j][2]) for j in range(nseg + 1)]
            for j, (q, n, t) in enumerate(pts):
                a = pts[max(0, j - 1)][0]
                b = pts[min(nseg, j + 1)][0]
                tang = (b - a).normalized()
                side = tang.cross(n).normalized()
                ramp = smoothstep(t0, t0 + 0.18, t)
                bulge = (math.sin(math.pi * min(1.0, t * 1.2)) * 0.6 + 0.4) * ramp
                p = q + n * (0.0008 + lift * bulge) + side * sway * math.sin(math.pi * t)
                w = width * (1 - 0.55 * t) * (0.35 + 0.65 * ramp)
                verts += [p - side * w * 0.5, p + side * w * 0.5]
                v = 0.98 - 0.62 * (j / nseg)
                uvs += [sub_uv('card', u0, v), sub_uv('card', u0 + 0.24, v)]
                if j:
                    a0 = base + 2 * j - 2
                    faces.append((a0, a0 + 1, a0 + 3, a0 + 2))
    o = mesh_from('Cards', verts, faces, uvs)
    log('hair cards', len(faces))
    return o


def stage_hair(arm, jacket, bag):
    head = D.objects['Head']
    img = pixels(image_of('AvatarHead'))
    H, W = img.shape[:2]
    me = head.data
    uvl = me.uv_layers[0].data
    # hair faces: where the painted scalp shows in the head texture (dark, low-saturation brown), above the face
    def tex(uv):
        x = min(W - 1, max(0, int(uv.x * W)))
        y = min(H - 1, max(0, int(uv.y * H)))
        return img[y, x]
    hairy = set()
    for p in me.polygons:
        if hairline(p.center):
            hairy.add(p.index)
    cap = dup(head, 'HairCap')
    keep_faces(cap, lambda c, n: True)
    bm = bmesh.new()
    bm.from_mesh(cap.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in hairy], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    # drop small islands (eyebrow specks etc.)
    bm.to_mesh(cap.data)
    bm.free()
    weld(cap, 0.0005)  # the source head is split along its UV seams: close them or they become hairlines
    keep = set().union(*[t[0] for t in parts(cap) if len(t[0]) > 40])
    delete_verts(cap, set(range(len(cap.data.vertices))) - keep)
    smooth_boundary(cap, lambda c: True, 10, bvh_of(head), 0.0008)
    cme = cap.data
    bm = bmesh.new()
    bm.from_mesh(cme)
    bnd = [v.index for v in bm.verts if v.is_boundary]
    bm.free()
    gseed = min(range(len(cme.vertices)), key=lambda i: (cme.vertices[i].co - GATHER).length)
    db = dijkstra(cme, bnd)
    dg = dijkstra(cme, [gseed])
    # volume: thicker over the crown and the back, thin at the hairline
    nrm = [v.normal.copy() for v in cme.vertices]
    for v, n in zip(cme.vertices, nrm):
        d = db[v.index]
        vol = 0.0012 + 0.0065 * smoothstep(0.0, 0.04, d) + 0.008 * smoothstep(1.62, 1.70, v.co.z)
        pull = (GATHER - v.co)
        v.co = v.co + n * vol + pull * 0.03 * smoothstep(0.02, 0.08, d)
    cme.update()
    # flow UVs: v runs from the gather point (0) to the hairline (1); u wraps around the gather axis
    gdir = (GATHER - Vector((0, -0.01, 1.60))).normalized()
    ref = Vector((0, 0, 1))
    e1 = (ref - gdir * ref.dot(gdir)).normalized()
    e2 = gdir.cross(e1)
    cuv = []
    for v in cme.vertices:
        d = (v.co - Vector((0, -0.01, 1.60)))
        az = math.atan2(d.dot(e2), d.dot(e1)) / (2 * math.pi) + 0.5
        t = dg[v.index] / max(1e-5, dg[v.index] + db[v.index])
        cuv.append((az, t))
    lay = cme.uv_layers[0]
    # rebuild UVs per loop, fixing the azimuth wrap per face
    for p in cme.polygons:
        us = [cuv[cme.loops[li].vertex_index][0] for li in p.loop_indices]
        lo = min(us)
        for li in p.loop_indices:
            u, t = cuv[cme.loops[li].vertex_index]
            if u - lo > 0.5:
                u -= 1
            lay.data[li].uv = (u, t * 0.5)
    while len(cme.uv_layers) > 1:
        cme.uv_layers.remove(cme.uv_layers[-1])
    cards = swept_cards(cap)
    # ---------- the braid: hangs from the back of the head down between her shoulder blades
    jt = bvh_of(jacket)
    path = [GATHER + Vector((0, 0.010, -0.004)), Vector((0.011, 0.094, 1.535)), Vector((0.012, 0.094, 1.505)),
            Vector((0.013, 0.098, 1.475)), Vector((0.014, 0.106, 1.445)), Vector((0.015, 0.118, 1.41)),
            Vector((0.016, 0.128, 1.37)), Vector((0.017, 0.130, 1.33)), Vector((0.018, 0.124, 1.29)),
            Vector((0.018, 0.114, 1.25)), Vector((0.018, 0.104, 1.215))]
    # resample evenly; the lower part settles onto the jacket (and over the sling strap)
    dense = []
    for i in range(len(path) - 1):
        for k in range(8):
            dense.append(path[i].lerp(path[i + 1], k / 8))
    dense.append(path[-1])
    L = [0.0]
    for i in range(1, len(dense)):
        L.append(L[-1] + (dense[i] - dense[i - 1]).length)
    total = L[-1]
    def at(s):
        s = max(0, min(total, s))
        for i in range(1, len(L)):
            if L[i] >= s:
                f = (s - L[i - 1]) / max(1e-6, L[i] - L[i - 1])
                return dense[i - 1].lerp(dense[i], f)
        return dense[-1]
    bt = bvh_of(bag)
    ht_ = bvh_of(cap)
    n_lobe = int(total / 0.0165)
    bv, bf, buv, bw = [], [], [], []
    for k in range(n_lobe):
        s0 = k * total / n_lobe
        c = at(s0 + 0.012)
        tdir = (at(s0 + 0.02) - at(s0)).normalized()
        taper = 1.0 - 0.42 * (s0 / total) ** 1.3
        rad_w = 0.029 * taper
        rad_t = 0.015 * taper
        # out-of-surface direction: the nearest of jacket, sling and hair, pushed clear of it
        best = None
        for tree in (jt, bt, ht_):
            q, n, _, dd = tree.find_nearest(c)
            if q is not None and (best is None or dd < best[2]):
                best = (q, n, dd)
        q, n, _ = best
        if n.dot(Vector((0, 1, 0))) < 0.2:
            n = Vector((0, 1, 0))
        if (c - q).dot(n) < rad_t + 0.003:
            c = q + n * (rad_t + 0.003)
        n = (n - tdir * n.dot(tdir)).normalized()
        side = tdir.cross(n).normalized()
        sgn = 1 if k % 2 else -1
        lob_axis = (Quaternion(n, sgn * 0.62) @ tdir).normalized()
        lob_side = lob_axis.cross(n).normalized()
        centre = c + side * sgn * rad_w * 0.28
        base = len(bv)
        seg_u, seg_v = 8, 6
        for j in range(seg_v + 1):
            th = math.pi * j / seg_v
            for i in range(seg_u + 1):
                ph = 2 * math.pi * i / seg_u
                pos = (centre + lob_axis * math.cos(th) * 0.03 * taper
                       + lob_side * math.sin(th) * math.cos(ph) * rad_w * 0.55
                       + n * math.sin(th) * math.sin(ph) * rad_t)
                bv.append(pos)
                buv.append(sub_uv('braid', i / seg_u, j / seg_v))
                bw.append(s0 / total)
        for j in range(seg_v):
            for i in range(seg_u):
                a = base + j * (seg_u + 1) + i
                bf.append((a, a + 1, a + seg_u + 2, a + seg_u + 1))
    braid = mesh_from('Braid', bv, bf, buv)
    # tie and a loose tuft at the end
    end = at(total)
    tq, tn, _, _ = jt.find_nearest(end)
    tdir = (at(total) - at(total - 0.02)).normalized()
    tie = tube_along('Tie', [end - tdir * 0.002, end + tdir * 0.008], 0.0075, seg=10)
    for loop in tie.data.uv_layers[0].data:
        loop.uv = sub_uv('dark', 0.5, 0.5)
    tuft_v, tuft_f, tuft_uv = [], [], []
    for k, ang in enumerate((-0.5, -0.15, 0.2, 0.5)):
        side = tdir.cross(tn).normalized()
        d0 = (Quaternion(tn, ang) @ tdir).normalized()
        sd = d0.cross(tn).normalized()
        base = len(tuft_v)
        for j in range(5):
            f = j / 4
            p = end + tdir * 0.006 + d0 * 0.045 * f + tn * (0.004 + 0.003 * k)
            w = 0.010 * (1 - 0.6 * f)
            tuft_v += [p - sd * w, p + sd * w]
            tuft_uv += [sub_uv('card', 0.1 + 0.2 * k, 1 - f * 0.9), sub_uv('card', 0.25 + 0.2 * k, 1 - f * 0.9)]
            if j:
                tuft_f.append((base + 2 * j - 2, base + 2 * j - 1, base + 2 * j + 1, base + 2 * j))
    tuft = mesh_from('Tuft', tuft_v, tuft_f, tuft_uv)
    # ---------- loose strands at the temples
    sv, sf, suv = [], [], []
    ht = bvh_of(head)
    for sx in (-1, 1):
        for k, (dx, dz, ln, w) in enumerate(((0.0, 0.0, 0.095, 0.009), (0.006, -0.01, 0.08, 0.007), (-0.004, 0.004, 0.065, 0.006))):
            base = len(sv)
            for j in range(9):
                f = j / 8
                p = Vector((sx * (0.066 + dx + 0.012 * f), -0.045 - 0.022 * f + 0.008 * f * f, 1.66 + dz - ln * f))
                q, n, _, _ = ht.find_nearest(p)
                p = q + n * (0.005 + 0.014 * f)
                sd = Vector((0, 0, 1)).cross(n).normalized()
                ww = w * (1 - 0.5 * f)
                sv += [p - sd * ww, p + sd * ww]
                u0 = 0.05 + 0.3 * k
                suv += [sub_uv('card', u0, 1 - f * 0.95), sub_uv('card', u0 + 0.22, 1 - f * 0.95)]
                if j:
                    a = base + 2 * j - 2
                    sf.append((a, a + 1, a + 3, a + 2))
    strands = mesh_from('Strands', sv, sf, suv)
    for o in (cap, strands, cards):
        skin(o, head, arm)
    # braid weights: head at the knot, neck over the trapezius, chest on the front
    for o in (braid, tie, tuft):
        for nm in ('Head', 'Neck', 'Spine2', 'RightShoulder'):
            o.vertex_groups.new(name=nm)
        for v in o.data.vertices:
            if o is braid:
                f = bw[v.index]
            else:
                f = 1.0
            wh = 1 - smoothstep(0.0, 0.22, f)
            wn = smoothstep(0.0, 0.22, f) * (1 - smoothstep(0.22, 0.42, f))
            ws = 1 - wh - wn
            wsh = 0.0
            for nm, w in (('Head', wh), ('Neck', wn), ('Spine2', ws - wsh), ('RightShoulder', wsh)):
                if w > 1e-4:
                    o.vertex_groups[nm].add([v.index], w, 'REPLACE')
        bind(o, arm)
    hair = join([cap, cards, braid, tie, tuft, strands], 'Hair')
    log('hair tris', tri_count(hair))
    return hair



sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mira_tex as mt  # noqa: E402


def cycles_setup():
    sc = C.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = C.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        sc.cycles.device = 'GPU'
    except Exception as e:  # CPU is fine, just slower
        log('cycles cpu', e)
    sc.cycles.samples = 1
    sc.render.bake.margin = 6
    sc.view_settings.view_transform = 'Standard'


def new_img(name, size, float_buffer=True, alpha=False):
    if name in D.images:
        D.images.remove(D.images[name])
    return D.images.new(name, size, size, alpha=alpha, float_buffer=float_buffer)


def bake_pass(o, kind, size, margin=6, samples=1):
    """Bake one data pass of o into a float image and return it as an (H, W, 4) array."""
    mat = D.materials.new('bake_' + kind)
    mat.use_nodes = True
    nt = mat.node_tree
    for nd in list(nt.nodes):
        nt.nodes.remove(nd)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(em.outputs[0], out.inputs[0])
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    if kind == 'pos':
        nt.links.new(geo.outputs['Position'], em.inputs['Color'])
    elif kind == 'nrm':
        nt.links.new(geo.outputs['Normal'], em.inputs['Color'])
    elif kind == 'pt':
        nt.links.new(geo.outputs['Pointiness'], em.inputs['Color'])
    elif kind == 'attr':
        a = nt.nodes.new('ShaderNodeAttribute')
        a.attribute_name = 'part'
        l = nt.nodes.new('ShaderNodeAttribute')
        l.attribute_name = 'luv'
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        comb = nt.nodes.new('ShaderNodeCombineXYZ')
        nt.links.new(l.outputs['Vector'], sep.inputs[0])
        nt.links.new(a.outputs['Fac'], comb.inputs[0])
        nt.links.new(sep.outputs[0], comb.inputs[1])
        nt.links.new(sep.outputs[1], comb.inputs[2])
        nt.links.new(comb.outputs[0], em.inputs['Color'])
    elif kind == 'mask':
        em.inputs['Color'].default_value = (1, 1, 1, 1)
    elif kind == 'ao':
        bsdf = nt.nodes.new('ShaderNodeBsdfDiffuse')
        nt.links.new(bsdf.outputs[0], out.inputs[0])
    img = new_img('bk_' + kind, size)
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = img
    nt.nodes.active = tn
    saved = [sl.material for sl in o.material_slots]
    o.data.materials.clear()
    o.data.materials.append(mat)
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    C.view_layer.objects.active = o
    C.scene.cycles.samples = samples
    bpy.ops.object.bake(type='AO' if kind == 'ao' else 'EMIT', margin=margin, use_clear=True)
    o.data.materials.clear()
    for m_ in saved:
        o.data.materials.append(m_)
    arr = pixels(img)
    D.images.remove(img)
    D.materials.remove(mat)
    return arr


def save_img(arr, path, alpha=False):
    """arr: (H, W, 3|4) display values 0..1, rows bottom-up as Blender stores them."""
    h, w = arr.shape[:2]
    img = new_img('save', w, float_buffer=False, alpha=alpha)
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :arr.shape[2]] = arr
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = 'PNG' if path.endswith('.png') else 'JPEG'
    img.save(quality=88) if path.endswith('.jpg') else img.save()
    D.images.remove(img)


def unwrap(o, margin=0.004):
    me = o.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap')
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    C.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(55), island_margin=margin, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=margin, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')


def atlas_paths(name):
    return {k: os.path.join(TEX, f'{name}_{k}.jpg') for k in ('color', 'normal', 'orm')}


def texture_atlas(o, name, fn, size=2048, nstrength=6.0, **kw):
    """Unwrap o, bake its data passes, texture it in numpy and write color/normal/ORM images."""
    paths = atlas_paths(name)
    uvfile = os.path.join(TEX, f'{name}_uv.npy')
    if not REBAKE and all(os.path.exists(p) for p in list(paths.values()) + [uvfile]):
        uv = np.load(uvfile)
        if len(uv) == len(o.data.loops) * 2:
            me = o.data
            while me.uv_layers:
                me.uv_layers.remove(me.uv_layers[0])
            me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv)
            log('cached', name)
            return paths
        log('uv cache stale', name)
    unwrap(o)
    uv = np.empty(len(o.data.loops) * 2, np.float32)
    o.data.uv_layers[0].data.foreach_get('uv', uv)
    np.save(uvfile, uv)
    log('baking', name)
    maps = {k: bake_pass(o, k, size, margin=0 if k == 'mask' else 6, samples=48 if k == 'ao' else 1)
            for k in ('mask', 'pos', 'nrm', 'attr', 'pt', 'ao')}
    valid = maps['mask'][..., 0] > 0.5
    grown = maps['pos'][..., 3] > 0.5  # bake margin extends data passes beyond the islands
    sel = grown
    P = maps['pos'][sel][:, :3]
    N = maps['nrm'][sel][:, :3]
    part = np.round(maps['attr'][sel][:, 0])
    luv = maps['attr'][sel][:, 1:3]
    ao = maps['ao'][sel][:, 0]
    pt = maps['pt'][sel][:, 0]
    res = fn(P, N, part, luv, ao, pt, **kw)
    H = np.zeros(valid.shape, np.float32)
    col = np.zeros(valid.shape + (3,), np.float32)
    orm = np.zeros(valid.shape + (3,), np.float32)
    col[sel] = mt.to_srgb(res.col * (0.75 + 0.25 * ao[:, None]))
    H[sel] = res.height
    orm[sel] = np.stack([np.ones_like(ao), np.clip(res.rough, 0.05, 1), np.clip(res.metal, 0, 1)], -1)
    col = mt.dilate(col, sel, 8)
    orm = mt.dilate(orm, sel, 8)
    H = mt.dilate(H, sel, 8)
    nrm = mt.height_to_normal(mt.blur(H, 1), nstrength)
    save_img(col, paths['color'])
    save_img(nrm, paths['normal'])
    save_img(orm, paths['orm'])
    return paths


def pbr_material(name, paths, alpha=None, double=False):
    m = D.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Specular IOR Level'].default_value = 0.5
    ci = nt.nodes.new('ShaderNodeTexImage')
    ci.image = D.images.load(paths['color'], check_existing=True)
    nt.links.new(ci.outputs['Color'], b.inputs['Base Color'])
    if alpha:
        nt.links.new(ci.outputs['Alpha'], b.inputs['Alpha'])
        m.blend_method = 'CLIP' if hasattr(m, 'blend_method') else None
        m.alpha_threshold = 0.5 if hasattr(m, 'alpha_threshold') else None
    if paths.get('normal'):
        ni = nt.nodes.new('ShaderNodeTexImage')
        ni.image = D.images.load(paths['normal'], check_existing=True)
        ni.image.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(ni.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if paths.get('orm'):
        oi = nt.nodes.new('ShaderNodeTexImage')
        oi.image = D.images.load(paths['orm'], check_existing=True)
        oi.image.colorspace_settings.name = 'Non-Color'
        sp = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(oi.outputs['Color'], sp.inputs[0])
        nt.links.new(sp.outputs['Green'], b.inputs['Roughness'])
        nt.links.new(sp.outputs['Blue'], b.inputs['Metallic'])
    else:
        b.inputs['Roughness'].default_value = paths.get('rough', 0.5)
    m.use_backface_culling = not double
    return m


def set_material(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.material_index = 0


# ---------------------------------------------------------------- skin: atlas the head, arms, eyes and teeth
def stage_skin(arm):
    paths = {k: os.path.join(TEX, f'skin_{k}.jpg') for k in ('color', 'normal', 'orm')}
    head = D.objects['Head']
    parts_ = [('Head', 'AvatarHead', (0.0, 0.5, 0.5)), ('Body', 'AvatarBody', (0.5, 0.5, 0.5)),
              ('EyeL', 'AvatarLeftEyeball', (0.0, 0.25, 0.25)), ('EyeR', 'AvatarRightEyeball', (0.0, 0.25, 0.25)),
              ('TeethLo', 'AvatarTeethLower', (0.25, 0.25, 0.25)), ('TeethUp', 'AvatarTeethUpper', (0.25, 0.25, 0.25))]
    S = 2048
    if REBAKE or not all(os.path.exists(p) for p in paths.values()):
        log('skin atlas')
        col = np.zeros((S, S, 3), np.float32)
        nrm = np.zeros((S, S, 3), np.float32)
        nrm[..., 2] = 1
        nrm[...] = (0.5, 0.5, 1.0)
        orm = np.ones((S, S, 3), np.float32) * (1, 0.55, 0)
        cycles_setup()
        hp = bake_pass(head, 'pos', 1024, margin=4)
        hao = bake_pass(head, 'ao', 1024, margin=4, samples=96)[..., 0]
        for obj, mat, (u0, v0, sc) in parts_:
            c = pixels(image_of(mat))[..., :3]
            nimg = image_of(mat, 'Normal')
            nn = pixels(nimg)[..., :3] if nimg else None
            size = int(S * sc)
            if c.shape[0] != size:
                c = resize(c, size)
                nn = resize(nn, size) if nn is not None else None
            if obj == 'Head':
                c = edit_face(c, hp, hao)
                rg = pixels(image_of(mat, 'Roughness'))[..., 1]
                rough = np.clip(rg * 1.05 + 0.05, 0.3, 0.85)
            else:
                rough = np.full(c.shape[:2], {'Body': 0.62}.get(obj, 0.3 if 'Eye' in obj else 0.4), np.float32)
                if 'Eye' in obj:
                    c = paint_iris(c)
                if obj == 'Body':
                    c = tone_skin(c, None)
            r0, c0 = int(v0 * S), int(u0 * S)
            col[r0:r0 + size, c0:c0 + size] = c
            if nn is not None and 'Eye' not in obj:
                nrm[r0:r0 + size, c0:c0 + size] = nn
            orm[r0:r0 + size, c0:c0 + size, 1] = rough
        save_img(col, paths['color'])
        save_img(nrm, paths['normal'])
        save_img(orm, paths['orm'])
    for n in ('EyeL', 'EyeR'):
        me = D.objects[n].data
        cen = sum((v.co for v in me.vertices), Vector()) / len(me.vertices)
        bm = bmesh.new()
        bm.from_mesh(me)
        flip = [f for f in bm.faces if f.normal.dot(f.calc_center_median() - cen) < 0]
        bmesh.ops.reverse_faces(bm, faces=flip)
        bm.to_mesh(me)
        bm.free()
        # the imported custom normals on the recessed iris point sideways (bright Fresnel sheen); use sphere normals
        me.normals_split_custom_set_from_vertices([tuple((v.co - cen).normalized()) for v in me.vertices])
        log('eye faces flipped', n, len(flip))
    for obj, mat, (u0, v0, sc) in parts_:
        o = D.objects[obj]
        me = o.data
        while len(me.uv_layers) > 1:
            me.uv_layers.remove(me.uv_layers[-1])
        for d in me.uv_layers[0].data:
            d.uv = (u0 + d.uv.x * sc, v0 + d.uv.y * sc)
    return paths


def resize(a, size):
    """Nearest-neighbour resample of an (H, W, C) array to size x size (sources are power-of-two)."""
    h = a.shape[0]
    idx = (np.arange(size) * h / size).astype(int)
    out = a[idx][:, idx]
    if size > h:  # soften upscales
        out = mt.blur(out, 1)
    return out


def paint_iris(c):
    """Source eyes: the sclera is a planar disc (pupil at its centre) and the iris is a recessed ring
    mapped to the bottom strip (v < 0.16). Make the iris a deep brown and calm the red-veined sclera."""
    n = c.shape[0]
    yy, xx = (np.mgrid[0:n, 0:n] + 0.5) / n
    lum = c.mean(-1, keepdims=True)
    r = np.hypot(xx - 0.5, yy - 0.61)
    # warm, slightly shadowed sclera: a pure white eyeball reads as a stare
    sclera = mt.to_srgb(mt.lin((182, 166, 152)) * (0.78 + 0.22 * mt.ss(0.42, 0.2, r))[..., None]) \
        * (0.95 + 0.05 * lum / max(1e-3, lum.mean()))
    out = c * 0.08 + sclera * 0.92
    # the iris strip (v < 0.225) runs from the limbus (v = 0) to the pupil edge
    band = yy < 0.225
    t = np.clip(yy / 0.225, 0, 1)
    fib = 0.78 + 0.22 * np.sin(xx * 2 * np.pi * 43) * np.sin(xx * 2 * np.pi * 17 + yy * 40)
    fib = fib * (0.9 + 0.1 * np.sin(xx * 2 * np.pi * 120))
    level = 0.42 + 0.58 * mt.ss(0.0, 0.16, t) + 0.25 * np.exp(-((t - 0.62) / 0.08) ** 2)
    level = level * mt.ss(0.9, 0.78, t) + 0.03
    iris = mt.to_srgb(mt.lin((84, 50, 28)) * (level * fib)[..., None])
    out = np.where(band[..., None], iris, out)
    out = np.where((r < 0.115)[..., None] & ~band[..., None], 0.015, out)
    return out


SKIN_TARGET = (166, 112, 84)  # mean albedo, sRGB: warm medium-brown


def tone_skin(c, mask):
    """Shift a skin texture (display values) so its mean matches SKIN_TARGET, keeping its detail."""
    lin_ = mt.lin(c * 255)
    m = mask if mask is not None else (c.sum(-1) > 0.15)
    mean = lin_[m].mean(0)
    k = mt.lin(SKIN_TARGET) / mean
    return mt.to_srgb(lin_ * k)


def edit_face(c, hp, ao=None):
    """Natural make-up for Mira: no bindi, toned-down lips, fuller brows, deeper skin, dark scalp paint."""
    P = hp[..., :3]
    have = hp[..., 3] > 0.5
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    lum = c @ np.array([0.3, 0.59, 0.11], np.float32)
    phi = np.abs(np.arctan2(x, -(y + 0.01)))
    knots = np.array([(0, 1.676), (0.45, 1.667), (0.8, 1.648), (1.15, 1.630), (1.45, 1.633), (1.85, 1.616),
                      (2.2, 1.565), (2.6, 1.528), (math.pi, 1.518)])
    zh = np.interp(phi, knots[:, 0], knots[:, 1])
    scalp = have & (z > zh - 0.004)
    # the source paints long hair down the sides; anything hair-coloured below Mira's hairline becomes skin
    ear = (np.abs(x) > 0.072) & (z > 1.545) & (z < 1.62) & (phi > 1.15) & (phi < 2.15)
    painted = have & (phi > 0.95) & (z > 1.47) & ~scalp & (~ear | (lum < 0.45))
    lips = (have & (np.abs(x) < 0.034) & (z > 1.505) & (z < 1.565) & (y < -0.07)) * mt.ss(0.24, 0.42, c[..., 0] - c[..., 1])
    skin = have & ~scalp & ~painted & (lum > 0.3)
    c = tone_skin(c, skin)
    lum = c @ np.array([0.3, 0.59, 0.11], np.float32)
    smean = c[skin].mean(0)
    pn = mt.blur(painted.astype(np.float32), 2)
    noise = 0.94 + 0.12 * np.random.default_rng(3).random(pn.shape).astype(np.float32)
    c = c + (smean * mt.blur(noise[..., None], 2) - c) * pn[..., None]
    # lips: natural tone a little deeper than the skin instead of pink lipstick
    lips_soft = mt.blur(lips.astype(np.float32), 2)
    lm = lips > 0.5
    lc = np.clip(lum[..., None] / max(1e-3, lum[lm].mean() if lm.any() else 1), 0.6, 1.3) * mt.to_srgb(mt.lin((136, 80, 68)))
    c = c + (lc - c) * np.clip(lips_soft * 1.3, 0, 1)[..., None] * 0.92
    # bindi: fill the dot with the surrounding skin
    bindi = have & (np.abs(x) < 0.008) & (z > 1.6) & (z < 1.645) & (y < -0.08) & (lum < 0.3)
    if bindi.any():
        ring = have & (np.abs(x) < 0.02) & (np.abs(z - 1.622) < 0.02) & (y < -0.08) & ~mt.blur(bindi.astype(np.float32), 3).astype(bool)
        c[mt.blur(bindi.astype(np.float32), 2) > 0.01] = c[ring].mean(0)
    # soften the source's heavy eyeliner and smoky lids: keep a thin lash line only
    for sx in (-1, 1):
        ex, ez = sx * 0.0305, 1.598
        dx, dz = (x - ex) / 0.019, (z - ez) / 0.011
        rr = np.sqrt(dx * dx + dz * dz)
        region = have & (y < -0.055) & (rr < 1.4)
        ring = mt.ss(1.4, 1.0, rr)
        dark_ = np.clip((smean @ np.array([0.3, 0.59, 0.11], np.float32)) * 0.75 - lum, 0, 1)
        lift = region * ring * mt.ss(0.0, 0.25, dark_) * 0.7
        target = smean * 0.62
        c = c + (target - c) * lift[..., None]
    lum = c @ np.array([0.3, 0.59, 0.11], np.float32)
    # brows: erase the source's painted band, then paint full, dark brows from short strokes
    ax = np.abs(x)
    old = have & (y < -0.05) & (ax > 0.004) & (ax < 0.072) & (z > 1.598) & (z < 1.636)
    oldm = mt.blur((old & (lum < (smean @ np.array([0.3, 0.59, 0.11], np.float32)) * 0.97)).astype(np.float32), 3)
    c = c + (smean * mt.blur(noise[..., None], 2) * 0.97 - c) * (np.clip(oldm * 1.6, 0, 1) * mt.ss(1.6005, 1.6095, z))[..., None]
    t = np.clip((ax - 0.010) / 0.050, 0, 1)
    zc = 1.6185 + 0.0055 * np.sin(np.pi * np.clip(t * 1.2, 0, 1)) - 0.0045 * t
    thick = 0.0042 * (1 - 0.5 * t) + 0.0013
    d = z - zc
    brow = have & (y < -0.055) & (ax > 0.008) & (ax < 0.064)
    sel = brow
    Pq = np.stack([ax[sel] * 140.0, (d[sel] + ax[sel] * 0.12) * 1500.0, np.zeros(sel.sum())], -1).astype(np.float32)
    hairs = np.zeros(z.shape, np.float32)
    hairs[sel] = mt.ss(0.3, 0.65, mt.fbm(Pq, (1.0, 1.0, 1.0), 2, 21))
    shape = brow * mt.ss(thick, thick * 0.45, np.abs(d)) * mt.ss(0.008, 0.016, ax) * mt.ss(0.064, 0.052, ax)
    bm = np.clip(shape * (0.55 + 0.6 * hairs), 0, 1)
    bm = mt.blur(bm.astype(np.float32), 1)
    k = np.clip(bm * 0.95, 0, 1)[..., None]
    c = c * (1 - k) + mt.to_srgb(mt.lin((30, 21, 17))) * k
    # ambient occlusion baked with the hair, lashes and eyes in place: depth in the sockets, under the nose
    # and jaw, and a soft shadow along the hairline
    if ao is not None:
        aoc = np.clip(ao, 0, 1) ** 0.8
        c = c * (0.5 + 0.5 * aoc)[..., None] * np.array([1.0, 0.96, 0.94], np.float32) ** (1 - aoc)[..., None]
    # painted scalp hair under the hair cap: near-black brown
    sc = mt.blur(scalp.astype(np.float32), 2)
    hairc = mt.to_srgb(mt.lin((36, 26, 20))) * (0.7 + 0.6 * (lum / max(1e-3, lum[scalp].mean() if scalp.any() else 1)))[..., None]
    c = c + (hairc - c) * sc[..., None]
    return np.clip(c, 0, 1)


# ---------------------------------------------------------------- hair texture
def hair_texture():
    paths = {'color': os.path.join(TEX, 'hair_color.png'), 'normal': os.path.join(TEX, 'hair_normal.jpg')}
    if not REBAKE and all(os.path.exists(p) for p in paths.values()):
        return paths
    S = 1024
    rgba = np.zeros((S, S, 4), np.float32)
    height = np.zeros((S, S), np.float32)
    dark, light = mt.lin((20, 15, 12)), mt.lin((66, 48, 37))

    def strands(w, h, density=1.0, seed=0, wave=2.0):
        r = np.random.default_rng(seed)
        b = r.random(w).astype(np.float32)
        b = (b + np.roll(b, 1) * 0.6 + np.roll(b, -1) * 0.6) / 2.2
        clump = np.repeat(r.random(w // 16 + 1), 16)[:w]
        clump = (clump + np.roll(clump, 8)) * 0.5
        v = np.linspace(0, 1, h, dtype=np.float32)[:, None]
        cols = np.arange(w)[None, :]
        shift = (wave * np.sin(v * 9 + 2 * np.pi * cols / w * 7)).astype(int)
        idx = (cols + shift) % w
        bri = b[idx] * 0.65 + clump[idx] * 0.35
        bri = bri * (0.85 + 0.15 * np.sin(v * 37 + 2 * np.pi * cols / w * 51))
        return bri, idx

    # cap (bottom half, full width): strands along v; ragged ends at the hairline (v -> 1)
    h = S // 2
    bri, idx = strands(S, h, seed=1)
    col = dark + (light - dark) * (bri[..., None] ** 1.6)
    ends = 0.86 + 0.14 * np.random.default_rng(2).random(S).astype(np.float32) ** 0.5
    v = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    alpha = (v < ends[idx]).astype(np.float32)
    rgba[:h, :, :3] = col
    rgba[:h, :, 3] = alpha
    height[:h] = bri
    # card region: clumped locks with soft gaps between them, each strand ending at its own tip (v -> 0)
    w0, w1 = 0, S // 2
    hh = S // 2
    bri, idx = strands(w1 - w0, hh, seed=3, wave=3)
    r = np.random.default_rng(4)
    cols = np.arange(w1 - w0)
    clump = np.zeros(w1 - w0, np.float32)
    for c0 in range(-8, w1 - w0, 14):
        cw = r.uniform(6, 13)
        cc = c0 + r.uniform(0, 8)
        clump = np.maximum(clump, np.clip(1 - np.abs(cols - cc) / cw, 0, 1) ** 0.6)
    keep = (clump * (0.75 + 0.25 * r.random(w1 - w0)) > 0.35).astype(np.float32)
    keep = keep * (r.random(w1 - w0) > 0.12)
    v = np.linspace(0, 1, hh, dtype=np.float32)[:, None]
    tip = 0.04 + 0.3 * r.random(w1 - w0).astype(np.float32) * (1.2 - clump)
    a = keep[idx] * (v > tip[idx])
    rgba[S // 2:, w0:w1, :3] = (dark + (light - dark) * (bri[..., None] ** 1.5)) * (0.7 + 0.3 * clump[idx][..., None])
    rgba[S // 2:, w0:w1, 3] = a
    height[S // 2:, w0:w1] = bri * (0.5 + 0.5 * clump[idx])
    # braid lobes: opaque, darker in the crossings between lobes
    u0, u1 = S // 2, int(S * 0.875)
    bri, idx = strands(u1 - u0, S // 2, seed=5, wave=1)
    v = np.linspace(0, 1, S // 2, dtype=np.float32)[:, None]
    shade = np.sin(np.pi * v) ** 0.6
    rgba[S // 2:, u0:u1, :3] = (dark + (light - dark) * (bri[..., None] ** 1.5)) * (0.35 + 0.65 * shade[..., None])
    rgba[S // 2:, u0:u1, 3] = 1
    height[S // 2:, u0:u1] = bri * shade
    # solid dark patch for lashes and the hair tie
    rgba[int(S * 0.88):, int(S * 0.88):, :3] = mt.lin((12, 10, 9))
    rgba[int(S * 0.88):, int(S * 0.88):, 3] = 1
    out = rgba.copy()
    out[..., :3] = mt.to_srgb(rgba[..., :3])
    save_img(out, paths['color'], alpha=True)
    save_img(mt.height_to_normal(mt.blur(height, 1), 1.6), paths['normal'])
    return paths


def stage_materials(arm, dress, hair):
    cycles_setup()
    for o in D.objects:
        if o.name.startswith('Src'):
            o.hide_render = True
    feet = {sx: tuple(arm.data.bones[n + 'Foot'].head_local) for sx, n in ((1, 'Left'), (-1, 'Right'))}
    legs = {sx: tuple(arm.data.bones[n + 'Leg'].head_local) for sx, n in ((1, 'Left'), (-1, 'Right'))}
    case = None
    gear = dress['gear']
    pa = gear.data.attributes['part'].data
    pts = [p.center for p in gear.data.polygons if round(pa[p.index].value) == 25]
    nrs = [p.normal for p in gear.data.polygons if round(pa[p.index].value) == 25]
    wc = sum(pts, Vector()) / len(pts)
    wn = max(nrs, key=lambda n: n.z)
    fabric = join([dress['henley'], dress['pants'], dress['bag']], 'Fabric')
    gearall = join([dress['boots'], gear], 'Gear')
    jp = texture_atlas(dress['jacket'], 'jacket', mt.jacket, nstrength=3.5, open_fn=np.vectorize(half_open))
    fp = texture_atlas(fabric, 'fabric', mt.fabric, nstrength=5.0, legs=legs)
    gp = texture_atlas(gearall, 'gear', mt.gear, nstrength=5.0, feet=feet, watch=(tuple(wc), tuple(wn)))
    sp = stage_skin(arm)
    hp = hair_texture()
    mats = dict(
        skin=pbr_material('Skin', sp),
        hair=pbr_material('Hair', hp, alpha=True, double=True),
        jacket=pbr_material('Leather_Jacket', jp, double=True),
        fabric=pbr_material('Fabric', fp, double=True),
        gear=pbr_material('Gear', gp),
    )
    hb = mats['hair'].node_tree.nodes['Principled BSDF']
    hb.inputs['Roughness'].default_value = 0.68
    hb.inputs['Specular IOR Level'].default_value = 0.17
    for n in ('Head', 'Body', 'EyeL', 'EyeR', 'TeethLo', 'TeethUp'):
        set_material(D.objects[n], mats['skin'])
    lashes = D.objects['Lashes']
    for d in lashes.data.uv_layers[0].data:
        d.uv = sub_uv('dark', 0.5, 0.5)
    while len(lashes.data.uv_layers) > 1:
        lashes.data.uv_layers.remove(lashes.data.uv_layers[-1])
    set_material(lashes, mats['hair'])
    set_material(hair, mats['hair'])
    set_material(dress['jacket'], mats['jacket'])
    set_material(fabric, mats['fabric'])
    set_material(gearall, mats['gear'])
    return dict(fabric=fabric, gear=gearall)



def stage_export(arm, groups, dress, hair):
    for o in list(D.objects):
        if o.name.startswith('Src') or o.name.startswith('W_'):
            D.objects.remove(o)
    decimate(D.objects['Lashes'], 0.3)
    for n in ('TeethLo', 'TeethUp'):
        decimate(D.objects[n], 0.35)
    body = join([D.objects[n] for n in ('Head', 'Body', 'EyeL', 'EyeR', 'TeethLo', 'TeethUp')], 'Body')
    hair = join([hair, D.objects['Lashes']], 'Hair')
    meshes = [body, hair, dress['jacket'], groups['fabric'], groups['gear']]
    # feet on the floor
    zmin = min(v.co.z for o in meshes for v in o.data.vertices)
    C.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for b in arm.data.edit_bones:
        b.head.z -= zmin
        b.tail.z -= zmin
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in meshes:
        for v in o.data.vertices:
            v.co.z -= zmin
        for a in list(o.data.attributes):
            if a.name in ('part', 'luv'):
                o.data.attributes.remove(a)
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        C.view_layer.objects.active = o
        bpy.ops.object.vertex_group_limit_total(limit=4)
        bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    top = max(v.co.z for o in meshes for v in o.data.vertices)
    log('height', round(top, 4), 'lifted', round(-zmin, 4))
    for o in D.objects:
        if o.type == 'MESH' and o not in meshes:
            D.objects.remove(o)
    tris = {o.name: tri_count(o) for o in meshes}
    log('tris', tris, 'total', sum(tris.values()))
    # hair: alpha-tested cards (glTF MASK via a Round node on alpha)
    m = D.materials['Hair']
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    link = b.inputs['Alpha'].links[0]
    rnd = nt.nodes.new('ShaderNodeMath')
    rnd.operation = 'ROUND'
    nt.links.new(link.from_socket, rnd.inputs[0])
    nt.links.new(rnd.outputs[0], b.inputs['Alpha'])
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=False,
                              export_animations=False, export_skins=True, export_morph=False,
                              export_image_format='AUTO', export_texcoords=True, export_normals=True,
                              export_tangents=False, export_materials='EXPORT', export_cameras=False,
                              export_lights=False, export_draco_mesh_compression_enable=False)
    log('wrote', OUT, round(os.path.getsize(OUT) / 1e6, 2), 'MB')


if __name__ == '__main__':
    arm = stage_base()
    def checkpoint(name):
        if STOP == name:
            if BLEND:
                bpy.ops.wm.save_as_mainfile(filepath=BLEND)
            sys.exit(0)
    checkpoint('base')
    dress = stage_dress(arm)
    checkpoint('dress')
    hair = stage_hair(arm, dress['jacket'], dress['bag'])
    checkpoint('hair')
    groups = stage_materials(arm, dress, hair)
    checkpoint('materials')
    stage_export(arm, groups, dress, hair)
    if BLEND:
        bpy.ops.wm.save_as_mainfile(filepath=BLEND)
