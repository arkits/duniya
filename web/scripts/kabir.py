"""Build public/kabir.glb (Kabir "Kaby" Sharma) from the CC-BY "Indian Man" by Nodeaxis Interactive.
Run: Blender -b -P scripts/kabir.py   (from the repo root). Reproducible: everything is derived from
scripts/source/characters/dl/aa1cb7.glb plus procedural textures baked here."""
import bpy, bmesh, os, re, math, sys, random
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
ROOT=os.path.abspath('.')
SRC=os.path.join(ROOT,'scripts/source/characters/dl/aa1cb7.glb')
TEX=os.path.join(ROOT,'scripts/source/characters/kabir')
OUT=os.path.join(ROOT,'public/kabir.glb')
STAGE=os.environ.get('KABIR_STAGE','all')
random.seed(7)
D=bpy.data; C=bpy.context
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)

# ---------- 1. normalise: one armature, meshes, rest pose, 1.78 m, Mixamo names ----------
rig=[o for o in D.objects if o.type=='ARMATURE'][0]
for o in list(D.objects):
    if o.type=='MESH' and o.parent is None: D.objects.remove(o)   # stray Icosphere
meshes=[o for o in D.objects if o.type=='MESH']
for o in [rig]+meshes:
    mw=o.matrix_world.copy(); o.parent=None; o.matrix_world=mw
for o in list(D.objects):
    if o.type=='EMPTY': D.objects.remove(o)
rig.animation_data_clear()
for a in list(D.actions): D.actions.remove(a)
for pb in rig.pose.bones: pb.matrix_basis=Matrix()
C.view_layer.update()
bpy.ops.object.select_all(action='DESELECT')
for o in [rig]+meshes: o.select_set(True)
C.view_layer.objects.active=rig
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
for o in meshes:
    o.parent=rig; o.matrix_parent_inverse=Matrix()
    for m in o.modifiers:
        if m.type=='ARMATURE': m.object=rig
C.view_layer.update()

def world_verts(o):
    dg=C.evaluated_depsgraph_get(); e=o.evaluated_get(dg); m=e.to_mesh()
    r=[o.matrix_world@v.co for v in m.vertices]; e.to_mesh_clear(); return r
def bounds(objs):
    vs=[v for o in objs for v in world_verts(o)]
    return Vector([min(v[i] for v in vs) for i in range(3)]),Vector([max(v[i] for v in vs) for i in range(3)])
mn,mx=bounds(meshes)
k=1.765/(mx.z-mn.z)          # skull top 1.765 m; hair volume brings Kabir to ~1.78 m
rig.scale=(k,k,k); rig.location=(0,0,-mn.z*k)
C.view_layer.update()
for o in meshes: o.matrix_world=o.matrix_world  # keep
bpy.ops.object.select_all(action='DESELECT')
for o in [rig]+meshes: o.select_set(True)
C.view_layer.objects.active=rig
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
C.view_layer.update()

# bone names: strip "_NN" suffix, drop helper bones, merge twist/neck weights
MERGE={'Neck1':'Neck','Neck2':'Head','LeftEye':'Head','RightEye':'Head','LeftForeArm1':'LeftForeArm','LeftForeArm2':'LeftForeArm',
       'RightForeArm1':'RightForeArm','RightForeArm2':'RightForeArm'}
for b in rig.data.bones: b.name=re.sub(r'_\d+$','',b.name)
for o in meshes:
    for vg in o.vertex_groups: vg.name=re.sub(r'_\d+$','',vg.name)
DROP=set(MERGE)|{b.name for b in rig.data.bones if b.name.endswith(('4','_End')) or b.name=='_rootJoint'}
def merge_groups(o,src,dst):
    s=o.vertex_groups.get(src)
    if not s: return
    d=o.vertex_groups.get(dst) or o.vertex_groups.new(name=dst)
    for v in o.data.vertices:
        for g in v.groups:
            if g.group==s.index and g.weight>0: d.add([v.index],g.weight,'ADD')
    o.vertex_groups.remove(s)
for o in meshes:
    for a,b in MERGE.items(): merge_groups(o,a,b)
    for n in DROP:
        g=o.vertex_groups.get(n)
        if g:
            used=any(gg.group==g.index and gg.weight>0 for v in o.data.vertices for gg in v.groups)
            if used: print('WARNING weighted helper',n,o.name)
            o.vertex_groups.remove(g)
bpy.ops.object.select_all(action='DESELECT'); rig.select_set(True); C.view_layer.objects.active=rig
bpy.ops.object.mode_set(mode='EDIT')
eb=rig.data.edit_bones
for n in ['Neck','LeftHandThumb3','LeftHandIndex3','LeftHandMiddle3','LeftHandRing3','LeftHandPinky3']:
    pass
for side in ['Left','Right']:
    for f in ['Thumb','Index','Middle','Ring','Pinky']:
        b3=eb[side+'Hand'+f+'3']; b2=eb[side+'Hand'+f+'2']
        b3.tail=b3.head+(b2.tail-b2.head)*0.8      # broken leaf tails from the FBX conversion
eb['Hips'].parent=None
eb['Head'].parent=eb['Neck']; eb['Neck'].tail=eb['Head'].head
eb['Head'].tail=eb['Head'].head+Vector((0,0,0.12))
for n in DROP:
    if n in eb: eb.remove(eb[n])
bpy.ops.object.mode_set(mode='OBJECT')
# Match limb rest directions to the Mixamo T-pose of public/Xbot.glb (the animation source), then apply
# that pose as the new rest/bind pose, so a plain world-space rest retarget needs no per-bone fixes.
before=set(D.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT,'public/Xbot.glb'))
xrig=[o for o in set(D.objects)-before if o.type=='ARMATURE'][0]
for pb in xrig.pose.bones: pb.matrix_basis=Matrix()
if xrig.animation_data: xrig.animation_data.action=None
C.view_layer.update()
def xhead(n): return xrig.matrix_world@xrig.data.bones['mixamorig:'+n].head_local
CHAIN=[]
for sd in ('Left','Right'):
    CHAIN+=[(sd+'UpLeg',sd+'Leg'),(sd+'Leg',sd+'Foot'),(sd+'Arm',sd+'ForeArm'),(sd+'ForeArm',sd+'Hand'),(sd+'Hand',sd+'HandMiddle1')]
target={a:(xhead(b)-xhead(a)).normalized() for a,b in CHAIN}
for o in set(D.objects)-before: D.objects.remove(o,do_unlink=True)
bpy.ops.object.select_all(action='DESELECT'); rig.select_set(True); C.view_layer.objects.active=rig
bpy.ops.object.mode_set(mode='POSE')
for a,b in CHAIN:
    C.view_layer.update()
    pa=rig.pose.bones[a]; pb_=rig.pose.bones[b]
    cur=(pb_.head-pa.head).normalized()
    q=cur.rotation_difference(target[a])
    h=pa.head.copy()
    pa.matrix=Matrix.Translation(h)@q.to_matrix().to_4x4()@Matrix.Translation(-h)@pa.matrix
    print('INFO aligned',a,round(math.degrees(q.angle),2))
bpy.ops.object.mode_set(mode='OBJECT')
C.view_layer.update()
for o in meshes:
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); C.view_layer.objects.active=o
    mod=[m for m in o.modifiers if m.type=='ARMATURE'][0]
    bpy.ops.object.modifier_apply(modifier=mod.name)
bpy.ops.object.select_all(action='DESELECT'); rig.select_set(True); C.view_layer.objects.active=rig
bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.armature_apply(selected=False); bpy.ops.object.mode_set(mode='OBJECT')
for o in meshes:
    m=o.modifiers.new('Armature','ARMATURE'); m.object=rig
print('BONES',[b.name for b in rig.data.bones])
if STAGE=='norm': raise SystemExit

# ---------- 2. helpers ----------
def by_mat(name): return [o for o in D.objects if o.type=='MESH' and o.data.materials and o.data.materials[0].name==name][0]
def activate(o):
    bpy.ops.object.mode_set(mode='OBJECT') if C.object and C.object.mode!='OBJECT' else None
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); C.view_layer.objects.active=o
def kill(o): D.objects.remove(o,do_unlink=True)
def new_obj(name,verts,faces,uvs=None,face_uvs=None):
    me=D.meshes.new(name); me.from_pydata(verts,[],faces); me.update()
    o=D.objects.new(name,me); C.collection.objects.link(o)
    uv=me.uv_layers.new(name='UVMap')
    if face_uvs:
        for p,fu in zip(me.polygons,face_uvs):
            for li,u in zip(p.loop_indices,fu): uv.data[li].uv=u
    elif uvs:
        for l in me.loops: uv.data[l.index].uv=uvs[l.vertex_index]
    for p in me.polygons: p.use_smooth=True
    o.parent=rig; arm=o.modifiers.new('Armature','ARMATURE'); arm.object=rig
    return o
def set_weights(o,weights):
    for i,w in enumerate(weights):
        for n,v in w.items():
            if v>1e-4: (o.vertex_groups.get(n) or o.vertex_groups.new(name=n)).add([i],v,'REPLACE')
def vweights(o,v):
    return {o.vertex_groups[g.group].name:g.weight for g in v.groups if g.weight>1e-4}
def lerpw(a,b,t):
    r={}
    for k,v in a.items(): r[k]=r.get(k,0)+v*(1-t)
    for k,v in b.items(): r[k]=r.get(k,0)+v*t
    s=sum(r.values()) or 1
    return {k:v/s for k,v in r.items()}
def transfer_weights(dst,src,mode='POLYINTERP_NEAREST'):
    for g in list(dst.vertex_groups): dst.vertex_groups.remove(g)
    for g in src.vertex_groups: dst.vertex_groups.new(name=g.name)
    m=dst.modifiers.new('wt','DATA_TRANSFER'); m.object=src; m.use_vert_data=True
    m.data_types_verts={'VGROUP_WEIGHTS'}; m.vert_mapping=mode
    m.layers_vgroup_select_src='ALL'; m.layers_vgroup_select_dst='NAME'
    activate(dst); bpy.ops.object.modifier_move_to_index(modifier='wt',index=0)
    bpy.ops.object.modifier_apply(modifier='wt')
def separate_loose(o):
    activate(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
    return [x for x in C.selected_objects]
def obbox(o):
    vs=[v.co for v in o.data.vertices]
    return Vector([min(v[i] for v in vs) for i in range(3)]),Vector([max(v[i] for v in vs) for i in range(3)])
def join(objs,name):
    activate(objs[0])
    for o in objs: o.select_set(True)
    bpy.ops.object.join(); o=C.view_layer.objects.active; o.name=name; o.data.name=name; return o
def bisect_keep(o,co,no,keep_positive=True):
    bm=bmesh.new(); bm.from_mesh(o.data)
    geom=bm.verts[:]+bm.edges[:]+bm.faces[:]
    bmesh.ops.bisect_plane(bm,geom=geom,plane_co=co,plane_no=no,clear_inner=keep_positive,clear_outer=not keep_positive)
    bm.to_mesh(o.data); bm.free(); o.data.update()
def smoothstep(a,b,x):
    t=max(0,min(1,(x-a)/(b-a))); return t*t*(3-2*t)

head=by_mat('AvatarHead'); body=by_mat('AvatarBody'); top=by_mat('outfit_top')
jeans=by_mat('outfit_bottom'); shoes=by_mat('outfit_shoes'); lashes=by_mat('AvatarEyelashes')
eyeL=by_mat('AvatarLeftEyeball'); eyeR=by_mat('AvatarRightEyeball')
for n in ['AvatarLeftCornea','AvatarRightCornea','AvatarTeethLower','AvatarTeethUpper']: kill(by_mat(n))
bone=lambda n: rig.data.bones[n].head_local.copy()

# ---------- 3. hands only (ankle stubs sit inside the boots) ----------
parts=separate_loose(body)
hands=[p for p in parts if obbox(p)[0].z>1.0]
for p in parts:
    if p not in hands: kill(p)
hands=join(hands,'Hands')

# ---------- 4. trucker jacket from the hoodie panels ----------
parts=separate_loose(top)
parts.sort(key=lambda p:-len(p.data.polygons))
keep=parts[:4]
for p in parts[4:]: kill(p)
front=[p for p in keep if abs(obbox(p)[0].x)<.3 and obbox(p)[0].y<-.1][0]
back=[p for p in keep if abs(obbox(p)[0].x)<.3 and p is not front][0]
sleeves=[p for p in keep if p not in (front,back)]
tee=front.copy(); tee.data=front.data.copy(); C.collection.objects.link(tee)
teeb=back.copy(); teeb.data=back.data.copy(); C.collection.objects.link(teeb)
tee=join([tee,teeb],'Tee')
HEM=0.972
for p in (front,back): bisect_keep(p,(0,0,HEM),(0,0,1))
CUT=0.548
for p in sleeves:
    s=1 if obbox(p)[1].x>0 else -1
    bisect_keep(p,(s*CUT,0,0),(-s,0,0))
# open front: V opening 5 cm half-width at hem to 7 cm at the neck
W0,W1,Z0,Z1=0.048,0.07,HEM,1.42
for s in (1,-1):
    n=Vector((s*1,0,-s*(W1-W0)/(Z1-Z0))).normalized()
    bm=bmesh.new(); bm.from_mesh(front.data)
    bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(s*W0,0,Z0),plane_no=n)
    bm.to_mesh(front.data); bm.free()
bm=bmesh.new(); bm.from_mesh(front.data)
def wopen(z): return W0+(W1-W0)*(z-Z0)/(Z1-Z0)
dead=[f for f in bm.faces if abs(f.calc_center_median().x)<wopen(f.calc_center_median().z) and f.calc_center_median().y<0.0]
bmesh.ops.delete(bm,geom=dead,context='FACES')
# straighten the opening: whole faces were removed, so pull the ragged boundary onto the cut line
for v in bm.verts:
    if v.is_boundary and v.co.y<0 and HEM+0.004<v.co.z<1.415 and abs(v.co.x)<wopen(v.co.z)+0.03:
        v.co.x=math.copysign(wopen(v.co.z),v.co.x)
bm.to_mesh(front.data); bm.free()
bm=bmesh.new(); bm.from_mesh(front.data)
bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.calc_center_median().z>1.425 and abs(f.calc_center_median().x)<0.125],context='FACES')
bm.to_mesh(front.data); bm.free()
jacket=join([front,back]+sleeves,'Jacket')
# fold-back facing along the opening and hem: extrude boundary 9 mm towards the body
bm=bmesh.new(); bm.from_mesh(jacket.data); bm.verts.ensure_lookup_table()
edges=[e for e in bm.edges if e.is_boundary and (
    (abs(e.verts[0].co.z-HEM)<.004 and abs(e.verts[1].co.z-HEM)<.004) or
    all(abs(abs(v.co.x)-wopen(v.co.z))<.004 and v.co.y<0 for v in e.verts) or
    all(abs(abs(v.co.x)-CUT)<.003 for v in e.verts))]
dw=bm.verts.layers.deform.verify()
ret=bmesh.ops.extrude_edge_only(bm,edges=edges)
newv=[g for g in ret['geom'] if isinstance(g,bmesh.types.BMVert)]
bm.normal_update()
for v in newv:
    src=[e.other_vert(v) for e in v.link_edges if not e.other_vert(v) in newv]
    nrm=src[0].normal if src else Vector((0,0,0))
    v.co-=nrm*0.004
bm.to_mesh(jacket.data); bm.free()
# tee sits 7 mm inside the jacket shell; crop to a tucked hem
bm=bmesh.new(); bm.from_mesh(tee.data); bm.normal_update()
for v in bm.verts: v.co-=v.normal*0.0095
bm.to_mesh(tee.data); bm.free()
bisect_keep(tee,(0,0,0.95),(0,0,1))
bm=bmesh.new(); bm.from_mesh(tee.data)   # back/shoulder top of the tee hides under the collar; drop it
bmesh.ops.delete(bm,geom=[f for f in bm.faces if (f.calc_center_median().z>1.445 and f.calc_center_median().y>-0.02) or (f.calc_center_median().z>1.39 and abs(f.calc_center_median().x)>0.075)],context='FACES')
bm.to_mesh(tee.data); bm.free()
for o in (jacket,tee):
    for m in o.modifiers:
        if m.type=='ARMATURE': m.object=rig
if STAGE=='jacket': raise SystemExit

# ---------- 5. collar, rolled cuffs, forearms ----------
def ring_grid(name,rings,closed=True,uv_u=None):
    """rings: list of rows, each a list of Vector (same length). returns object with quads between rows."""
    n=len(rings[0]); verts=[p for r in rings for p in r]; faces=[]; fuv=[]
    m=len(rings)-1; den=n if closed else n-1
    for j in range(m):
        for i in range(n if closed else n-1):
            a=j*n+i; b=j*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
            fuv.append([(i/den,j/m),((i+1)/den,j/m),((i+1)/den,(j+1)/m),(i/den,(j+1)/m)])
    return new_obj(name,verts,faces,face_uvs=fuv)

# collar: ellipse around the neck base, stand + fall profile, open at the front
CY,AX,AY=0.012,0.106,0.071
TH=2.42
def collar_frame(t):
    x=AX*math.sin(t); y=CY+AY*math.cos(t)
    r=Vector((math.sin(t)/AX, math.cos(t)/AY,0)).normalized()
    zb=1.474-0.05*smoothstep(1.25,TH,abs(t))
    return Vector((x,y,zb)),r
prof=[(-0.008,-0.04),(-0.006,-0.02),(-0.004,-0.006),(0.0,0.012),(0.002,0.028),(0.008,0.036),(0.018,0.034),(0.034,0.022),(0.05,0.004),(0.062,-0.014)]
rows=[]
NT=44
for k in range(NT+1):
    t=-TH+2*TH*k/NT; base,r=collar_frame(t)
    f=0.55+0.45*smoothstep(1.4,TH,abs(t))   # the fall drapes over the back neckline too
    row=[]
    for (dr,dz) in prof:
        fall=max(0,dr-0.008)
        row.append(base+r*(dr*0.85+fall*0.25*f)+Vector((0,0,dz-0.8*fall*f)))
    rows.append(row)
cols=[[rows[k][j] for k in range(NT+1)] for j in range(len(prof))]
collar=ring_grid('Collar',cols,closed=False)
transfer_weights(collar,jacket)

# rolled cuffs at the cut sleeve ends
def boundary_ring(o,pred):
    bm=bmesh.new(); bm.from_mesh(o.data)
    pts=[(v.co.copy(),v.index) for v in bm.verts if v.is_boundary and pred(v.co)]
    bm.free(); return pts
def angular_profile(pts,center,axis,N):
    """radius of the point cloud around center as a function of angle about axis"""
    u=axis.orthogonal().normalized(); w=axis.cross(u).normalized()
    out=[]
    for i in range(N):
        a=2*math.pi*i/N; d=u*math.cos(a)+w*math.sin(a)
        best=max(pts,key=lambda p:((p[0]-center).normalized()).dot(d))
        rr=sorted(pts,key=lambda p:-((p[0]-center).normalized()).dot(d))[:3]
        out.append((d,sum(((p[0]-center)-axis*((p[0]-center).dot(axis))).length for p in rr)/3,best[1]))
    return out
cuffs=[];forearms=[]
for s,side in ((1,'Left'),(-1,'Right')):
    pts=boundary_ring(jacket,lambda c:abs(s*c.x-CUT)<.003)
    ctr=sum((p[0] for p in pts),Vector())/len(pts)
    axis=Vector((s,0,0))
    prof_c=angular_profile(pts,ctr,axis,32)
    cp=[(-0.050,-0.004),(-0.046,0.006),(-0.036,0.011),(-0.02,0.013),(-0.004,0.012),(0.006,0.008),(0.010,0.0),(0.008,-0.008),(0.0,-0.012)]
    rings=[[ctr+axis*dx+d*(r+dr) for (d,r,_) in prof_c] for dx,dr in cp]
    c=ring_grid(side+'Cuff',rings); transfer_weights(c,jacket); cuffs.append(c)
    # forearm skin lofted from the wrist opening of the hand mesh up into the cuff
    fa=bone(side+'ForeArm'); hd=bone(side+'Hand')
    ax=(fa-hd).normalized()           # from wrist towards elbow
    hp=boundary_ring(hands,lambda c:s*c.x>0.4)
    tmax=max((p[0]-hd).dot(ax) for p in hp)
    hp=[p for p in hp if (p[0]-hd).dot(ax)>tmax-0.012]   # the wrist opening of the hand mesh
    c0=sum((p[0] for p in hp),Vector())/len(hp)
    print('INFO wrist ring',side,len(hp),round(tmax,3))
    pr=angular_profile(hp,c0,ax,28)
    elbow_end=abs(c0.x-s*0.50)
    rows=[];wts=[]
    hw={}
    for (d,r,vi) in pr: hw[vi]=vweights(hands,hands.data.vertices[vi])
    steps=[-0.004,0.0,0.012,0.03,0.05,0.07,0.09,0.11,0.13,elbow_end/abs(ax.x)]
    for t in steps:
        k=max(0,t)/0.16
        sc=(0.965 if t<0 else 1.0)*(1+0.30*smoothstep(0,1,k)**0.9)
        row=[];
        for (d,r,vi) in pr:
            # rounder towards the elbow, extra flexor bulge underneath
            bulge=0.006*math.sin(math.pi*min(1,k*1.3))*max(0,-d.z)
            row.append(c0+ax*t+d*(r*sc+bulge))
            wts.append(lerpw(hw[vi],{side+'ForeArm':1.0},smoothstep(0.0,0.035,t)))
        rows.append(row)
    f=ring_grid(side+'Forearm',rows); set_weights(f,wts); forearms.append(f)
if STAGE=='trim': raise SystemExit

# ---------- 6. boots: shoe shell + leather shaft up under the jeans ----------
for v in shoes.data.vertices:      # chunkier, taller boot upper (ankle height under the jeans); thicker lug sole
    c=v.co; s_=1 if c.x>0 else -1
    cx=s_*0.155
    k=1.09
    c.x=cx+(c.x-cx)*k; c.y=-0.03+(c.y+0.03)*1.03
    if c.z>0.055: c.z+= (c.z-0.055)*1.1
    c.z*=1.1
shafts=[]
for s,side in ((1,'Left'),(-1,'Right')):
    knee=bone(side+'Leg'); ank=bone(side+'Foot')
    rows=[];wts=[]
    for z,rx,ry in [(0.065,0.050,0.066),(0.09,0.049,0.062),(0.13,0.047,0.055),(0.17,0.046,0.052),(0.205,0.047,0.052)]:
        t=(z-ank.z)/(knee.z-ank.z); c=ank.lerp(knee,t); c.y+=0.004
        row=[]
        for i in range(24):
            a=2*math.pi*i/24; row.append(Vector((c.x+rx*math.cos(a),c.y+ry*math.sin(a),z)))
            wts.append(lerpw({side+'Foot':1},{side+'Leg':1},smoothstep(0.09,0.17,z)))
        rows.append(row)
    o=ring_grid(side+'Shaft',rows); set_weights(o,wts); shafts.append(o)


# ---------- 7. accessories: sling bag, strap, watch, bracelet ----------
def bvh_of(objs):
    bm=bmesh.new()
    for o in objs:
        t=bmesh.new(); t.from_mesh(o.data); t.transform(o.matrix_world)
        me=D.meshes.new('tmp'); t.to_mesh(me); t.free(); bm.from_mesh(me); D.meshes.remove(me)
    bm.normal_update()
    return BVHTree.FromBMesh(bm),bm
shell,shell_bm=bvh_of([jacket,tee,collar])
jeans_bvh,_=bvh_of([jeans])
for o in shafts:   # keep the boot shaft at least 6 mm inside the slim jeans hem
    rows_n=len(o.data.vertices)//24
    for j in range(rows_n):
        vs=o.data.vertices[j*24:(j+1)*24]
        c=sum((v.co for v in vs),Vector())/24
        for v in vs:
            d=(v.co-c); d.z=0; r=d.length; d.normalize()
            h=jeans_bvh.ray_cast(c,d,0.2)
            if h[0] is not None and (h[0]-c).length-0.006<r: v.co=c+d*((h[0]-c).length-0.006)
def project_out(p,lift=0.0045):
    a=Vector((0,0.01,min(p.z,1.30)))
    d=(p-a); d.normalize()
    hit=shell.ray_cast(a+d*0.6,-d,0.7)
    if hit[0] is None: return p,d
    return hit[0]+hit[1]*lift,hit[1]
def catmull(pts,n):
    out=[]
    for i in range(len(pts)-1):
        p0=pts[max(i-1,0)];p1=pts[i];p2=pts[i+1];p3=pts[min(i+2,len(pts)-1)]
        for k in range(n):
            t=k/n
            out.append(0.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t*t+(-p0+3*p1-3*p2+p3)*t**3))
    out.append(pts[-1]); return out
# Sling bag worn on the back: a banana-shaped leather pouch lies diagonally across the lower back, from
# the spine down to the right flank. Its strap leaves the upper end, rises over the left shoulder,
# crosses the chest and wraps round the right flank into the lower end (character sheet back + front).
def back_hit(x,z):
    h=shell.ray_cast(Vector((x,0.6,z)),Vector((0,-1,0)),1.0)
    return h[0] if h[0] is not None else None
# The jacket's back is folded and stops at the hem, so ray-cast drapes crumple. Instead the bag rests on
# a smooth elliptic cylinder fitted to the jacket's back between the shoulder blades and the hem.
_tv=[v.co for v in jacket.data.vertices if 1.04<v.co.z<1.2 and abs(v.co.x)<0.3]
ELL_A=max(abs(v.x) for v in _tv)+0.004
ELL_Y0=sum(v.y for v in _tv if abs(v.x)>ELL_A-0.02)/max(1,len([v for v in _tv if abs(v.x)>ELL_A-0.02]))
ELL_B=max(back_hit(0,zz).y for zz in (1.05,1.1,1.15,1.2) if back_hit(0,zz) is not None)-ELL_Y0+0.004
print('INFO bag ellipse',round(ELL_A,3),round(ELL_Y0,3),round(ELL_B,3))
_arc=[(0.0,0.0)]
for k in range(1,400):
    f0=(k-1)/399*1.45; f1=k/399*1.45
    d=math.hypot(ELL_A*(math.sin(f1)-math.sin(f0)),ELL_B*(math.cos(f1)-math.cos(f0)))
    _arc.append((f1,_arc[-1][1]+d))
def back_frame(x,z):
    """x is read as arc length across the back from the spine; returns the point and outward normal."""
    sx=1 if x>=0 else -1; L=abs(x)
    f=next((fa for fa,la in _arc if la>=L),_arc[-1][0])
    p=Vector((sx*ELL_A*math.sin(f),ELL_Y0+ELL_B*math.cos(f),z))
    n=Vector((sx*math.sin(f)/ELL_A,math.cos(f)/ELL_B,0)).normalized()
    return p,n
BAG_A=Vector((0.05,1.195)); BAG_B=Vector((-0.175,1.0))     # (x,z) of the upper / lower bag ends
BL=(BAG_B-BAG_A).length+0.03; BH,BD,GAP=0.14,0.07,0.006
axis2=(BAG_B-BAG_A).normalized(); up2=Vector((-axis2.y,axis2.x))
if up2.y<0: up2=-up2
NU,NV=32,26
verts=[];fuv=[];faces=[]
def bag_point(t,th):
    r_=max(0.0,(abs(2*t-1)-0.6)/0.4); e=max(0.03,1-r_*r_)**0.5   # capsule: hemispherical end caps             # rounded ends
    hh=BH*(0.72+0.28*(1-(2*t-1)**2))*e/2
    zc=0.018*(2*t-1)**2                               # ends ride up: a slight smile
    c,sn=math.cos(th),math.sin(th)
    h=hh*c+zc
    d=BD*e*abs(sn)**0.75*(1-0.18*max(0,-c)) if sn>=0 else -0.004*e*abs(sn)   # bulging front, flat back
    s=(t-0.5)*BL
    q=BAG_A+axis2*((BAG_B-BAG_A).length/2+s)+up2*h
    x,z=q.x,q.y
    # wrap: the bag follows the back and the flank
    pr,nr=back_frame(x,z)
    return pr+nr*(GAP+0.004*e+d)
for j in range(NV+1):
    for i in range(NU):
        verts.append(bag_point(j/NV,2*math.pi*i/NU))
for j in range(NV):
    for i in range(NU):
        a_=j*NU+i;b_=j*NU+(i+1)%NU; faces.append((a_,b_,b_+NU,a_+NU))
        fuv.append([(i/NU,j/NV),((i+1)/NU,j/NV),((i+1)/NU,(j+1)/NV),(i/NU,(j+1)/NV)])
pouch=new_obj('Pouch',verts,faces,face_uvs=fuv)
for p_ in pouch.data.polygons: p_.use_smooth=True
pouch.data.polygons.foreach_set('use_smooth',[True]*len(pouch.data.polygons))
# end tabs where the strap enters the bag
endA=bag_point(0.03,0.0); endB=bag_point(0.97,0.0)
SP=[endB+Vector((0,-0.01,0.0)),(-0.212,0.07,1.0),(-0.205,-0.015,0.99),(-0.17,-0.07,1.0),(-0.125,-0.11,1.05),(-0.05,-0.13,1.16),(0.03,-0.13,1.27),(0.092,-0.11,1.36),(0.128,-0.06,1.43),
    (0.13,0.0,1.465),(0.125,0.07,1.43),(0.10,0.115,1.36),(0.07,0.135,1.29),(0.045,0.14,1.235),endA]
path=catmull([Vector(p) for p in SP],7)
proj=[project_out(p) for p in path]
for _ in range(3):   # relax along the surface so the band doesn't kink over folds
    pts=[q[0] for q in proj]
    pts=[pts[0]]+[(pts[i-1]+pts[i]*2+pts[i+1])/4 for i in range(1,len(pts)-1)]+[pts[-1]]
    proj=[project_out(p) for p in pts]
rows=[]
for i,(p,n) in enumerate(proj):
    t=(proj[min(i+1,len(proj)-1)][0]-proj[max(i-1,0)][0]).normalized()
    b=t.cross(n).normalized(); n=b.cross(t).normalized()
    W,T=0.018,0.0024
    rows.append([p+b*W-n*T,p+b*W+n*T,p-b*W+n*T,p-b*W-n*T])
strap=ring_grid('Strap',[[r[j] for r in rows] for j in range(4)]+[[rows[i][0] for i in range(len(rows))]],closed=False)
transfer_weights(strap,jacket)
transfer_weights(pouch,jacket,'NEAREST')
# the bag rides on the spine and hips only: drop any arm influence picked up at the flank
for v in pouch.data.vertices:
    for g in v.groups:
        if 'Arm' in pouch.vertex_groups[g.group].name or 'Shoulder' in pouch.vertex_groups[g.group].name: g.weight=0
# watch (left wrist) and leather bracelet (right wrist) wrap the forearm lofts
def wrist_band(f,t_row,width,lift,name,segments=28):
    rows_=[]
    vs=f.data.vertices; n=28
    r0=[vs[t_row*n+i].co.copy() for i in range(n)]; r1=[vs[(t_row+1)*n+i].co.copy() for i in range(n)]
    c=sum(r0,Vector())/n; c1=sum(r1,Vector())/n; ax=(c1-c).normalized()
    ring=[c+ (p-c)*1.0 for p in r0]
    def at(off,l): return [c+ax*off+(p-c).normalized()*((p-c).length+l) for p in ring]
    rows_=[at(-width/2,-0.001),at(-width/2,lift),at(width/2,lift),at(width/2,-0.001)]
    return ring_grid(name,rows_),c,ax
watch,wc,wax=wrist_band(forearms[0],1,0.019,0.0035,'WatchStrap')
up=Vector((0,0,1)); up=(up-wax*up.dot(wax)).normalized()
rad=max((v.co-wc).dot(up) for v in watch.data.vertices)
verts=[];faces=[];uvs=[]
side_=wax.cross(up).normalized()
for j,(h,r) in enumerate([(0,0.0185),(0.006,0.0195),(0.010,0.018),(0.011,0.0155),(0.0115,0.0)]):
    for i in range(24):
        a=2*math.pi*i/24
        verts.append(wc+up*(rad-0.002+h)+wax*r*math.cos(a)+side_*r*math.sin(a)); uvs.append((0.5+0.5*math.cos(a)*r/0.0195,0.5+0.5*math.sin(a)*r/0.0195))
for j in range(4):
    for i in range(24):
        a=j*24+i;b=j*24+(i+1)%24; faces.append((a,b,b+24,a+24))
case=new_obj('WatchCase',verts,faces,uvs)
bracelet,_,_=wrist_band(forearms[1],1,0.006,0.003,'Bracelet')
for o in (watch,case): transfer_weights(o,forearms[0],'NEAREST')
transfer_weights(bracelet,forearms[1],'NEAREST')
if STAGE=='acc': raise SystemExit

# ---------- 8. hair: strand texture + layered alpha cards grown over the painted scalp ----------
import numpy as np
def make_hair_texture(path,size=1024):
    rng=np.random.default_rng(11)
    W=H=size
    col=np.zeros((H,W,3),np.float32); a=np.zeros((H,W),np.float32)
    ys=np.arange(H)[:,None]/H          # v along strand (0 root .. 1 tip), image row 0 = top = v 1
    v=1-ys
    xs=np.arange(W)[None,:]
    a[H-int(0.06*H):,:]=1.0; col[H-int(0.06*H):,:]=0.018        # opaque strip (lashes / brows)
    for k in range(1500):
        x0=rng.uniform(0,W); width=rng.uniform(1.2,3.2)*size/1024
        amp=rng.uniform(1,7)*size/1024; fr=rng.uniform(1,3.5); ph=rng.uniform(0,6.3)
        tip=rng.uniform(0.62,1.0); root=rng.uniform(0.07,0.2)
        cx=x0+amp*np.sin(fr*v*6.28+ph)+rng.uniform(-6,6)*v*v*size/1024
        d=np.abs(xs-cx)
        taper=np.clip((tip-v)/0.25,0,1)*np.clip((v-root+0.05)/0.05,0,1)
        s=np.clip(1-d/(width*np.maximum(taper,0.25)),0,1)*taper
        s=s*(v>=0.07)
        a=np.maximum(a,s*rng.uniform(0.75,1.0))
        shade=rng.uniform(0.035,0.10)
        hi=shade*(1+0.7*np.clip(np.sin(v*9+ph),0,1))
        col=np.where((s>0.05)[...,None],np.maximum(col,np.stack([hi*1.45,hi*1.05,hi*0.75],-1)*np.ones_like(col)),col)
    a[:int(0.0),:]=0
    img=D.images.new('kabir_hair',W,H,alpha=True)
    px=np.concatenate([col,a[...,None]],-1)[::-1].astype(np.float32)   # blender rows start at bottom
    img.pixels.foreach_set(px.ravel()); img.filepath_raw=path; img.file_format='PNG'; img.save()
    return img
hair_png=os.path.join(TEX,'hair_strands.png')
hair_img=make_hair_texture(hair_png)

himg=[n.image for n in head.data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE' and any(l.to_socket.name=='Base Color' for l in n.outputs[0].links)][0]
HW,HH=himg.size; hpx=np.array(himg.pixels[:],np.float32).reshape(HH,HW,4)
def tex_lum(uv):
    x=int(uv[0]%1*HW); y=int(uv[1]%1*HH)
    p=hpx[min(y,HH-1),min(x,HW-1)]; return 0.3*p[0]+0.59*p[1]+0.11*p[2]
bm=bmesh.new(); bm.from_mesh(head.data); bm.faces.ensure_lookup_table(); bm.normal_update()
uvl=bm.loops.layers.uv.active
scalp_faces=[]
for f in bm.faces:
    c=f.calc_center_median(); uv=sum((l[uvl].uv for l in f.loops),Vector((0,0)))/len(f.loops)
    if tex_lum(uv)>0.13: continue
    if c.z>1.675 or (c.y>0.005 and c.z>1.575) or (abs(c.x)>0.072 and c.z>1.635 and c.y>-0.06):
        scalp_faces.append(f)
scalp_me=D.meshes.new('scalp'); sb=bmesh.new()
vmap={}
for f in scalp_faces:
    vs=[]
    for v in f.verts:
        if v.index not in vmap: vmap[v.index]=sb.verts.new(v.co)
        vs.append(vmap[v.index])
    try: sb.faces.new(vs)
    except ValueError: pass
sb.normal_update(); scalp=BVHTree.FromBMesh(sb)
headbvh=BVHTree.FromBMesh(bm)
areas=[f.calc_area() for f in scalp_faces]; tot=sum(areas)
print('INFO scalp faces',len(scalp_faces),'area',round(tot,4))
rnd=random.Random(5)
def sample_scalp():
    r=rnd.uniform(0,tot); acc=0
    for f,a in zip(scalp_faces,areas):
        acc+=a
        if acc>=r:
            vs=[v.co for v in f.verts]; w=[rnd.random() for _ in vs]; sw=sum(w)
            return sum((p*(x/sw) for p,x in zip(vs,w)),Vector()),f.normal.copy()
def flow(p,n):
    top=smoothstep(1.64,1.73,p.z)*smoothstep(0.06,-0.04,p.y)
    d_top=Vector((0.25*p.x/0.09+0.35,0.9,0.45))      # swept back, up, slightly to his left
    d_side=Vector((0.15*math.copysign(1,p.x),0.75,-0.65))
    d_back=Vector((0.0,0.25,-1.0))
    back=smoothstep(0.02,0.08,p.y)*smoothstep(1.72,1.64,p.z)
    d=d_side.lerp(d_top,top).lerp(d_back,back)
    d=d+Vector((rnd.gauss(0,.14),rnd.gauss(0,.14),rnd.gauss(0,.14)))
    if p.y<-0.03 and d.y<0.7: d.y=0.7            # nothing combs forward over the forehead
    d=d-n*d.dot(n); return d.normalized()
verts=[];faces=[];uvs=[]
def card(p0,n0,length,width,lift,u0,seg=5,fall=0.6):
    p=p0.copy(); n=n0; d=flow(p0,n0); pts=[]
    for k in range(seg+1):
        t=k/seg
        h=0.002+lift*math.sin(math.pi*min(1,t*0.9))*(1-0.25*t)+lift*0.5*t*0
        if k:
            p=p+d*(length/seg)
            loc,nn,_,_=headbvh.find_nearest(p)
            n=nn; p=loc+nn*h
            d=(d*(1-0.15*fall)+Vector((0,0.1,-1))*0.15*fall); d=(d-n*d.dot(n)).normalized()
        else:
            p=p0+n0*h
        pts.append((p.copy(),n.copy(),d.copy()))
    base=len(verts)
    for k,(p,n,d) in enumerate(pts):
        t=k/seg; w=width*(1-0.55*t)/2
        b=n.cross(d).normalized()
        b=(b+n*rnd.uniform(-.07,.07)).normalized()   # a slight tilt breaks the helmet look without edge-on fans
        verts.extend([p-b*w,p+b*w]); vv=0.08+0.9*t
        uvs.extend([(u0,vv),(u0+0.22,vv)])
        if k: faces.append((base+2*k-2,base+2*k-1,base+2*k+1,base+2*k))
NC=1300
for i in range(NC):
    p,n=sample_scalp()
    frontal=p.y<-0.03
    top=smoothstep(1.66,1.74,p.z)*smoothstep(0.07,-0.03,p.y)
    front=smoothstep(-0.02,-0.08,p.y)*smoothstep(1.68,1.73,p.z)
    nape=smoothstep(1.66,1.58,p.z)
    length=(rnd.uniform(0.025,0.042)+0.07*top+0.025*front)*(1-0.5*nape)
    lift=[0.002,0.005,0.009][i%3]*(0.55+2.6*top+0.8*front)*(1-0.7*nape)
    card(p,n,length,rnd.uniform(0.008,0.013)*(1+0.3*top),lift,rnd.choice([0,0.25,0.5,0.75]),fall=0.0 if frontal else 0.6)
hair=new_obj('Hair',verts,faces,uvs)
set_weights(hair,[{'Head':1.0}]*len(verts))
sb.free(); bm.free()
print('INFO hair tris',len(faces)*2)
if STAGE=='hair': raise SystemExit

# ---------- 9. beard -> stubble: pull the sculpted beard volume back to the jaw ----------
bm=bmesh.new(); bm.from_mesh(head.data); bm.normal_update(); uvl=bm.loops.layers.uv.active
mask={}
for v in bm.verts:
    if not v.link_loops: continue
    uv=v.link_loops[0][uvl].uv; lum=tex_lum(uv); c=v.co
    reg=smoothstep(1.618,1.598,c.z)*smoothstep(0.03,-0.01,c.y)*smoothstep(1.44,1.47,c.z)
    mask[v.index]=reg*smoothstep(0.17,0.09,lum)
for _ in range(3):
    mask={i:(m+sum(mask.get(e.other_vert(bm.verts[i]).index,0) for e in bm.verts[i].link_edges))/(1+len(bm.verts[i].link_edges)) for i,m in mask.items()} if False else mask
bm.verts.ensure_lookup_table()
for _ in range(7):
    new={}
    for v in bm.verts:
        nb=[mask.get(e.other_vert(v).index,0) for e in v.link_edges]
        new[v.index]=(mask.get(v.index,0)+sum(nb))/(1+len(nb))
    mask=new
for v in bm.verts: v.co-=v.normal*0.0035*mask.get(v.index,0)
# leaner adult face: draw the lower cheeks in under the cheekbones (the source face is round and soft)
for v in bm.verts:
    c=v.co
    w=smoothstep(1.515,1.555,c.z)*smoothstep(1.61,1.575,c.z)*smoothstep(0.025,0.06,abs(c.x))*smoothstep(0.03,-0.02,c.y)
    c.x*=1-0.075*w
bm.to_mesh(head.data); bm.free()
if STAGE=='beard': raise SystemExit

# ---------- 10. texture baking ----------
# Each output material is an atlas. Blender bakes data passes (object-space position, source colour,
# source tangent normal, piece id, parametric uv); numpy turns them into colour / normal / ORM maps.
sc=C.scene; sc.render.engine='CYCLES'; sc.cycles.samples=1; sc.cycles.device='CPU'
sc.render.bake.margin=12; sc.render.bake.use_clear=True
def src_image(o,kind):
    m=o.data.materials[0] if len(o.data.materials) else None
    if not m or not m.node_tree: return None
    for n in m.node_tree.nodes:
        if n.type=='TEX_IMAGE' and n.image:
            if kind=='col' and any(l.to_socket.name=='Base Color' for l in n.outputs[0].links): return n.image
            if kind=='nrm' and any(l.to_node.type=='NORMAL_MAP' for l in n.outputs[0].links): return n.image
    return None
def prep_piece(o,piece_id,uvscale=1.0):
    me=o.data
    while len(me.uv_layers)>1: me.uv_layers.remove(me.uv_layers[-1])
    me.uv_layers[0].name='UVMap'
    col=src_image(o,'col'); nrm=src_image(o,'nrm')
    m=D.materials.new(f'bk_{o.name}'); m.use_nodes=True
    m['pid']=piece_id; m['uvscale']=uvscale
    m['col']=col.name if col else ''; m['nrm']=nrm.name if nrm else ''
    me.materials.clear(); me.materials.append(m)
    for p in me.polygons: p.material_index=0
def setup_mode(m,mode,target):
    nt=m.node_tree; nt.nodes.clear(); L=nt.links.new
    out=nt.nodes.new('ShaderNodeOutputMaterial')
    tgt=nt.nodes.new('ShaderNodeTexImage'); tgt.image=target; nt.nodes.active=tgt
    uvn=nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map='UVMap'
    if mode=='nrm':
        bs=nt.nodes.new('ShaderNodeBsdfPrincipled'); L(bs.outputs[0],out.inputs[0])
        if m['nrm']:
            t=nt.nodes.new('ShaderNodeTexImage'); t.image=D.images[m['nrm']]; t.image.colorspace_settings.name='Non-Color'
            L(uvn.outputs[0],t.inputs[0]); nm=nt.nodes.new('ShaderNodeNormalMap'); nm.uv_map='UVMap'
            L(t.outputs[0],nm.inputs['Color']); L(nm.outputs[0],bs.inputs['Normal'])
        return
    em=nt.nodes.new('ShaderNodeEmission'); L(em.outputs[0],out.inputs[0])
    if mode=='pos':
        tc=nt.nodes.new('ShaderNodeTexCoord'); add=nt.nodes.new('ShaderNodeVectorMath'); add.operation='ADD'
        add.inputs[1].default_value=(1,1,0); L(tc.outputs['Object'],add.inputs[0]); L(add.outputs[0],em.inputs['Color'])
    elif mode=='src':
        if m['col']:
            t=nt.nodes.new('ShaderNodeTexImage'); t.image=D.images[m['col']]; L(uvn.outputs[0],t.inputs[0]); L(t.outputs[0],em.inputs['Color'])
        else: em.inputs['Color'].default_value=(0,0,0,1)
    elif mode=='id':
        em.inputs['Color'].default_value=(m['pid']/32,0,0,1)
    elif mode=='uv':
        L(uvn.outputs[0],em.inputs['Color'])
def bake_group(o,size,modes=('pos','src','nrm','id','uv')):
    res={}
    activate(o)
    o.data.uv_layers.active=o.data.uv_layers['atlas']
    for mode in modes:
        img=D.images.new(f'{o.name}_{mode}',size,size,alpha=True,float_buffer=True); img.colorspace_settings.name='Non-Color'
        for m in o.data.materials: setup_mode(m,mode,img)
        bpy.ops.object.bake(type='NORMAL' if mode=='nrm' else 'EMIT',normal_space='TANGENT',margin=12,use_clear=True)
        a=np.empty(size*size*4,np.float32); img.pixels.foreach_get(a); res[mode]=a.reshape(size,size,4)
        D.images.remove(img)
    return res
def make_atlas(o,margin=0.003):
    me=o.data
    me.uv_layers.new(name='atlas',do_init=True); me.uv_layers.active=me.uv_layers['atlas']
    activate(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    bm=bmesh.new(); bm.from_mesh(me); uv=bm.loops.layers.uv['atlas']
    for f in bm.faces:
        s=me.materials[f.material_index]['uvscale']
        if s!=1.0:
            for l in f.loops: l[uv].uv*=s
    bm.to_mesh(me); bm.free()
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True,margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')

# --- numpy procedural toolkit ---
def _hash(ix,iy,iz,seed):
    h=(ix*np.int64(73856093))^(iy*np.int64(19349663))^(iz*np.int64(83492791))^np.int64(seed*2654435761)
    h=(h^(h>>13))*np.int64(1274126177); h=h^(h>>16)
    return (h&0xffff).astype(np.float32)/65535.0
def vnoise(P,scale,seed=0):
    Q=P*scale; i=np.floor(Q).astype(np.int64); f=Q-i; f=f*f*(3-2*f)
    r=0
    for dx in (0,1):
        for dy in (0,1):
            for dz in (0,1):
                w=(f[:,0] if dx else 1-f[:,0])*(f[:,1] if dy else 1-f[:,1])*(f[:,2] if dz else 1-f[:,2])
                r=r+w*_hash(i[:,0]+dx,i[:,1]+dy,i[:,2]+dz,seed)
    return r
def fbm(P,scale,octaves=4,seed=0):
    r=0;a=0.5;tot=0
    for k in range(octaves): r=r+a*vnoise(P,scale*(2**k),seed+k); tot+=a; a*=0.5
    return r/tot
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def groove(d,w): return np.exp(-(d/w)**2)
def srgb(c): c=np.clip(c,0,1); return np.where(c<=0.0031308,c*12.92,1.055*np.power(c,1/2.4)-0.055)
def lin(*rgb): return np.array([((x/255+0.055)/1.055)**2.4 for x in rgb],np.float32)
def save_img(name,arr,path,colorspace='sRGB',quality=90):
    h,w,_=arr.shape
    img=D.images.new(name,w,h,alpha=False); img.colorspace_settings.name=colorspace
    rgba=np.concatenate([np.clip(arr,0,1),np.ones((h,w,1),np.float32)],-1).astype(np.float32)
    img.pixels.foreach_set(rgba.ravel()); img.filepath_raw=path; img.file_format='JPEG'
    sc.render.image_settings.quality=quality; img.save(quality=quality) if 'quality' in img.save.__doc__ else img.save()
    return img
def height_to_normal(Hm,P,valid,base_n,strength=1.0):
    """tangent-space normal from a height map in atlas space (tangent frame = UV axes), combined with baked source normal."""
    dHu=np.zeros_like(Hm); dHv=np.zeros_like(Hm)
    dHu[:,1:-1]=(Hm[:,2:]-Hm[:,:-2])/2; dHv[1:-1,:]=(Hm[2:,:]-Hm[:-2,:])/2
    dPu=np.zeros_like(P); dPv=np.zeros_like(P)
    dPu[:,1:-1]=(P[:,2:]-P[:,:-2])/2; dPv[1:-1,:]=(P[2:,:]-P[:-2,:])/2
    su=np.linalg.norm(dPu,axis=-1)+1e-6; sv=np.linalg.norm(dPv,axis=-1)+1e-6
    nx=-dHu/su*strength; ny=-dHv/sv*strength
    nx=np.clip(nx,-3,3); ny=np.clip(ny,-3,3)
    b=base_n[...,:3]*2-1
    flat=np.zeros_like(b); flat[...,2]=1
    b=np.where(valid[...,None],b,flat)
    n=np.stack([b[...,0]+nx,b[...,1]+ny,b[...,2]],-1)
    n/=np.linalg.norm(n,axis=-1,keepdims=True)+1e-9
    return n*0.5+0.5

def unpack(R):
    P=R['pos'][...,:3]-np.array([1,1,0],np.float32)
    ID=np.rint(R['id'][...,0]*32).astype(np.int32)
    return P,ID,R['src'][...,:3],R['nrm'],R['uv'][...,:2]
def field(fn,P,valid,*a,**k):
    out=np.zeros(P.shape[:2],np.float32); out[valid]=fn(P[valid],*a,**k); return out
def finish(name,col,Hm,P,valid,base_n,nvalid,rough,metal,size_orm=1024,nstrength=1.0):
    N=height_to_normal(Hm,P,valid,base_n,nstrength)
    N[~valid]=(0.5,0.5,1.0)
    save_img(name+'_col',srgb(col),os.path.join(TEX,f'{name}_col.jpg'),'sRGB',90)
    save_img(name+'_nrm',N,os.path.join(TEX,f'{name}_nrm.jpg'),'Non-Color',92)
    s=col.shape[0]//size_orm
    orm=np.stack([np.ones_like(rough),rough,metal],-1)
    orm=orm.reshape(size_orm,s,size_orm,s,3).mean((1,3))
    save_img(name+'_orm',orm,os.path.join(TEX,f'{name}_orm.jpg'),'Non-Color',92)

# -- skin --
def skin_tex(R):
    P,ID,S,N0,UV=unpack(R); valid=ID>0
    x,y,z=P[...,0],P[...,1],P[...,2]; ax=np.abs(x)
    warm=np.array([0.645,0.54,0.475],np.float32)
    def adj(c):
        c=np.power(np.clip(c,0,1),1.04)*warm
        l=(0.3*c[...,0]+0.59*c[...,1]+0.11*c[...,2])[...,None]
        return l+(c-l)*0.72
    col=adj(S)
    lum=0.3*S[...,0]+0.59*S[...,1]+0.11*S[...,2]
    head=ID==1
    cheek=head&(z>1.60)&(z<1.63)&(ax>0.035)&(ax<0.06)&(y<-0.06)&(lum>0.25)
    skin_base=col[cheek].mean(0) if cheek.any() else np.array([0.3,0.18,0.12])
    reg=ss(1.628,1.585,z)*ss(0.035,-0.01,y)*ss(1.44,1.475,z)
    reg=reg*(1-ss(0.03,0.05,ax)*ss(1.588,1.606,z)*ss(-0.03,-0.06,y))   # lower, trimmed cheek line
    dark=ss(0.2,0.12,lum)*head
    for _ in range(14):  # dilate the beard so its soft fringe is replaced too
        dark=np.maximum.reduce([dark,np.roll(dark,2,0),np.roll(dark,-2,0),np.roll(dark,2,1),np.roll(dark,-2,1)])
    for _ in range(8):
        dark=(dark+np.roll(dark,2,0)+np.roll(dark,-2,0)+np.roll(dark,2,1)+np.roll(dark,-2,1))/5
    ratio=S[...,0]/(S[...,1]+1e-3)
    lip=ss(2.3,2.8,ratio)*ss(0.08,0.13,lum)*(ax<0.03)*(z>1.55)*(z<1.59)*(y<-0.085)
    for _ in range(3): lip=(lip+np.roll(lip,1,0)+np.roll(lip,-1,0)+np.roll(lip,1,1)+np.roll(lip,-1,1))/5
    M=(reg*dark*(1-lip))*head
    if os.environ.get('KDEBUG'):
        save_img('dbgM',np.stack([M,reg*head,lum],-1),os.environ['KDEBUG'],'Non-Color')
    brow=head*(ax<0.013)*(z>1.635)*(z<1.665)*(y<-0.07)*dark
    dots=field(vnoise,P,valid,2300.0,3); dots2=field(vnoise,P,valid,1100.0,4)
    stub=np.clip((dots-0.42)*2.4,0,1)*0.7+np.clip((dots2-0.45)*2,0,1)*0.3
    dens=0.72+0.3*ss(0.05,0.0,ax)*ss(1.50,1.56,z)-0.35*ss(1.53,1.48,z)
    tone=skin_base*(0.93+0.12*field(fbm,P,valid,30.0,3,9))[...,None]
    # short beard: grey-blue shadow of the shaved follicles, then dense near-black bristles, heaviest on
    # the moustache and chin; the cheek line is broken up with noise so it doesn't read as a decal
    mouth=ss(0.045,0.015,ax)*ss(1.50,1.53,z)*ss(1.60,1.575,z)
    dens=dens+0.25*mouth
    edge=ss(0.25,0.75,field(fbm,P,valid,90.0,3,15))
    Mb=np.clip(M*(0.75+0.5*edge),0,1)
    shadow=tone*np.array([0.50,0.49,0.52])
    bristle=np.clip(stub*dens*1.5,0,0.95)
    stubble=shadow*(1-bristle[...,None])+lin(16,12,10)*bristle[...,None]
    col=col*(1-Mb[...,None])+stubble*Mb[...,None]
    col=col*(1-brow[...,None]*0.7)+skin_base*brow[...,None]*0.7
    # forearms: wrist tone from the hands, mottled, with fine dark hair streaks along the arm
    hand=ID==2; wr=hand&(ax>0.635)&(ax<0.66)
    wrist=col[wr].mean(0) if wr.any() else skin_base
    fa=ID==3
    A=P.copy(); A[...,0]*=40; A[...,1]*=900; A[...,2]*=900
    hairs=np.clip((field(vnoise,A,valid,1.0,7)-0.7)*4,0,1)
    mott=field(fbm,P,valid,25.0,3,8)
    fac=wrist*(0.95+0.1*mott)[...,None]*(1-0.14*hairs*ss(-0.02,0.03,z-1.39))[...,None]
    col=np.where(fa[...,None],fac,col)
    eye=ID==4
    rough=np.full(z.shape,0.62,np.float32)
    rough=np.where(head,0.6-0.06*ss(0.3,0.6,lum)+0.1*M,rough)
    rough=np.where(eye,0.3,rough)
    Hm=np.where(fa,0.00012*field(vnoise,P,valid,500.0,2),0)+head*(0.00005*field(vnoise,P,valid,1800.0,21)+0.00004*Mb*stub)
    bn=N0.copy()
    flatn=np.array([0.5,0.5,1.0,1.0],np.float32)
    bn=np.where((M>0.02)[...,None],bn*(1-0.85*M[...,None])+flatn*0.85*M[...,None],bn)
    nvalid=valid&(~fa)
    finish('skin',col,Hm,P,valid,bn,nvalid,rough,np.zeros_like(rough))

# -- cloth: trucker jacket, collar, cuffs, tee --
def cloth_tex(R):
    P,ID,S,N0,UV=unpack(R); valid=ID>0
    x,y,z=P[...,0],P[...,1],P[...,2]; ax=np.abs(x)
    jac=ID==1; col_=ID==2; cuf=ID==3; tee=ID==4
    olive=lin(64,68,46)
    n1=field(fbm,P,valid,7.0,4,1); n2=field(fbm,P,valid,38.0,3,2); grain=field(vnoise,P,valid,650.0,3)
    col=olive*(0.84+0.32*n1)[...,None]*(0.93+0.14*n2)[...,None]*(0.96+0.08*grain)[...,None]
    H=0.00012*grain
    rough=0.86+0.06*n2; metal=np.zeros_like(rough)
    thread=lin(120,118,86)
    wo=W0+(W1-W0)*(z-Z0)/(Z1-Z0); dop=ax-wo
    front=jac&(y<-0.02)&(ax<0.215); back=jac&(y>0.02)&(ax<0.215)
    wear=np.zeros_like(rough)
    def seam(mask,d,along,stitch=True):
        nonlocal H,col,wear
        g=groove(d,0.0013)*mask; H-=0.0009*g
        wear=np.maximum(wear,groove(d,0.006)*mask)
        if stitch:
            dash=(np.sin(along*2*np.pi/0.0042)>-0.1).astype(np.float32)
            st=(groove(d-0.0045,0.0006)+groove(d+0.0045,0.0006))*dash*mask
            col=col*(1-0.55*st[...,None])+thread*0.55*st[...,None]; H+=0.0002*st
    # front: yoke, flap pockets, pocket bags, pleats, waistband, placket
    seam(front&(dop>0.005),np.abs(z-1.338),x)
    inx=(ax>0.07)&(ax<0.16)
    flapb=1.255-0.014*(1-np.abs(ax-0.115)/0.045)
    flap=front&inx&(z<1.305)&(z>flapb)
    H+=0.0014*flap*ss(0,0.003,np.minimum.reduce([ax-0.07,0.16-ax,1.305-z,z-flapb]))
    dflap=np.where(front&(z>flapb-0.006)&(z<1.311)&(ax>0.064)&(ax<0.166),np.minimum.reduce([np.abs(ax-0.07),np.abs(ax-0.16),np.abs(z-1.305),np.abs(z-flapb)]),1)
    seam(front,dflap,x+z)
    pk=front&(ax>0.072)&(ax<0.158)&(z>1.165)&(z<1.26)
    dpk=np.where(front&(z>1.16)&(z<1.258)&(ax>0.066)&(ax<0.164),np.minimum.reduce([np.abs(ax-0.077),np.abs(ax-0.153),np.abs(z-1.17)]),1)
    seam(front,dpk,x+z)
    seam(front&(z>1.024)&(z<1.17),np.abs(ax-0.115),z)
    seam(front&(z>1.024)&(z<1.33)&(ax>0.17),np.abs(ax-0.19),z)
    seam(jac&(ax<0.215),np.abs(z-1.024),x)
    H+=0.0006*jac*(z<1.024)
    seam(front,np.abs(dop-0.016),z,True)
    wear=np.maximum(wear,front*groove(dop,0.007)); wear=np.maximum(wear,jac*groove(z-HEM,0.006))
    # back: yoke and pleats
    seam(back,np.abs(z-1.365),x); seam(back&(z>1.024)&(z<1.365),np.abs(ax-0.085),z)
    # buttons: flap, placket (his right), waistband
    btn=[(s*0.115,1.263) for s in (1,-1)]+[(-1,zz) for zz in (1.07,1.16,1.25,1.34)]+[(s*1,0.998) for s in (1,-1)]
    bmask=np.zeros_like(rough)
    for bx,bz in btn:
        if abs(bx)==1: bx=bx*(W0+(W1-W0)*(bz-Z0)/(Z1-Z0)+0.014)
        r=np.sqrt((x-bx)**2+(z-bz)**2)
        m=front&(r<0.0078)
        H+=m*0.0028*np.sqrt(np.clip(1-(r/0.0078)**2,0,1)); H-=front*0.0004*groove(r-0.0056,0.0007)
        bmask=np.maximum(bmask,m.astype(np.float32))
    for zz in (1.07,1.16,1.25,1.34):   # button holes on his left placket
        bx=W0+(W1-W0)*(zz-Z0)/(Z1-Z0)+0.014
        hole=front&(x>0)&(np.abs(z-zz)<0.0014)&(np.abs(x-bx)<0.008)
        col=np.where(hole[...,None],col*0.35,col); H-=0.0006*hole
    brass=lin(92,72,50)*(0.8+0.4*n2)[...,None]
    col=np.where(bmask[...,None]>0,brass,col); rough=np.where(bmask>0,0.42,rough); metal=np.where(bmask>0,0.75,metal)
    # washed / abraded canvas: lighter at seams, edges, shoulders; darker under the collar
    wn=field(fbm,P,valid,22.0,3,5)
    wear=wear*ss(0.35,0.7,wn)
    col=col*(1+0.8*wear[...,None])*np.array([1.03,1.02,0.97])
    # stone-washed: broad faded patches and darker dye left in the drape folds
    fade=field(fbm,P,valid,3.5,3,16)
    col=col*(0.82+0.36*fade)[...,None]
    drape=jac*(ax<0.215)*ss(1.30,1.06,z)*np.sin(x*2*np.pi/0.07+4*n1+2.0)
    H+=0.0011*drape; col=col*(1+0.10*drape[...,None])
    sun=ss(1.3,1.45,z)*0.12*jac
    col=col*(1+sun[...,None])
    # sleeve fold creases toward the rolled cuff
    sl=jac&(ax>0.215)
    H+=sl*0.0010*np.sin(ax*2*np.pi/0.03+5*n1)*ss(0.40,0.52,ax)
    # collar & cuffs
    cv=UV[...,1]
    seam(col_,np.abs(cv-0.93)*0.12,UV[...,0]*0.6,True)
    col=np.where(col_[...,None],col*(0.93+0.12*(cv>0.5))[...,None],col)
    col=np.where(cuf[...,None],col*np.where(cv>0.72,0.62,1.0)[...,None],col)
    seam(cuf,np.abs(cv-0.3)*0.06,UV[...,0]*0.18,True)
    H+=cuf*0.0008*np.sin(UV[...,0]*2*np.pi*9+3*n1)
    # tee: faded brown-khaki with a distressed red print
    teec=lin(116,98,76)*(0.86+0.28*n1)[...,None]
    lx=x; lz=z-1.262; r=np.sqrt(lx*lx+lz*lz); th=np.arctan2(lz,lx)
    ring=(r>0.056)&(r<0.066)
    burst=(r<0.05)&(np.sin(th*7+r*55+3*n1)>0.15)
    face=(r<0.032)&(np.abs(np.sin(lx*120))<0.6)
    bars=(z>1.165)&(z<1.188)&(ax<0.07)&(np.sin(x*2*np.pi/0.011)>-0.35)
    pr=(ring|burst|face|bars)&tee&(y<-0.03)
    distress=ss(0.36,0.46,field(fbm,P,valid,55.0,3,6))*ss(0.25,0.35,field(vnoise,P,valid,260.0,7))
    pa=pr*distress*0.85
    red=lin(150,46,36)
    teec=teec*(1-pa[...,None])+red*pa[...,None]
    col=np.where(tee[...,None],teec,col)
    rough=np.where(tee,0.93,rough); H=np.where(tee,0.0002*n2,H)
    # source fold normals from the hoodie, with its kangaroo pocket / hood seams removed
    flatn=np.array([0.5,0.5,1.0,1.0],np.float32)
    kill=((jac|tee)&(y<-0.02)&(ax<0.17)&(z<1.17))|((jac|tee)&(z>1.38)&(ax<0.13))
    k=kill.astype(np.float32)[...,None]
    bn=N0*(1-k)+flatn*k
    # the hoodie's own normal map quilts the shell with horizontal ridges: keep only a trace on the jacket
    bn=np.where(jac[...,None],bn*0.15+flatn*0.85,bn*0.55+flatn*0.45)
    # cotton canvas: fine diagonal twill and soft creases at the elbows and the small of the back
    tw=np.sin((x+z)*2*np.pi/0.0016+1.5*grain)
    H+=0.00003*tw*(jac|col_|cuf)
    elbow=jac*(ax>0.38)*(ax<0.52)*np.sin((ax*3+z*1.4+0.02*n2)*2*np.pi/0.05+9*n1)*ss(0.0,0.06,0.07-np.abs(ax-0.45))*ss(0.3,0.7,n2)
    H+=0.0006*elbow
    finish('cloth',col,H,P,valid,bn,valid,np.clip(rough,0,1),metal)

def denim_tex(R):
    P,ID,S,N0,UV=unpack(R); valid=ID>0
    x,y,z=P[...,0],P[...,1],P[...,2]; ax=np.abs(x)
    l=(0.3*S[...,0]+0.59*S[...,1]+0.11*S[...,2])[...,None]
    c=S*0.97*0.85+l*0.97*0.15*np.array([1,1,1.1])
    c=c*np.array([0.92,0.96,1.0])
    n1=field(fbm,P,valid,9.0,3,3)
    wh=(y<-0.02)*ss(0.78,0.84,z)*ss(0.95,0.89,z)*ss(0.015,0.04,ax)*ss(0.16,0.12,ax)
    streak=np.clip(np.sin((z+0.55*(ax-0.03))*2*np.pi/0.021+2*n1),0,1)**5
    w=wh*streak*ss(0.35,0.6,field(fbm,P,valid,30.0,2,4))
    knee=(y<-0.02)*np.exp(-((z-0.5)/0.06)**2)*0.25*n1
    c=c*(1+1.1*w[...,None]+knee[...,None])
    H=-0.0004*w+0.0001*field(vnoise,P,valid,500.0,5)
    rough=0.86+0.05*n1
    finish('denim',c,H,P,valid,N0,valid,rough,np.zeros_like(rough))

def leather_tex(R):
    P,ID,S,N0,UV=unpack(R); valid=ID>0
    x,y,z=P[...,0],P[...,1],P[...,2]
    n1=field(fbm,P,valid,16.0,4,11); n2=field(fbm,P,valid,70.0,3,12); g=field(vnoise,P,valid,420.0,13)
    brown=lin(58,38,26); worn=lin(104,78,56)
    wear=ss(0.58,0.78,field(fbm,P,valid,9.0,3,14))
    col=brown*(0.78+0.42*n1)[...,None]
    col=col*(1-0.55*wear[...,None])+worn*(0.8+0.3*n2)[...,None]*0.55*wear[...,None]
    H=0.00025*g+0.0004*(n2-0.5)
    rough=0.62+0.18*wear+0.1*n2; metal=np.zeros_like(rough)
    thread=lin(170,150,110)
    def stitch(mask,d,along,period=0.004):
        nonlocal col,H
        dash=(np.sin(along*2*np.pi/period)>0).astype(np.float32)
        st=groove(d,0.0006)*dash*mask
        col=col*(1-0.6*st[...,None])+thread*0.6*st[...,None]; H-=0.0003*groove(d,0.0012)*mask
    shoe=ID==1
    sole=shoe&(z<0.031)
    rub=lin(30,25,21)*(0.85+0.3*n2)[...,None]
    col=np.where(sole[...,None],rub,col); rough=np.where(sole,0.9,rough)
    H=np.where(sole,-0.0016*(np.sin(y*2*np.pi/0.011)>0.2)*(z<0.016),H)
    stitch(shoe&(z>0.031),np.abs(z-0.038),y+x)
    scuff=shoe*(~sole)*ss(0.55,0.8,field(fbm,P,valid,40.0,3,17))
    col=col*(1+0.6*scuff[...,None]); rough=rough+0.15*scuff
    toe=shoe&(y<-0.08)
    H+=toe*0.0006*np.sin((y*1.0+z*2)*2*np.pi/0.012+4*n1)*ss(0.05,0.07,z)
    lace=ID==8
    col=np.where(lace[...,None],lin(54,36,24)*(0.8+0.4*n2)[...,None],col); rough=np.where(lace,0.8,rough)
    shaft=ID==2
    stitch(shaft,np.abs(z-0.19),x+y)
    pouch=ID==3
    u,v=UV[...,0],UV[...,1]
    # u runs round the profile (0 = top edge, 0.5 = bottom edge, front panel u<0.5), v along the bag
    col=np.where(pouch[...,None],col*0.82,col)
    du=np.minimum(np.abs(u-0.5),np.minimum(u,1-u))
    piping=pouch*(groove(np.abs(u-0.5)*0.30,0.0016)+groove(np.minimum(u,1-u)*0.30,0.0016))*ss(0.02,0.06,v)*ss(0.98,0.94,v)
    H+=0.0009*piping; col=col*(1-0.25*piping[...,None])
    for zu,v0,v1 in ((0.085,0.07,0.93),(0.27,0.2,0.8)):    # main zip on the top, pocket zip on the front
        zz=pouch&(np.abs(u-zu)<0.011)&(v>v0)&(v<v1)
        teeth=zz*(np.sin(v*2*np.pi*150)>0)
        col=np.where(zz[...,None],lin(34,32,30)*(1+0.9*teeth)[...,None],col); metal=np.where(zz,0.55,metal); rough=np.where(zz,0.42,rough)
        H-=zz*0.0006
        stitch(pouch&(v>v0-0.02)&(v<v1+0.02),np.abs(np.abs(u-zu)-0.02)*0.3,v*0.3)
        pull=pouch&(np.abs(u-zu-0.01)<0.008)&(np.abs(v-v1+0.05)<0.01)
        col=np.where(pull[...,None],lin(96,80,56),col); metal=np.where(pull,1.0,metal); rough=np.where(pull,0.3,rough)
    stitch(pouch,np.abs(np.abs(u-0.5)-0.012)*0.3,v*0.3); stitch(pouch,np.abs(np.minimum(u,1-u)-0.012)*0.3,v*0.3)
    # creased, scuffed hide: lighter on the bulge, darker in the folds near the ends
    crease=pouch*np.clip(np.sin(v*2*np.pi*3+5*n1)*np.sin(u*2*np.pi*2),0,1)*ss(0.3,0.0,np.abs(v-0.5)-0.2)
    H+=0.0012*crease; col=col*(1+0.25*crease[...,None])
    strap=ID==4
    stitch(strap,np.minimum(np.abs(v-0.285),np.abs(v-0.465))*0.15,u*1.6)
    ws=ID==5
    col=np.where(ws[...,None],col*0.7,col)
    stitch(ws,np.minimum(np.abs(v-0.37),np.abs(v-0.63))*0.02,u*0.18,0.0025)
    case=ID==6
    rr=np.sqrt((u-0.5)**2+(v-0.5)**2)*2; ang=np.arctan2(v-0.5,u-0.5)
    bez=case&(rr>0.8)
    dial=case&(rr<=0.8)
    tick=dial&(rr>0.62)&(rr<0.76)&(np.cos(ang*12)>0.93)
    hands_=dial&(((np.abs(ang-1.0)<0.05)&(rr<0.6))|((np.abs(ang+2.2)<0.06)&(rr<0.45)))
    steel=lin(168,168,165)*(0.9+0.2*n2)[...,None]
    col=np.where(bez[...,None],steel,col); metal=np.where(bez,1.0,metal); rough=np.where(bez,0.28,rough)
    col=np.where(dial[...,None],lin(30,32,34),col); rough=np.where(dial,0.2,rough); metal=np.where(dial,0.0,metal)
    col=np.where((tick|hands_)[...,None],lin(200,200,190),col)
    br=ID==7
    col=np.where(br[...,None],lin(52,34,24)*(0.85+0.3*n2)[...,None],col); rough=np.where(br,0.7,rough)
    finish('leather',col,H,P,valid,N0,valid,np.clip(rough,0,1),metal)

def final_material(name,tex,double=False):
    m=D.materials.new('Kabir_'+name.capitalize()); m.use_nodes=True; nt=m.node_tree; bs=nt.nodes['Principled BSDF']; L=nt.links.new
    def img(kind,cs):
        t=nt.nodes.new('ShaderNodeTexImage'); i=D.images.load(os.path.join(TEX,f'{tex}_{kind}.jpg')); i.colorspace_settings.name=cs; t.image=i; return t
    c=img('col','sRGB'); L(c.outputs[0],bs.inputs['Base Color'])
    n=img('nrm','Non-Color'); nm=nt.nodes.new('ShaderNodeNormalMap'); L(n.outputs[0],nm.inputs['Color']); L(nm.outputs[0],bs.inputs['Normal'])
    o=img('orm','Non-Color'); sp=nt.nodes.new('ShaderNodeSeparateColor'); L(o.outputs[0],sp.inputs[0])
    L(sp.outputs[1],bs.inputs['Roughness']); L(sp.outputs[2],bs.inputs['Metallic'])
    m.use_backface_culling=not double
    return m
def finalize(o,mat):
    me=o.data
    me.uv_layers.remove(me.uv_layers['UVMap']); me.uv_layers['atlas'].name='UVMap'
    old=list(me.materials); me.materials.clear(); me.materials.append(mat)
    for p in me.polygons: p.material_index=0
    for m in old: D.materials.remove(m)

# assemble groups
parts=separate_loose(shoes)
laces=[p for p in parts if len(p.data.polygons)<=60]
shoe_main=[p for p in parts if p not in laces]
shoes=join(shoe_main,'Shoes'); laces=join(laces,'Laces')
GROUPS={
 'skin':   ([(head,1,1.7),(hands,2,1.0),(forearms[0],3,1.0),(forearms[1],3,1.0),(eyeL,4,3.0),(eyeR,4,3.0)],2048,skin_tex,False),
 'cloth':  ([(jacket,1,1.0),(collar,2,1.0),(cuffs[0],3,1.0),(cuffs[1],3,1.0),(tee,4,0.55)],2048,cloth_tex,True),
 'denim':  ([(jeans,1,1.0)],2048,denim_tex,False),
 'leather':([(shoes,1,1.0),(laces,8,0.6),(shafts[0],2,0.7),(shafts[1],2,0.7),(pouch,3,1.3),(strap,4,1.0),(watch,5,2.0),(case,6,3.0),(bracelet,7,1.5)],2048,leather_tex,False),
}
for o in (shoes,laces):
    o.data.materials[0]['dummy']=1
group_objs={}
for gname,(items,size,fn,double) in GROUPS.items():
    for o,pid,us in items:
        prep_piece(o,pid,us)
        if gname=='leather' or o in (collar,cuffs[0],cuffs[1],*forearms): o.data.materials[0]['col']=''; o.data.materials[0]['nrm']=''
    g=join([o for o,_,_ in items],'Kabir_'+gname.capitalize())
    make_atlas(g)
    R=bake_group(g,size)
    fn(R)
    finalize(g,final_material(gname,gname,double))
    group_objs[gname]=g
    print('INFO baked',gname)

# hair + lashes share the strand texture (lashes use its opaque strip)
uvl=lashes.data.uv_layers
while len(uvl)>1: uvl.remove(uvl[-1])
for l in uvl[0].data: l.uv=(0.5,0.03)
uvl[0].name='UVMap'
lashes.data.materials.clear(); hair.data.materials.clear()
hair=join([hair,lashes],'Kabir_Hair')
hm=D.materials.new('Kabir_Hair'); hm.use_nodes=True; nt=hm.node_tree; bs=nt.nodes['Principled BSDF']
t=nt.nodes.new('ShaderNodeTexImage'); t.image=D.images.load(hair_png)
nt.links.new(t.outputs[0],bs.inputs['Base Color'])
rd=nt.nodes.new('ShaderNodeMath'); rd.operation='ROUND'; nt.links.new(t.outputs[1],rd.inputs[0]); nt.links.new(rd.outputs[0],bs.inputs['Alpha'])
bs.inputs['Roughness'].default_value=0.62
hm.use_backface_culling=False
hair.data.materials.append(hm)

for o in list(D.objects):
    if o.type=='MESH' and o.name not in [g.name for g in group_objs.values()]+[hair.name]:
        print('WARN leftover mesh',o.name); kill(o)
for o in [o for o in D.objects if o.type=='MESH']:
    o.data.name=o.name
    for v in o.data.vertices: pass
    # normalise skin weights to 4 influences (three.js limit)
    tri=o.modifiers.new('tri','TRIANGULATE'); activate(o); bpy.ops.object.modifier_move_to_index(modifier='tri',index=0); bpy.ops.object.modifier_apply(modifier='tri')
    bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
rig.name='Kabir'; rig.data.name='KabirSkeleton'
tris=sum(len(p.vertices)-2 for o in D.objects if o.type=='MESH' for p in o.data.polygons)
print('INFO triangles',tris,'materials',sorted({m.name for o in D.objects if o.type=='MESH' for m in o.data.materials}))
if STAGE=='bake':
    bpy.ops.wm.save_as_mainfile(filepath=os.environ.get('KABIR_BLEND','/tmp/kabir.blend')); raise SystemExit

# ---------- 10b. adult proportions ----------
# The source avatar reads young in third person: a large head, narrow shoulders and a soft neck.
# Applied last (after baking, so every region constant above still refers to the source layout) as one
# smooth space warp on all meshes and bones: head and hair 8 % smaller about the jaw, shoulders, chest
# and neck broader, arms thicker, and the legs stretched by the height the head gave up (still 1.78 m).
HEAD_S=0.915; CHEST=0.12; ARM_T=1.07; R_SH=0.2
HEAD_C=Vector((0,0.012,1.545))
LEG_K=1+(1.765-HEAD_C.z)*(1-HEAD_S)/(0.90-0.08)
def warp(p):
    x,y,z=p
    zo=z
    wh=smoothstep(1.47,1.565,zo)
    s=1-wh*(1-HEAD_S)
    x,y,z=(HEAD_C+(Vector((x,y,z))-HEAD_C)*s)
    a=CHEST*smoothstep(1.0,1.31,zo)*smoothstep(1.60,1.50,zo)
    if abs(x)<=R_SH: x=x*(1+a)
    else:
        sx=1 if x>0 else -1
        t=smoothstep(R_SH,R_SH+0.05,abs(x))*smoothstep(0.66,0.58,abs(x))
        k=1+(ARM_T-1)*t*(zo>1.2)
        y=0.058+(y-0.058)*k; z=1.398+(z-1.398)*k
        x=x+sx*R_SH*a
    y=y*(1+0.45*a*smoothstep(1.62,1.45,zo))
    if zo>0.08: z=0.08+(min(zo,0.90)-0.08)*LEG_K+(z-min(zo,0.90))
    return Vector((x,y,z))
for o in [o for o in D.objects if o.type=='MESH']:
    mw=o.matrix_world; inv=mw.inverted()
    for v in o.data.vertices: v.co=inv@warp(mw@v.co)
    o.data.update()
activate(rig); bpy.ops.object.mode_set(mode='EDIT')
for b in rig.data.edit_bones:
    b.head=warp(b.head); b.tail=warp(b.tail)
bpy.ops.object.mode_set(mode='OBJECT')
print('INFO warp leg',round(LEG_K,4))

# ---------- 11. export ----------
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',use_selection=True,export_yup=True,export_apply=False,
    export_skins=True,export_morph=False,export_animations=False,export_tangents=True,export_image_format='AUTO',
    export_draco_mesh_compression_enable=False,export_def_bones=False,export_materials='EXPORT')
print('INFO wrote',OUT,os.path.getsize(OUT))
