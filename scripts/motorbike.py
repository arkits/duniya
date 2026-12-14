"""Build the 350cc gunmetal street bike (fat rear tyre, twin stacked silencers).
Blender -b -P scripts/motorbike.py"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from models import b, part, rod, box, chrome, rubber, light, mat, shell
from math import pi, sin, cos
b.ops.wm.read_factory_settings(use_empty=True)
red, black, alloy, saddle = "4c5157", "27272a", "838280", "1f1d1c"
matte = "151517"

def ring(p, r, tube, c, axis=1):
    b.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=tube, major_segments=48, minor_segments=10,
                                  location=p, rotation=(0,axis*pi/2,0))
    o=part(c,0)
    for f in o.data.polygons: f.use_smooth = True
    return o

def merge(name, objects, origin):
    b.ops.object.select_all(action='DESELECT')
    for ob in objects: ob.select_set(True)
    b.context.view_layer.objects.active=objects[0]
    b.ops.object.convert(target='MESH')
    b.ops.object.join()
    ob=b.context.object
    ob.name=name
    b.context.scene.cursor.location=origin
    b.ops.object.origin_set(type='ORIGIN_CURSOR')
    b.ops.object.transform_apply(location=False,rotation=True,scale=True)
    col=ob.data.color_attributes.new(name='Col',type='BYTE_COLOR',domain='CORNER')
    for face in ob.data.polygons:
        rgb=ob.data.materials[face.material_index].diffuse_color
        for i in face.loop_indices: col.data[i].color=rgb
    ob.data.materials.clear()
    ob.data.materials.append(mat("ffffff"))

for y in [-.67,.68]:
    before=set(b.context.scene.objects)
    t=.062 if y<0 else .052
    tyre=ring((0,y,.318),.318-t,t,rubber)
    if y<0: tyre.scale=(1,1,1.55)  # fat rear section (local z is the axle)
    ring((0,y,.318),.206,.014,chrome)
    for s in [-1,1]:
        ring((.032*s,y,.318),.211,.006,alloy)
        ring((.049*s,y,.318),.112,.013,chrome)
        for i in range(10):
            a=i*pi/5
            rod((.021*s,y,.318),(.023*s,y+.203*cos(a),.318+.203*sin(a)),.019,black,.008)
    rod((-.058,y,.318),(.058,y,.318),.089,alloy)
    merge('Wheel',list(set(b.context.scene.objects)-before),(0,y,.318))
# Steel double cradle, rubber footrests, side covers, swingarm and sprung fork.
for s in [-1,1]:
    x=.093*s
    rod((x,-.67,.318),(x,.07,.356),.027,black)
    rod((x,-.67,.318),(x,-.43,.716),.026,chrome)
    for i in range(11):
        u=i/14
        ring((x,-.67+.24*u,.318+.398*u),.034,.006,black,0).rotation_euler.x=-.54
    rod((x,.68,.318),(x,.45,.997),.017,chrome)
    rod((x,.68,.318),(x,.567,.665),.031,alloy)
    rod((x,.465,.91),(x,.21,.306),.024,black)
    rod((x,.21,.306),(x,-.39,.69),.026,black)
    rod((x,-.78,.728),(x,.456,.822),.026,black)
    rod((0,-.08,.317),(.244*s,-.08,.317),.023,rubber)
    box(x,-.227,.643,.1,.4,.18,black,.047).rotation_euler.x=.11
    rod((s*.159,0,.425),(s*.171,0,.425),.092,alloy)
    # Lever, grips, mirrors and indicators
    for y,h in [(.57,.81),(-.83,.742)]:
        rod((0,y,h),(s*.217,y,h),.011,black)
        box(.217*s,y,h,.07,.092,.049,"ed8823",.02)
    rod((x,.41,.977),(.27*s,.372,1.048),.015,chrome)
    rod((.22*s,.372,1.048),(.366*s,.35,1.048),.021,rubber)
    rod((.215*s,.39,1.051),(.315*s,.456,1.216),.008,black)
    box(s*.318,.455,1.22,.137,.054,.094,black,.026)
    box(s*.318,.426,1.22,.117,.005,.072,chrome,.004)
    for j in range(2):
        rod((s*.1,-.75+j*.05,.785),(s*.135,-.46,.738),.011,chrome)
# Engine fins and exhaust
box(0,.055,.421,.306,.397,.204,black,.071)
for i in range(9): box(0,.12+i*.009,.478+i*.02,.283,.172,.014,alloy,.006)
# Header into a collector, then two short stacked silencers with chrome tips.
rod((.146,.162,.38),(.2,-.25,.3),.026,chrome)
for dz,r in [(0,.044),(.105,.04)]:
    rod((.2,-.25,.3),(.215,-.36,.33+dz),.024,chrome)
    rod((.215,-.36,.33+dz),(.225,-.84,.40+dz),r,matte,r*1.12)
    rod((.225,-.84,.40+dz),(.226,-.875,.408+dz),r*1.12,chrome)
    rod((.226,-.874,.408+dz),(.226,-.877,.409+dz),r*.75,black)
box(0,-.414,.759,.339,.804,.115,saddle,.056).rotation_euler.x=-.091
box(0,-.74,.68,.293,.267,.112,red,.034)
box(0,-.85,.709,.226,.069,.084,"ec2521",.023)
box(0,-.868,.585,.25,.016,.114,"efead3",.006).rotation_euler.x=-.27
box(0,-.795,.482,.18,.034,.36,black).rotation_euler.x=-.51
shell([(.617,.119,.03,.361,.056),(.687,.168,-.064,.423,.088),(.796,.196,-.074,.437,.1),(.879,.177,.008,.412,.092),(.925,.104,.086,.349,.079),(.934,.072,.143,.3,.05)],red)
rod((0,.234,.93),(0,.234,.944),.052,chrome)
rod((0,.458,.9),(0,.65,.9),.132,black)
rod((0,.64,.9),(0,.67,.9),.128,chrome)
rod((0,.665,.9),(0,.679,.9),.109,light)
box(0,.671,.724,.301,.021,.064,"e7dfcc",.006)
# Pressed sheet front fender with a rolled lip over the fork.
vertices, faces=[],[]
for i in range(33):
    arc=.64+i*.065
    for j in range(13):
        t=(j-6)*.23
        rad=.335+.04*cos(t)
        vertices.append((.073*sin(t),.68+rad*cos(arc),.318+rad*sin(arc)))
        if i and j:
            v=len(vertices)-1
            faces.append((v-14,v-13,v,v-1))
mesh=b.data.meshes.new("Mudguard")
mesh.from_pydata(vertices,[],faces)
mesh.materials.append(mat(red))
for face in mesh.polygons: face.use_smooth=True
guard=b.data.objects.new("Mudguard",mesh)
b.context.collection.objects.link(guard)
guard.modifiers.new("Rolled edge","SOLIDIFY").thickness=.004
# Reflector lens flutes, front disc calliper, brake and clutch levers, pinstripes.
for i in range(-7,8):
    h=math.sqrt(.105**2-(i*.014)**2)
    rod((i*.014,.68,.9-h),(i*.014,.68,.9+h),.0018,chrome)
for s in [-1,1]:
    rod((.213*s,.39,1.05),(.358*s,.411,1.037),.006,chrome)
    rod((.213*s,.383,1.034),(.078*s,.478,.916),.006,black)
    rod((s*.071,.654,.34),(s*.071,.572,.437),.023,black)
    rod((s*.044,.26,.94),(s*.044,.42,.982),.043,black)
    rod((s*.082,.21,.636),(s*.082,.376,.277),.019,chrome)
    rod((s*.082,.376,.277),(s*.09,-.231,.241),.019,chrome)
    for offset in [0,.018]:
        rod((s*.194,.036,.783+offset),(s*.19,.31,.824+offset),.004,chrome)
    for k in range(6):
        rod((s*.095,-.585+.029*k,.564),(s*.095,-.55+.029*k,.563),.007,black)
    # Pillion grab bar and second footrest
    rod((s*.168,-.754,.812),(s*.168,-.532,.815),.012,chrome)
    rod((s*.168,-.754,.812),(s*.141,-.803,.721),.012,chrome)
    rod((s*.102,-.46,.61),(s*.165,-.469,.381),.011,chrome)
    rod((s*.14,-.469,.381),(s*.23,-.469,.381),.014,rubber)
rod((-.168,-.754,.812),(.168,-.754,.812),.012,chrome)
# Merge by finish so the entire bike draws in five calls.
for n,colors in [('Enamel',[red]),('Brightwork',[alloy,chrome]),('Chassis',None)]:
    obs=[o for o in b.context.scene.objects if not o.name.startswith(('Wheel','Enamel','Brightwork')) and
         (colors is None or o.data.materials[0].name in colors)]
    merge(n,obs,(0,0,0))
b.ops.export_scene.gltf(filepath=os.path.abspath("public/motorbike.glb"), export_format="GLB",export_vertex_color="ACTIVE")
