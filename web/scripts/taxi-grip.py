"""Run blender -b -t 4 -P scripts/taxi-grip.py from web/.
Right hand closed around a 360 mm wheel, in wheel coordinates (millimetres).
The game mirrors this mesh and bends the wrist separately on each side.
"""
import math
import os
import random
import bpy
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

bpy.ops.wm.read_factory_settings(use_empty=True)
parts = []


def oval(pos, radii, rotation=Matrix.Identity(3)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16)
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
bpy.ops.object.select_all(action='SELECT')
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
o = bpy.context.object
o.name = 'Grip'
o.data.remesh_voxel_size = 1.34
bpy.ops.object.voxel_remesh()
for kind, settings in [('SMOOTH', dict(factor=.84, iterations=10)),
                       ('DECIMATE',dict(ratio=.115))]:
    mod = o.modifiers.new(kind, kind)
    for prop, value in settings.items():
        setattr(mod, prop, value)
    bpy.ops.object.modifier_apply(modifier=mod.name)
# A slightly domed thumbnail with a pale free edge.
nail = oval((156,43,22.7),(7.4,8.7,2.4),
            Matrix.Rotation(.72,3,'Z') @ Matrix.Rotation(-.59,3,'X'))
nail.name = 'Thumbnail'
rng = random.Random(45)
rays = [Vector((rng.uniform(-1,1),rng.uniform(-1,1),rng.uniform(-1,1))).normalized() for i in range(48)]
bvh = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get())
for obj in [o, nail]:
    m = obj.data
    for p in m.polygons:
        p.use_smooth = True
    colors = m.color_attributes.new(name='Skin',type='BYTE_COLOR',domain='POINT')
    for v in m.vertices:
        p = v.co
        x,y,z = p
        if obj == nail:
            c = (.74,.433,.317) if y-x > -105 else (.58,.239,.173)
        else:
            d = abs(math.hypot(x,y)-180)
            contact = max(0,1-(math.hypot(d,z)-14)/16)
            # Occlusion in the webs and between the fingers survives low quality.
            rays_out = [r for r in rays if r.dot(v.normal) > .08]
            occlusion = sum(1-hit/35 for r in rays_out
                            if (hit:=bvh.ray_cast(p+v.normal*.45,r,35)[3]) is not None)/len(rays_out)
            mottling = noise.noise(p*.056) + noise.noise(p*.26)*.35
            shade = (1-.75*occlusion)*(1-.53*contact)*(1+.085*mottling)
            inside = max(0,min(1,(204-x)/27))
            c = [shade*k for k in (.39+inside*.1,.153+inside*.062,.077+inside*.045)]
        colors.data[v.index].color = (*c,1)
    m.transform(Matrix.Rotation(math.pi/2,4,'X') @ Matrix.Scale(.001,4))
bpy.ops.export_scene.gltf(filepath=os.path.abspath("public/models/taxi-grip.glb"),
                          export_format='GLB',export_animations=False,export_vertex_color='ACTIVE')
