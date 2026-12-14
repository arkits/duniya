"""Build the playable outfit on the resident skeleton, preserving finger and face weights."""
import bpy as b, os, math, random
from math import sin,cos,pi
from mathutils import Vector
b.ops.wm.read_factory_settings(use_empty=True)
b.ops.import_scene.gltf(filepath=os.path.abspath('scripts/source/resident.glb'))
rig=b.data.objects['Armature']
for name in ['Wolf3D_Outfit_Top','Wolf3D_Headwear']:
 b.data.objects.remove(b.data.objects[name],do_unlink=True)
random.seed(42)
def mat(name,color,tex=None,rough=.72):
 m=b.data.materials.new(name);m.use_nodes=True
 bs=m.node_tree.nodes.get('Principled BSDF')
 bs.inputs['Roughness'].default_value=rough
 bs.inputs['Base Color'].default_value=(*color,1)
 if tex:
  t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=b.data.images.load(os.path.abspath('scripts/source/'+tex+'.jpg'),check_existing=True)
  m.node_tree.links.new(t.outputs['Color'],bs.inputs['Base Color'])
 return m
denim=mat('Selvedge',(1,1,1),'jacket')
jeans=mat('Indigo',(1,1,1),'jeans')
hide=mat('Oiled leather',(1,1,1),'leather',.51)
black=mat('Binding',(.012,.009,.007))
brass=mat('Brushed brass',(.29,.166,.069),None,.31)
collar=mat('Collar',(.025,.037,.054))
hairs=[mat('Ebony'+str(i),(.012+i*.004,.008+i*.002,.006+i*.001),None,.51) for i in range(4)]
def skin(o,weights):
 o.parent=rig
 o.modifiers.new('Deform','ARMATURE').object=rig
 for i,w in enumerate(weights):
  for n,v in w.items():
   if v>0:(o.vertex_groups.get(n) or o.vertex_groups.new(name=n)).add([i],v,'REPLACE')
def blend(t,a,b):
 t=max(0,min(1,t));return {a:1-t,b:t}
def rings(name,rows,material,count=40):
 verts=[];faces=[];uv=[];weights=[]
 for j,(center,rx,ry,wt,v,wrinkle) in enumerate(rows):
  for i in range(count):
   a=2*pi*i/count
   f=1+wrinkle*(sin(6*a+j*.7)+.53*cos(13*a-j*.34))
   verts.append((center[0]+rx*cos(a)*f,center[1]+ry*sin(a)*f,center[2]+.003*sin(3*a+j*.2)))
   uv.append((.5+.498*cos(a),v)); weights.append(wt)
   if j:
    k=j*count+i;q=j*count+(i+1)%count
    faces.append((k-count,q-count,q,k))
 mesh=b.data.meshes.new(name);mesh.from_pydata(verts,[],faces)
 o=b.data.objects.new(name,mesh);b.context.collection.objects.link(o);mesh.materials.append(material)
 layer=mesh.uv_layers.new()
 for loop in mesh.loops:layer.data[loop.index].uv=uv[loop.vertex_index]
 for p in mesh.polygons:p.use_smooth=True
 skin(o,weights)
def torso(z):
 if z<1.15:return blend((z-1.01)/.14,'Hips','Spine')
 if z<1.32:return blend((z-1.15)/.17,'Spine','Spine1')
 return blend((z-1.32)/.1,'Spine1','Spine2')
rows=[]
for z,x,y in [(1.001,.17,.138),(1.008,.184,.153),(1.052,.186,.155),(1.06,.192,.158),(1.08,.183,.155),(1.1,.194,.15),(1.14,.177,.15),(1.19,.173,.146),(1.24,.185,.144),(1.31,.199,.147),(1.39,.213,.153),(1.432,.217,.15),(1.48,.211,.129),(1.517,.207,.106),(1.549,.143,.091),(1.555,.068,.057)]:
 rows.append(((0,.002+.012*(z-1),z),x,y,torso(z),(z-1)/.556,.005))
rings('Trucker',rows,denim,64)
rings('Band',[((0,.009,z),w,d,torso(z),0,0) for z,w,d in [(1.527,.123,.093),(1.553,.106,.084),(1.581,.103,.08),(1.586,.093,.074),(1.558,.064,.06)]],collar)
rings('Undershirt',[((0,-.009,z),.164,.144,torso(z),0,.009) for z in [.969,1.04]],black)
def bone(n):return rig.data.bones[n].head_local.copy()
for side in ['Left','Right']:
 arm,fore,hand=[side+n for n in ['Arm','ForeArm','Hand']]
 a,e,w=map(bone,[arm,fore,hand])
 rows=[]
 for t,r in [(0,.053),(.03,.058),(.17,.057),(.18,.064),(.23,.06),(.33,.068),(.46,.072),(.61,.078),(.7,.073),(.79,.076),(.86,.071),(.91,.081),(.97,.079),(1,.074),(1.06,.082),(1.14,.079),(1.27,.083),(1.41,.081),(1.64,.087),(1.86,.09),(1.97,.083),(2.08,.076),(2.16,.061),(2.21,.038),(2.25,.008)]:
  c=w.lerp(e,t) if t<1 else e.lerp(a,min(t-1,1));c.z+=max(t-2,0)*.29
  wt=blend((t-.75)/.45,fore,arm)
  if t>1.72:wt=blend((t-1.72)*1.11,arm,side+'Shoulder')
  rows.append((c,r*1.1,r,wt,.315+t*.16,.042))
 rings(side+'Sleeve',rows,denim,32)
 foot=side+'Foot';c=bone(foot)
 rings(side+'Boot', [((c.x,c.y-.008,z),r,r*1.15,{foot:1},z*3,.02) for z,r in [(.058,.068),(.106,.067),(.131,.068),(.145,.071),(.163,.064),(.182,.068),(.19,.059)]],hide)
pants=b.data.objects['Wolf3D_Outfit_Bottom']
pants.data.materials[0]=jeans
for v in pants.data.vertices:
 x,y,z=v.co; axis=.095+.063*(1-z);s=1 if x>0 else -1
 factor=1.12+.075*sin(z*79+4*s)*max(0,1-abs(z-.51)*8)+.076*cos(z*98)*max(0,1-abs(z-.22)*9)
 v.co.x=x+(x-axis*s)*(factor-1)*max(0,min(1,(.93-z)*6))
 v.co.y=y*factor
 if z<.2:v.co.z=.139+(z-.08)*.55
for loop in pants.data.loops:
 x,y,z=pants.data.vertices[loop.vertex_index].co
 u=.5+(abs(x)-.095-.063*(1-z))/.185
 v=(z-.13)/.915
 if y<0:v=.24+.42*v  # front: the faded thigh band, free of pocket and whisker creases
 pants.data.uv_layers.active.data[loop.index].uv=(max(.01,min(.99,u)),max(.01,min(.99,v)))
shoes=b.data.objects['Wolf3D_Outfit_Footwear']
shoes.data.materials[0]=hide
for v in shoes.data.vertices:
 v.co.x*=1.025
 v.co.z*=1.18
# Curved locks taper from the crown down the sides and nape.
rings('Hairline',[((0,.012,z),rx,ry,{'Head':1},0,.007) for z,rx,ry in [(1.74,.092,.082),(1.77,.102,.104),(1.81,.091,.089),(1.836,.067,.068),(1.854,.028,.025)]],hairs[0])
verts=[];faces=[];tones=[]
for k in range(480):
 a=random.uniform(0,2*pi);end=random.uniform(.55,1.84+.68*sin(a));tone=random.randrange(4)
 if k<210:end=1.84+.68*sin(a)+random.uniform(-.06,.06)
 start=len(verts)
 for j in range(10):
  t=j/9;theta=t*end;az=a+.41*(1-t)+.07*sin(t*pi)
  r=1+.103*sin(t*pi)
  center=Vector((.101*cos(az)*sin(theta)*r+.029*(1-t),.003+.113*sin(az)*sin(theta)*r,1.747+.118*cos(theta)+.012*sin(t*pi)))
  for i in range(5):
   phase=2*pi*i/5; width=.0105*(1-t**3)+.00035
   v=center+width*(Vector((-sin(az),cos(az),0))*cos(phase)+Vector((cos(az)*sin(theta),sin(az)*sin(theta),cos(theta)))*.47*sin(phase))
   verts.append(v)
   if j:
    u=start+j*5+i;w=start+j*5+(i+1)%5
    faces.append((u-5,w-5,w,u));tones.append(tone)
mesh=b.data.meshes.new('Locks');mesh.from_pydata(verts,[],faces)
o=b.data.objects.new('Swept',mesh);b.context.collection.objects.link(o)
for m in hairs:mesh.materials.append(m)
for p,t in zip(mesh.polygons,tones):p.material_index=t;p.use_smooth=True
skin(o,[{'Head':1}]*len(verts))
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


pieces=[]
welt=black
canvas=hide
leather=black
metal=brass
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
        y + .025,
        1.245 - x * math.sin(a) + z * math.cos(a),
        w,
        d,
        h,
        r,
        m,
    )
    o.rotation_euler.y = a


# Small crossbody pouch riding on the right hip, strap over the left shoulder.
def pouch(x, y, z, w, d, h, r, m):
    o = panel(-0.135 + x, 0.152 + y, 1.045 + z, w, d, h, r, m)
    o.rotation_euler.y = -0.3
    return o
pouch(0, 0, 0, 0.215, 0.082, 0.15, 0.034, canvas)
pouch(0, 0.022, 0.024, 0.205, 0.052, 0.098, 0.018, leather)
pouch(0, 0.047, 0.03, 0.17, 0.006, 0.005, 0.002, welt)
pouch(0.05, 0.049, -0.006, 0.008, 0.004, 0.024, 0.002, metal)
pouch(-0.104, -0.02, 0.07, 0.02, 0.03, 0.03, 0.006, metal)
combine("Pouch", "Hips")
for sy in (1,-1):
    panel(0.15, sy*0.036, 1.558, 0.046, 0.08, 0.009, 0.003, welt).rotation_euler.x = -sy*0.27
combine("StrapTop", "Spine2")
# Strap rings follow the jacket surface: horizontal slices of a 4.5 cm band.
def jacket_depth(z):
    pts=[(1.1,.15),(1.14,.15),(1.19,.146),(1.24,.144),(1.31,.147),(1.39,.153),(1.432,.15),(1.48,.129),(1.517,.106),(1.55,.09)]
    for (z0,a),(z1,c) in zip(pts,pts[1:]):
        if z<=z1:return a+(c-a)*(z-z0)/(z1-z0)
    return pts[-1][1]
def jacket_width(z):
    return .177 if z<1.2 else .185+.03*(z-1.24)/.2
for side,(x0,x1,z1) in [(1,(.15,-.1,1.1)),(-1,(.15,-.175,1.06))]:
    rows=[]
    for k in range(15):
        t=k/14;z=1.545+(z1-1.545)*t;x=x0+(x1-x0)*t
        q=min(.96,abs(x)/jacket_width(z))
        y=side*(jacket_depth(z)*(1-q*q)**.5+.011)
        rows.append(((x,y,z),.027,.0045,torso(z),t,0))
    rings('Strap'+('Back' if side>0 else 'Front'),rows,welt,12)

b.ops.export_scene.gltf(
    filepath=os.path.abspath("public/hero.glb"),
    export_format="GLB",
    export_animations=False,
    export_morph=False,
)
