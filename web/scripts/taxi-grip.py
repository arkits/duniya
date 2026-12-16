"""Run blender -b -t 4 -P scripts/taxi-grip.py from web/.
Right hand closed around a 360 mm wheel, in wheel coordinates (millimetres),
and the same hand open with its palm on the horn pad, which lies at z = 0.
The game mirrors the grip and bends each wrist separately.
"""
import math
import os
import random
import bpy
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

bpy.ops.wm.read_factory_settings(use_empty=True)
parts = []


def oval(pos, radii, rotation=Matrix.Identity(3), segments=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=segments*2//3)
    o = bpy.context.object
    o.data.transform(Matrix.Translation(pos) @ rotation.to_4x4() @
                     Matrix.Diagonal((*radii, 1)))
    parts.append(o)
    return o


def tendon(rows):
    for (a, r), (b, t) in zip(rows, rows[1:]):
        v = Vector(b) - Vector(a)
        bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=r, radius2=t, depth=v.length)
        o = bpy.context.object
        o.data.transform(Matrix.Translation(Vector(a) + v * .5) @
                         v.to_track_quat('Z', 'Y').to_matrix().to_4x4())
        parts.append(o)
    for p, r in rows:
        oval(p, (r, r, r))


def skin_sections(rows):
    # Sections across the palm, carpal bones and two forearm muscle bellies.
    verts, faces = [], []
    n = 40
    for z, x, y, w, h, twist in rows:
        for i in range(n):
            a = i * math.tau / n
            p = Matrix.Rotation(twist, 3, 'Z') @ Vector((w*math.cos(a), h*math.sin(a), 0))
            j = len(verts)
            k = j+1 if i+1 < n else j+1-n
            verts.append((x+p.x, y+p.y, z))
            if j >= n:
                faces.append((j-n, k-n, k, j))
    faces += [tuple(reversed(range(n))), tuple(range(len(verts)-n, len(verts)))]
    m = bpy.data.meshes.new("Palm")
    m.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("Palm", m)
    bpy.context.collection.objects.link(obj)
    parts.append(obj)


skin_sections([
    (-19,211,4,7,23,.05), (-10,211,1,14,37,0), (6,213,-2,18,44,-.08),
    (22,212,-6,20,45,-.09), (39,210,-12,24,43,-.08),
    (53,211,-19,25,39,-.03), (68,216,-26,23,34,.01),
    (82,220,-31,21,32,.07), (91,221,-32,22,32,.08),
    (103,221,-32,22,32,.12), (125,221,-32,25,34,.2),
    (161,221,-32,30,37,.39), (209,221,-32,38,42,.57),
    (267,221,-32,45,46,.72), (315,221,-32,44,43,.89),
    (390,221,-32,36,37,1)])
# The four proximal knuckles form a shallow arc. Each curled finger passes
# behind the leather, then hooks back onto the inside of the rim.
for i,(y,r,reach) in enumerate([(33,10,0),(12,10.6,4),(-9,10,1),(-28,8.8,-7)]):
    x = 209 - (i-1)**2 * 1.4
    tendon([((x+6,y-6,15),r*1.29), ((x,y,-9+i),r*1.16),
            ((x-7,y+1,-19),r*.97), ((177,y+1,-27),r),
            ((159-reach*.4,y,-21),r*.9), ((154-reach*.18,y-2,-5+reach),r*.88),
            ((159,y-3,6+reach),r*.83)])
    # Extensors under the back of the hand.
    tendon([((x+8,y,-8),5), ((226,y*.88-8,23),4),
            ((229,y*.62-19,56),3)])
# Thenar pad, web, thumb resting diagonally across the seam.
oval((197,7,32),(18,25,22))
tendon([((205,3,44),17), ((187,16,33),15), ((171,26,26),12.8),
        ((158,37,20),11), ((152,44,14),10.6)])
oval((226,-51,84),(9,10,12))


def fuse(name, ratio):
    bpy.ops.object.select_all(action='DESELECT')
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    o.data.remesh_voxel_size = 1.34
    bpy.ops.object.voxel_remesh()
    for kind, settings in [('SMOOTH', dict(factor=.84, iterations=10)),
                           ('DECIMATE',dict(ratio=ratio))]:
        mod = o.modifiers.new(kind, kind)
        for prop, value in settings.items():
            setattr(mod, prop, value)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    parts.clear()
    return o


o = fuse('Grip', .115)
# A slightly domed thumbnail with a pale free edge.
nail = oval((156,43,22.7),(7.4,8.7,2.4),
            Matrix.Rotation(.72,3,'Z') @ Matrix.Rotation(-.59,3,'X'))
nail.name = 'Thumbnail'
parts.clear()

# The open hand, fingers up and thumb to the left, seen from the back. The
# forearm leaves the wrist towards the driver along FOREARM.
WRIST = Vector((2, -64, 27))
FOREARM = Vector((0, -.6, .8))


def limb_sections(rows):
    # Ellipses square to a path in the yz plane: along it, half width, half
    # thickness. Each row is y, z, the path's direction, width, thickness, x.
    verts, faces = [], []
    n = 40
    for y, z, d, w, h, x in rows:
        d = Vector(d).normalized()
        across = Vector((1, 0, 0))
        back = across.cross(d)
        for i in range(n):
            a = i * math.tau / n
            j = len(verts)
            k = j+1 if i+1 < n else j+1-n
            verts.append(Vector((x, y, z)) + across*w*math.cos(a) + back*h*math.sin(a))
            if j >= n:
                faces.append((j-n, k-n, k, j))
    faces += [tuple(reversed(range(n))), tuple(range(len(verts)-n, len(verts)))]
    m = bpy.data.meshes.new("Limb")
    m.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("Limb", m)
    bpy.context.collection.objects.link(obj)
    parts.append(obj)


down = (0, -1, 0)
limb_sections([
    (50, 17, down, 34, 10, -1), (40, 17, down, 41, 13, -1), (18, 17, down, 42, 14.5, -1),
    (-8, 17, down, 40, 16, 0), (-30, 18, (0, -1, .1), 36, 17, 1),
    (-48, 21, (0, -1, .3), 32, 18.5, 2), (-58, 24, (0, -1, .7), 30, 19.5, 2)] + [
    (*(WRIST + FOREARM * t)[1:], FOREARM, w, h, 2)
    for t, w, h in [(2,30,20.5), (14,30,21.5), (34,32,24), (70,36,30), (118,42,38),
                    (176,46,44), (224,45,43), (299,38,36)]])
# Nearly straight fingers, resting over the edge of the pad.
nails = []
for x, y, lengths, r, lean in [(-31,42,(40,25,20),9.6,-.11), (-10.5,47,(44,28,21),10,-.02),
                              (10.5,44,(41,26,21),9.5,.06), (30,34,(32,20,18),8.4,.17)]:
    p, rows = Vector((x, y-6, 18)), [(Vector((x*.94, y-30, 18)), r*1.1)]
    for k, (length, drop) in enumerate(zip((8, *lengths), (.02, -.02, -.2, -.36))):
        d = Vector((math.sin(lean), math.cos(lean), drop)).normalized()
        rows.append((p.copy(), r * (1.2, 1.1, 1, .9)[k]))
        p = p + d * length
    rows.append((p - d * r * .7, r * .8))
    tendon(rows)
    turn = Matrix.Rotation(-lean, 3, 'Z') @ Matrix.Rotation(-.34, 3, 'X')
    nails.append((p - d * r * .95 + Vector((0, 2, r * .72)), (r*.66, r*.88, 2), turn))
    # Extensors under the back of the hand.
    tendon([((x,y-4,25.5),4.6), ((x*.72,y*.3,29),3.6), ((x*.45+1,-34,32),2.6)])
# Thenar pad, the heel of the hand and the thumb lying beside the index.
oval((-21,-17,15),(20,28,14))
oval((24,-22,14),(16,28,13))
tendon([((-20,-34,18),16), ((-40,-12,17),14), ((-57,10,15),11.4),
        ((-67,31,12),10), ((-71,44,10),8.6)])
nails.append((Vector((-72,41,17.5)), (6.6,8.6,2.2),
              Matrix.Rotation(.3,3,'Z') @ Matrix.Rotation(-.2,3,'X') @ Matrix.Rotation(-.35,3,'Y')))
open_hand = fuse('Press', .05)
press_nails = [oval(*n, segments=12) for n in nails]
bpy.ops.object.select_all(action='DESELECT')
for part in press_nails:
    part.select_set(True)
bpy.context.view_layer.objects.active = press_nails[0]
bpy.ops.object.join()
press_nails = bpy.context.object
press_nails.name = 'PressNails'
rng = random.Random(45)
rays = [Vector((rng.uniform(-1,1),rng.uniform(-1,1),rng.uniform(-1,1))).normalized() for i in range(48)]


def tint(o, nail, shade_of, pale):
    bvh = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get())
    for obj in [o, nail]:
        m = obj.data
        for p in m.polygons:
            p.use_smooth = True
        colors = m.color_attributes.new(name='Skin',type='BYTE_COLOR',domain='POINT')
        for v in m.vertices:
            p = v.co
            if obj == nail:
                c = (.74,.433,.317) if pale(p) else (.58,.239,.173)
            else:
                contact, inside = shade_of(p)
                # Occlusion in the webs and between the fingers survives low quality.
                rays_out = [r for r in rays if r.dot(v.normal) > .08]
                occlusion = sum(1-hit/35 for r in rays_out
                                if (hit:=bvh.ray_cast(p+v.normal*.45,r,35)[3]) is not None)/len(rays_out)
                mottling = noise.noise(p*.056) + noise.noise(p*.26)*.35
                shade = (1-.75*occlusion)*(1-.53*contact)*(1+.085*mottling)
                c = [shade*k for k in (.39+inside*.1,.153+inside*.062,.077+inside*.045)]
            colors.data[v.index].color = (*c,1)
        m.transform(Matrix.Rotation(math.pi/2,4,'X') @ Matrix.Scale(.001,4))


def on_rim(p):
    d = abs(math.hypot(p.x,p.y)-180)
    return max(0,1-(math.hypot(d,p.z)-14)/16), max(0,min(1,(204-p.x)/27))


def on_pad(p):
    # The palm is paler, and dark where it meets the pad.
    return max(0,min(1,1-p.z/9)), max(0,min(1,(15-p.z)/10)) if p.y > -60 else 0


tint(o, nail, on_rim, lambda p: p.y-p.x > -105)
tint(open_hand, press_nails, on_pad, lambda p: False)
bpy.ops.export_scene.gltf(filepath=os.path.abspath("public/models/taxi-grip.glb"),
                          export_format='GLB',export_animations=False,export_vertex_color='ACTIVE')
