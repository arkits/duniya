"""Mumbai light goods carrier, built in Blender in metres. Run blender -b -P scripts/tempo.py."""
import os, sys, random
from math import pi, sin, cos

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from models import b, box, rod, wheel, plate, text, mat, rubber, chrome, light, shell

b.ops.wm.read_factory_settings(use_empty=True)
cream, saffron, oxide = "ded6c0", "b55f27", "763519"
steel, glass, navy, gold = "4f4c48", "586366", "173941", "efad46"
rng = random.Random(36)

def lettering(s, label, x, y, z, height, ink):
    text(label, y, z, height, ink)
    ob = b.context.object
    ob.data.extrude = 0
    ob.data.resolution_u = 3
    ob.location.x = s*x
    ob.rotation_euler.z = s*pi/2

def side_panel(s, x, shape, color):
    # The door's quarterlight follows the windscreen rake. Chamfered corners
    # keep the raised rubber gasket visible along both sloping edges.
    mesh = b.data.meshes.new("door")
    points = [(s*x, y, z) for y,z in shape]
    face = list(range(len(points)))[::s]
    mesh.from_pydata(points, [], [face])
    mesh.materials.append(mat(color))
    ob = b.data.objects.new("door", mesh)
    b.context.collection.objects.link(ob)

# Rounded steel cab and moulded fairing, with a separate rain channel.
box(0,0,.47,1.49,4.19,.29,steel,.061)
shell([(.51,.81,.567,1.982,.118),(.64,.862,.566,2.054,.112),
       (.92,.888,.564,2.083,.114),(1.13,.892,.561,2.066,.113),
       (1.232,.891,.564,2.021,.113),(1.294,.88,.565,1.945,.115),
       (1.968,.849,.565,1.693,.123),(2.042,.842,.57,1.675,.125)],cream)
shell([(2.033,.867,.545,1.769,.134),(2.061,.87,.544,1.772,.135),
       (2.12,.837,.557,1.707,.153),(2.146,.752,.597,1.655,.182)],cream)
box(0,1.791,2.044,1.727,.205,.041,steel,.02).rotation_euler.x=.13
for y,d,w,c in [(1.826,.779,1.611,rubber),(1.842,.702,1.535,glass)]:
    box(0,y,1.655,w,.043,d,c,.021).rotation_euler.x=.356
box(0,2.04,.584,1.814,.18,.206,rubber,.062)
box(0,2.127,.531,1.52,.026,.029,steel,.01)
box(0,2.076,.971,.934,.071,.36,rubber,.03)
for j in range(6): box(0,2.119,.834+.051*j,.87,.026,.012,steel,0)
box(0,2.128,1.063,.838,.026,.021,chrome,.006)
box(0,2.067,1.181,1.61,.027,.034,saffron)
text("S A H Y A D R I",2.066,1.234,.073,steel,1)
plate(2.117,.608,1,"MH 03 V 5871")
# Corrugated cargo box, locking bars, door hinges and reflective bands.
box(0,-.795,1.658,1.84,2.641,1.995,oxide,.057)
box(0,-.795,2.64,1.899,2.703,.11,cream,.025)
box(0,-.795,.659,1.87,2.673,.104,saffron,.02)
box(0,-2.108,.387,1.865,.098,.102,steel,.017)
for s in (-1,1):
    for y in (-1.34,1.33):
        wheel(.768*s,y,s,.347)
        for i in range(12):
            a=i*pi/12
            def lip(t):
                return (.904*s,y+.393*cos(t),.348+.393*sin(t))
            rod(lip(a),lip(a+pi/12),.032,steel)
        box(.73*s,y-.425,.32,.336,.037,.37,rubber,.014)
    box(.642*s,2.064,.938,.348,.05,.287,chrome,.023)
    box(.642*s,2.101,.968,.302,.025,.19,light)
    box(.642*s,2.102,.833,.307,.025,.055,"e88716")
    for i in range(7):
        box((.529+i*.038)*s,2.117,.968,.005,.004,.16,cream,0)
    # Wing, mirror glass and support arms.
    rod((.85*s,1.741,1.86),(1.044*s,1.827,1.807),.014,steel)
    rod((.87*s,1.795,1.32),(1.044*s,1.827,1.529),.014,steel)
    box(1.044*s,1.825,1.67,.146,.081,.309,rubber,.04).rotation_euler.z=.27*s
    box(1.056*s,1.785,1.67,.118,.009,.259,chrome,.004).rotation_euler.z=.27*s
    side_panel(s,.884,[(.694,1.268),(1.806,1.268),(1.866,1.331),(1.675,1.955),
                       (1.595,1.996),(.721,1.996),(.666,1.942),(.666,1.314)],rubber)
    side_panel(s,.886,[(.751,1.313),(1.766,1.313),(1.819,1.359),(1.638,1.91),
                       (1.568,1.951),(.757,1.951),(.709,1.908),(.709,1.36)],glass)
    box(.89*s,1.487,1.632,.014,.037,.669,rubber,.005)
    box(.896*s,1.19,2.019,.044,1.121,.028,steel,.011)
    box(.896*s,1.197,1.268,.042,1.161,.026,steel,.009)
    box(.891*s,.69,.968,.018,.012,.616,steel,0)
    box(.899*s,.848,1.169,.035,.203,.057,rubber)
    box(.919*s,.848,1.181,.012,.158,.017,chrome,.005)
    for z,h,color in [(1.047,.062,saffron),(.995,.017,oxide),(.968,.018,gold)]:
        box(.892*s,1.267,z,.019,1.334,h,color,0)
    box(.881*s,.747,.573,.152,.421,.046,steel,.017)
    box(.909*s,1.799,.89,.038,.129,.06,"eb8422")
    rod((.517*s,2.009,1.31),(.517*s-.276,1.944,1.499),.013,rubber)
    rod((.517*s-.449,1.947,1.487),(.517*s-.065,1.931,1.525),.009,rubber)
    # Mottled upright ribs and hand-painted carrier board.
    for i in range(23):
        tone = rng.choice([saffron,"ae5727","b55b24","bb632e"])
        box(.923*s,-2.04+.113*i,1.677,.043,.082,1.877,tone,.012)
    for i in range(4):
        box(.953*s,-2.089+i*.862,1.673,.066,.06,1.91,oxide,.014)
    for h in [.87,2.432]:
        box(.964*s,-.79,h,.061,2.677,.105,saffron,.01)
        box(.998*s,-.79,h,.01,2.656,.023,gold,0)
        for i in range(8):
            box(1.004*s,-2.014+i*.348,h,.008,.023,.026,chrome,0)
    box(.979*s,-.792,1.783,.027,2.311,.656,navy,.013)
    box(.995*s,-.792,1.839,.009,2.262,.486,cream,0)
    for z in (2.036,1.635):
        box(1.001*s,-.792,z,.006,2.2,.015,oxide,0)
    lettering(s,"SAHYADRI ROADWAYS",1.006,-.792,1.841,.191,oxide)
    lettering(s,"M U M B A I    •    P U N E    •    N A S H I K",1.006,-.792,1.532,.078,cream)
    box(.456*s,-2.13,1.68,.887,.035,1.871,saffron,.017)
    for h in [.826,1.336,2.074,2.526]:
        box(.456*s,-2.158,h,.877,.031,.055,oxide)
        box(.812*s,-2.179,h,.208,.04,.049,steel)
    for h in (.913,2.463):
        box(.452*s,-2.155,h,.85,.014,.038,gold,0)
    rod((.253*s,-2.178,.814),(.253*s,-2.178,2.56),.019,chrome)
    rod((.253*s,-2.188,1.234),(.561*s,-2.188,1.178),.016,steel)
    box(.673*s,-2.136,.57,.38,.048,.116,"bf151a")
    box(.673*s,-2.132,.441,.393,.052,.095,rubber)
    box(.768*s,-2.164,.57,.13,.016,.092,"ec7626",.005)
text("HORN      OK", -2.179,1.844,.145,cream)
text("P L E A S E", -2.179,1.622,.103,cream)
text("KEEP   DISTANCE", -2.182,2.271,.107,cream)
plate(-2.17,.633,-1,"MH 03 V 5871")
# Merge all opaque surfaces, retain a separate reflective glass material.
for name,colors in [('Windows',[glass]),('Body',None)]:
    b.ops.object.select_all(action='DESELECT')
    for o in b.context.scene.objects:
        if not o.name.startswith(('Wheel','Windows')) and (not colors or o.data.materials[0].name in colors):o.select_set(True)
    b.context.view_layer.objects.active=next(o for o in b.context.selected_objects if o.type=='MESH')
    b.ops.object.convert(target='MESH');b.ops.object.join()
    o=b.context.object;o.name=name
    b.ops.object.transform_apply(location=True,rotation=True,scale=True)
    mesh=o.data
    colors=mesh.color_attributes.new(name='Col',type='BYTE_COLOR',domain='CORNER')
    # Dirt on lower panels and pooled grime on inward corrugations.
    shade=[]
    for v in mesh.vertices:
        x,y,z=v.co
        dirt=min(1,max(0,(1.32-z)*1.45))
        recess=.23 if abs(x)<.933 and y<.51 else 0
        shade.append(1-dirt*(.38+.22*rng.random())-recess if name=='Body' else 1)
    for p in mesh.polygons:
        tint=mesh.materials[p.material_index].diffuse_color
        for i in p.loop_indices:
            t=shade[mesh.loops[i].vertex_index]
            colors.data[i].color=(t*tint[0],t*tint[1],t*tint[2],1)
    mesh.materials.clear()
    mesh.materials.append(mat('ffffff' if name=='Body' else 'feffff'))
b.ops.export_scene.gltf(filepath=os.path.abspath('public/tempo.glb'),export_format='GLB',export_vertex_color='ACTIVE')
