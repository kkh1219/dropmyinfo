"""Part-only articulation of the existing mascot; no resynthesis of the character."""
import bpy,bmesh,math,json,hashlib
import numpy as np
from pathlib import Path
from mathutils import Vector
R=Path(__file__).resolve().parents[2];OUT=R/'assets/mascot/work';EXP=R/'assets/mascot/export';LOG=R/'test-results/mascot-motion-2026-12-05'
bpy.ops.wm.open_mainfile(filepath=str(OUT/'mascot-rig.blend'))
rig=bpy.data.objects['Mascot_Rig'];source=bpy.data.objects['Mascot_Body'];rig.animation_data_clear()
for b in rig.pose.bones:b.rotation_mode='XYZ';b.rotation_euler=(0,0,0)
# Weld the high-resolution source BEFORE decimation. Decimating split GLTF
# seam vertices first leaves thousands of disconnected borders when parts move.
original_material=source.data.materials[0]
bpy.data.objects.remove(source,do_unlink=True)
bpy.ops.import_scene.gltf(filepath=str(R/'assets/mascot/source/mascot-original.glb'))
source=next(o for o in bpy.context.selected_objects if o.type=='MESH')
bpy.context.view_layer.objects.active=source
bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
c=np.array([v.co[:]for v in source.data.vertices]);c[:,2]-=c[:,2].min();c*=2/np.ptp(c[:,2]);source.data.vertices.foreach_set('co',c.ravel());source.data.update()
source.data.materials.clear();source.data.materials.append(original_material)
bm=bmesh.new();bm.from_mesh(source.data);bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=1e-6);bm.to_mesh(source.data);bm.free()
modifier=source.modifiers.new('Topology-safe web reduction','DECIMATE');modifier.ratio=42000/len(source.data.polygons);modifier.use_collapse_triangulate=True
bpy.ops.object.modifier_apply(modifier=modifier.name)
for f in source.data.polygons:f.use_smooth=True
bm=bmesh.new();bm.from_mesh(source.data);bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=1e-5);# Clean cut planes keep new boundaries from following jagged triangle centers.
for point,normal in [((0,0,0),(1,0,0)),((.52,0,0),(1,0,0)),((-.52,0,0),(1,0,0)),((0,.18,0),(0,1,0)),((0,0,1.25),(0,0,1)),((0,0,1.025),(0,0,1)),((0,-.55,0),(0,1,0))]:
 bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),dist=1e-6,plane_co=point,plane_no=normal,clear_inner=False,clear_outer=False)
bm.to_mesh(source.data);bm.free();source.data.update()
verts=np.array([v.co[:]for v in source.data.vertices]);uv=source.data.uv_layers.active
polys=list(source.data.polygons);centers=np.array([p.center[:]for p in polys]);materials=list(source.data.materials)
def smooth(a,b,x):
 t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def material(name,color):
 m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True;m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(*color,1);m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=.7;return m
gold=material('Original-compatible inner skin',(.72,.45,.11));cream=material('Hidden eye socket',(.69,.57,.40));dark=material('Mouth interior',(.055,.008,.015));pink=material('Tongue pink',(.55,.075,.12))
parts={n:[]for n in ['Body','Jaw','Eye.L','Eye.R','Arm.L','Arm.R','Tail']}
def segment_distance(p,a,b):
 a=np.array(a);b=np.array(b);d=b-a;t=np.clip(np.dot(p-a,d)/np.dot(d,d),0,1);return np.linalg.norm(p-(a+t*d))
for i,p in enumerate(centers):
 x,y,z=p;name='Body'
 if y>.18 and z<1.04:name='Tail'
 elif y<-.66 and ((x-.345)/.135)**2+((z-1.54)/.175)**2<1:name='Eye.L'
 elif y<-.66 and ((x+.345)/.135)**2+((z-1.54)/.175)**2<1:name='Eye.R'
 elif 1.025<z<1.250001 and y<-.55 and abs(x)<.52:name='Jaw'
 elif .60<z<.99 and y<-.43:
  side=1 if x>=0 else -1;q=np.array([abs(x),y,z]);ds=min(segment_distance(q,(.285,-.36,.91),(.335,-.62,.72)),segment_distance(q,(.335,-.62,.72),(.105,-.755,.82)))
  hand=((abs(x)/.24)**2+((y+.75)/.15)**2+((z-.82)/.14)**2)<1
  if (ds<.125 or hand) and (y<-.66 or abs(x)>.245):name='Arm.L'if side==1 else'Arm.R'
 parts[name].append(i)
def extract(name,indices,cap=None):
 used=sorted({v for i in indices for v in polys[i].vertices});mapping={old:new for new,old in enumerate(used)}
 mesh=bpy.data.meshes.new('Articulated_'+name);mesh.from_pydata([verts[i]for i in used],[],[[mapping[v]for v in polys[i].vertices]for i in indices]);mesh.update()
 for m in materials:mesh.materials.append(m)
 layer=mesh.uv_layers.new(name='UVMap')
 for dst,old in zip(mesh.polygons,indices):
  dst.use_smooth=True;dst.material_index=polys[old].material_index
  for dl,sl in zip(dst.loop_indices,polys[old].loop_indices):layer.data[dl].uv=uv.data[sl].uv
 if cap:
  mesh.materials.append(cap);bm=bmesh.new();bm.from_mesh(mesh);edges=[e for e in bm.edges if e.is_boundary]
  result=bmesh.ops.holes_fill(bm,edges=edges,sides=0)
  for face in result.get('faces',[]):face.material_index=len(mesh.materials)-1;face.smooth=False
  bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(mesh);bm.free()
 ob=bpy.data.objects.new('Mascot_'+name,mesh);bpy.context.collection.objects.link(ob);return ob
objects={n:extract(n,ids, gold if n.startswith('Arm') or n=='Tail' else None)for n,ids in parts.items()}
bpy.data.objects.remove(source,do_unlink=True);body=objects['Body'];body.name='Mascot_Body'
# Separate the already sculpted hands by a small rest offset. Surface/UV is retained.
for side in ['L','R']:
 ob=objects['Arm.'+side];sign=1 if side=='L' else -1
 for v in ob.data.vertices:
  influence=float(smooth(.43,.72,-v.co.y));v.co.x+=sign*.11*influence;v.co.z-=.025*influence
 ob.data.update()
# Rebuild and close arm contact volumes before binding the joints.
for side in ['L','R']:
 ob=objects['Arm.'+side]
 bpy.ops.object.select_all(action='DESELECT');ob.select_set(True);bpy.context.view_layer.objects.active=ob
 # Build the hidden volume removed at the old hand/body contact. Finger
 # fronts remain from the original; rounded volume replaces flat cut caps.
 pieces=[ob]
 sign=1 if side=='L'else -1
 for center,size in [((sign*.24,-.735,.795),(.10,.065,.05)),((sign*.33,-.53,.84),(.065,.095,.105)),((sign*.31,-.67,.755),(.10,.08,.06))]:
  bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=12,location=center)
  piece=bpy.context.object;piece.scale=size;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);pieces.append(piece)
 bpy.ops.object.select_all(action='DESELECT')
 for piece in pieces:piece.select_set(True)
 bpy.context.view_layer.objects.active=ob;bpy.ops.object.join()
 ob.data.remesh_voxel_size=.005
 bpy.ops.object.voxel_remesh()
 smooth_mod=ob.modifiers.new('Contact surface smoothing','SMOOTH');smooth_mod.factor=.6;smooth_mod.iterations=4;bpy.ops.object.modifier_apply(modifier=smooth_mod.name)
 dec=ob.modifiers.new('Web arm geometry','DECIMATE');dec.ratio=min(1,7000/len(ob.data.polygons));dec.use_collapse_triangulate=True;bpy.ops.object.modifier_apply(modifier=dec.name)
 ob.data.materials.clear();ob.data.materials.append(gold)
 for f in ob.data.polygons:f.use_smooth=True;f.material_index=0
# Add internal backing only; outside face/eye surfaces above are the original mesh.
def sphere(name,location,scale,mat):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=16,location=location);ob=bpy.context.object;ob.name=name
 ob.scale=scale;bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
 ob.data.materials.append(mat)
 for face in ob.data.polygons:face.use_smooth=True
 return ob
# Build a deformable mouth lining from the actual jaw cut boundary. The
# front stays open; roof/floor and rear walls prevent seeing through the head.
cut=[v.co.copy()for v in objects['Jaw'].data.vertices if abs(v.co.z-1.25)<2e-5]
center=sum(cut,Vector())/len(cut);cut.sort(key=lambda v:math.atan2(v.y-center.y,v.x-center.x))
loop=[]
for v in cut:
 if not loop or (v-loop[-1]).length>.001:loop.append(v)
count=len(loop);points=[];faces=[]
for z in [1.247,1.243]:
 points.extend([(v.x*.99,center.y+(v.y-center.y)*.99,z)for v in loop])
points.extend([(center.x,center.y,1.247),(center.x,center.y,1.243)])
for i in range(count):
 j=(i+1)%count;faces.extend([(count*2,i,j),(count*2+1,count+j,count+i)])
 if (loop[i].y+loop[j].y)/2>-.92:faces.append((i,count+i,count+j,j))
mesh=bpy.data.meshes.new('Mouth lining');mesh.from_pydata(points,[],faces);mesh.materials.append(dark);mesh.update()
mouth=bpy.data.objects.new('Mascot_MouthInterior',mesh);bpy.context.collection.objects.link(mouth)

tongue=sphere('Mascot_Tongue',(0,-1.065,1.235),(.025,.025,.015),pink)
iris_back=material('Iris backing',(.12,.055,.02))
sockets=[]
for side in ['L','R']:
 ob=objects['Eye.'+side].copy();ob.data=objects['Eye.'+side].data.copy();ob.name='Mascot_Socket.'+side;bpy.context.collection.objects.link(ob)
 for v in ob.data.vertices:v.co.y+=.025
 ob.data.materials.clear();ob.data.materials.append(iris_back)
 for f in ob.data.polygons:f.material_index=0
 sockets.append(ob)
# Internal torso backing covers the former contact patch when the arms move away.
backing=sphere('Mascot_TorsoBacking',(0,-.43,.80),(.20,.24,.25),cream)
# A cream-colored neck/chest under-surface closes former fused-arm contacts.
# The face and feet remain outside the contact-surface operation.
neck_backing=sphere('Mascot_NeckBacking',(0,-.46,1.03),(.14,.21,.15),cream)
shoulders=[sphere('Mascot_Shoulder.'+side,(sign*.27,-.465,.91),(.06,.07,.10),gold)for side,sign in [('L',1),('R',-1)]]

# Fill the new torso-contact openings with matching inner skin, not exposed holes.
belly=material('Contact belly',(.69,.63,.48));body.data.materials.append(gold);body.data.materials.append(belly)
bm=bmesh.new();bm.from_mesh(body.data)
edges=[e for e in bm.edges if e.is_boundary and max(v.co.z for v in e.verts)<1.0]
result=bmesh.ops.holes_fill(bm,edges=edges,sides=0)
for face in result.get('faces',[]):
 face.material_index=len(body.data.materials)-1 if face.calc_center_median().y<-.40 else len(body.data.materials)-2;face.smooth=False
# Subdivide and relax only the new closure interiors. Keep original boundary
# vertices fixed so the original body silhouette is not pulled out of shape.
cap_faces=result.get('faces',[])
cap_edges=list({e for f in cap_faces for e in f.edges})
if cap_edges:
 boundary={v for e in cap_edges for v in e.verts}
 new=bmesh.ops.subdivide_edges(bm,edges=cap_edges,cuts=3,use_grid_fill=True)
 interior=[g for g in new.get('geom_inner',[]) if isinstance(g,bmesh.types.BMVert) and g not in boundary]
 for _ in range(20):bmesh.ops.smooth_vert(bm,verts=interior,factor=.7,use_axis_x=True,use_axis_y=True,use_axis_z=True)
 for f in bm.faces:
  if f.material_index>=len(body.data.materials)-2:f.smooth=True
 bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>4])
bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(body.data);bm.free()
# Retopologize only the lower torso/contact area; keep the entire original
# face, jaw and eye geometry outside this operation.
def lower_torso_repair(body):
 # Replace only the original fused contact belt. Preserve the original legs,
 # lower belly, complete head and all their UVs without remeshing them.
 bm=bmesh.new();bm.from_mesh(body.data)
 bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index>0 and f.calc_center_median().y<.17],context='FACES')
 for z in [.58,1.11]:
  bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),dist=1e-6,plane_co=(0,0,z),plane_no=(0,0,1),clear_inner=False,clear_outer=False)
 bmesh.ops.delete(bm,geom=[f for f in bm.faces if .580001<f.calc_center_median().z<1.109999 or (.55<f.calc_center_median().z<.64 and f.calc_center_median().y<-.58)],context='FACES')
 bm.to_mesh(body.data);bm.free()
 # Closed smooth chest surface, fitted to the original neck/belly silhouette.
 profile=[(.535,.26,-.275,.335),(.555,.27,-.275,.38),(.58,.28,-.275,.39),(.62,.26,-.29,.36),(.70,.225,-.315,.325),(.80,.195,-.365,.285),(.90,.165,-.41,.245),(1.0,.15,-.445,.215),(1.08,.18,-.46,.22),(1.135,.22,-.48,.24)]
 coordinates=[];faces=[];cols=[];segments=64
 gold_color=np.array([.72,.45,.11]);cream_color=np.array([.69,.57,.40])
 for z,rx,cy,ry in profile:
  for j in range(segments):
   t=j*math.tau/segments;c=math.cos(t);front=math.copysign(abs(c)**(.3 if z<.7 and c>0 else 1),c);coordinates.append((rx*math.sin(t),cy-ry*front,z))
   blend=float(smooth(.10,.48,math.cos(t)));cols.append(tuple(gold_color*(1-blend)+cream_color*blend))
 for row in range(len(profile)-1):
  for j in range(segments):
   nj=(j+1)%segments;faces.append((row*segments+j,row*segments+nj,(row+1)*segments+nj,(row+1)*segments+j))
 mesh=bpy.data.meshes.new('Rebuilt original arm contact torso');mesh.from_pydata(coordinates,[],faces);mesh.update()
 colors=mesh.color_attributes.new(name='ContactColor',type='FLOAT_COLOR',domain='CORNER')
 for i,loop in enumerate(mesh.loops):colors.data[i].color=(*cols[loop.vertex_index],1)
 mat=material('Restored contact skin',(1,1,1));node=mat.node_tree.nodes.new('ShaderNodeVertexColor');node.layer_name='ContactColor';mat.node_tree.links.new(node.outputs['Color'],mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
 mesh.materials.append(mat)
 patch=bpy.data.objects.new('Mascot_ContactTorso',mesh);bpy.context.collection.objects.link(patch)
 for f in mesh.polygons:f.use_smooth=True
 bpy.data.objects.remove(backing,do_unlink=True);bpy.data.objects.remove(neck_backing,do_unlink=True)
 bpy.ops.object.select_all(action='DESELECT');body.select_set(True);patch.select_set(True)
 for shoulder in shoulders:shoulder.select_set(True)
 bpy.context.view_layer.objects.active=body;bpy.ops.object.join()
 return body
body=lower_torso_repair(body);objects['Body']=body
# Extend the existing rig with controls for the physically separate parts.
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);bpy.context.view_layer.objects.active=rig;bpy.ops.object.mode_set(mode='EDIT');eb=rig.data.edit_bones
def bone(name,head,tail,parent):
 b=eb.new(name);b.head=head;b.tail=tail;b.parent=eb[parent];return b
bone('jaw',(0,-.51,1.25),(0,-.20,1.25),'head')
for side,sign in [('L',1),('R',-1)]:
 bone('eye.'+side,(sign*.345,-.64,1.54),(sign*.345,-.92,1.54),'head')
 bone('arm.'+side,(sign*.285,-.36,.91),(sign*.335,-.62,.72),'body')
 bone('forearm.'+side,(sign*.335,-.62,.72),(sign*.215,-.755,.795),'arm.'+side)
 bone('hand.'+side,(sign*.215,-.755,.795),(sign*.11,-.77,.80),'forearm.'+side)
bone('tail.spin',(0,.18,.30),(.05,.4,.30),'root');eb['tail.01'].parent=eb['tail.spin']
bone('tongue.anchor',(0,-.92,1.225),(0,-1.12,1.225),'jaw')
bone('tongue.extend',(0,-1.04,1.235),(0,-1.09,1.235),'tongue.anchor')
bpy.ops.object.mode_set(mode='OBJECT')
def bind(ob,assign):
 ob.parent=rig;ob.vertex_groups.clear();groups={}
 for v in ob.data.vertices:
  weights=assign(v.co)
  for n,w in weights.items():
   if w>.0001:
    if n not in groups:groups[n]=ob.vertex_groups.new(name=n)
    groups[n].add([v.index],float(w),'REPLACE')
 mod=ob.modifiers.new('Part articulation','ARMATURE');mod.object=rig;mod.use_deform_preserve_volume=True
 ob['original_surface_preserved']=ob.name in {'Mascot_Jaw','Mascot_Eye.L','Mascot_Eye.R','Mascot_Tail'}
def torso(p):
 h=float(smooth(1.0,1.30,p.z));n=float(smooth(.82,1.04,p.z))*(1-h);b=float(smooth(.16,.45,p.z))*(1-h-n);return{'root':1-h-n-b,'body':b,'neck':n,'head':h}
bind(body,torso)
for name in ['Jaw','Eye.L','Eye.R']:bind(objects[name],lambda p,n='jaw'if name=='Jaw'else 'eye.'+name[-1]:{n:1})
for side in ['L','R']:
 def arm_weights(p,side=side):
  t=float(smooth(.48,.68,-p.y));return{'arm.'+side:1-t,'forearm.'+side:t}
 bind(objects['Arm.'+side],arm_weights)
# Tail spins as a detached part; no body vertex is weighted to the spin control.
def tail_weights(p):
 y=float(p.y);t=float(smooth(.35,.90,y));return{'tail.01':1-t,'tail.03':t}
bind(objects['Tail'],tail_weights)
for ob in sockets:bind(ob,lambda p:{'head':1})
bind(mouth,lambda p:{'head':1}if p.z>1.245 else{'jaw':1})
bind(tongue,lambda p:{'tongue.extend':1})
rig['rig_stage']='Articulation v2: original face/feet/tail; rebuilt arm and chest contact surfaces'
rig['known_limitations']='Small-angle controls. Arm/contact topology and skin were rebuilt; seam polish and extreme-pose review remain. No storage or AI integration.'
rig['mouth_anchor']=[0,-1.1,1.225]
rig.animation_data_create()
def reset():
 for b in rig.pose.bones:b.rotation_mode='XYZ';b.rotation_euler=(0,0,0);b.scale=(1,1,1)
def action(name,keys):
 reset();a=bpy.data.actions.new(name);a.use_fake_user=True;rig.animation_data.action=a
 for frame,changes in keys:
  reset()
  for n,r in changes.items():rig.pose.bones[n].rotation_euler=r
  for n in ['jaw','eye.L','eye.R','arm.L','arm.R','forearm.L','forearm.R','tail.spin']:rig.pose.bones[n].keyframe_insert(data_path='rotation_euler',frame=frame,group=n)
 return a
mouth_action=action('Mouth_Open',[(1,{}),(8,{'jaw':(.38,0,0)}),(18,{'jaw':(.38,0,0)}),(24,{})])
action('Eyes_Look',[(1,{}),(12,{'eye.L':(0,0,.06),'eye.R':(0,0,.06)}),(24,{'eye.L':(0,0,-.06),'eye.R':(0,0,-.06)}),(36,{})])
action('Arms_Gesture',[(1,{}),(12,{'arm.L':(.13,0,-.12),'arm.R':(-.13,0,.12)}),(24,{})])
action('Tail_Propeller',[(1,{}),(7,{'tail.spin':(0,math.pi/2,0)}),(13,{'tail.spin':(0,math.pi,0)}),(19,{'tail.spin':(0,math.pi*1.5,0)}),(25,{'tail.spin':(0,math.pi*2,0)})])
# Fast tongue catch timing: anticipation, 2-frame launch, 3-frame recoil.
reset();a=bpy.data.actions.new('Tongue_Catch');a.use_fake_user=True;rig.animation_data.action=a
for frame,opening,extension in [(1,0,1),(3,.34,1),(5,.34,19),(8,.34,1),(13,0,1)]:
 rig.pose.bones['jaw'].rotation_euler.x=opening;rig.pose.bones['jaw'].keyframe_insert(data_path='rotation_euler',frame=frame,group='jaw')
 rig.pose.bones['tongue.extend'].scale.y=extension;rig.pose.bones['tongue.extend'].keyframe_insert(data_path='scale',frame=frame,group='tongue.extend')
rig.animation_data.action=None;reset();bpy.context.view_layer.update()
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True)
for ob in list(objects.values())+[mouth,tongue]+sockets:ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(EXP/'mascot-articulated.glb'),export_format='GLB',use_selection=True,export_animations=False,export_skins=True,export_extras=True)
rig.animation_data.action=mouth_action;bpy.context.scene.frame_start=1;bpy.context.scene.frame_end=24;bpy.context.scene.frame_set(1)
bpy.context.view_layer.objects.active=rig;rig.data.display_type='STICK'
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'mascot-articulated.blend'),compress=True)
report={'parts':{n:len(ob.data.polygons)for n,ob in objects.items()},'bones':list(rig.data.bones.keys()),'export_bytes':(EXP/'mascot-articulated.glb').stat().st_size,'source_unchanged':hashlib.sha256((R/'assets/mascot/source/mascot-original.glb').read_bytes()).hexdigest()=='17f499b8268786fac67ef584fb43a384921b4b6547d890bd1fef345f401e2eba'}
(LOG/'build-articulated.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))
