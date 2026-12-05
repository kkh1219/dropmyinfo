import bpy,bmesh,numpy as np,json,math,hashlib
from pathlib import Path
from mathutils import Vector,Matrix,Quaternion
O=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo/test-results/meshy-rig-review-2026-12-05');SRC=Path('/Users/kimkyunghan/Downloads/gecko-manual-12-eyeball-centers.blend');DST=O/'gecko-manual-13-eyeball-shells-review.blend'
sha=hashlib.sha256(SRC.read_bytes()).hexdigest();bpy.ops.wm.open_mainfile(filepath=str(SRC));s=bpy.context.scene;a=bpy.data.objects['Armature'];body=bpy.data.objects['char1'];a.hide_set(False);a.data.pose_position='POSE'
for p in a.pose.bones:p.matrix_basis.identity()
for name in ['Eye.L','Eye.R']:
 m=bpy.data.objects[name];m.hide_set(False);m.rotation_euler=(0,0,0)
bpy.context.view_layer.update()
report={'source':str(SRC),'source_sha256':sha,'output':str(DST),'eyes':{},'screen_changes':False,'responsive_regression':'N/A: Blender asset review only; application screens unchanged.'}
body_coords=np.array([v.co[:] for v in body.data.vertices]);body_normals=np.array([v.vector[:] for v in body.data.corner_normals]);body_weights=[[(g.group,g.weight) for g in v.groups] for v in body.data.vertices]

def extract(m):
 me=m.data;co=np.array([v.co[:] for v in me.vertices]);w=np.array([m.matrix_world@v.co for v in me.vertices]);f=np.array([p.vertices[:] for p in me.polygons]);uv=np.array([x.uv[:] for x in me.uv_layers.active.data]);norm=np.array([x.vector[:] for x in me.corner_normals]);return {'co':co,'world':w,'faces':f,'uv':uv,'norm':norm,'mats':[p.material_index for p in me.polygons]}
def loops_of(w,f):
 u,first,inv=np.unique(np.round(w,6),axis=0,return_index=True,return_inverse=True);ec={}
 for face in inv[f]:
  for x,y in zip(face,np.roll(face,-1)):ec.setdefault(tuple(sorted((int(x),int(y)))),[]).append((int(x),int(y)))
 be=[v[0] for v in ec.values() if len(v)==1];nxt={x:y for x,y in be};assert len(nxt)==len(be),'branching boundary';unused=set(nxt);loops=[]
 while unused:
  start=min(unused);cur=start;loop=[]
  while cur in unused:unused.remove(cur);loop.append(int(first[cur]));cur=nxt[cur]
  assert cur==start,'open boundary';loops.append(loop)
 return sorted(loops,key=len,reverse=True),len(be)
# Identify tiny original triangles left inside the selected eye surfaces.
bdata=extract(body);body_lookup={tuple(sorted(tuple(x) for x in np.round(bdata['world'][f],6))):i for i,f in enumerate(bdata['faces'])};move_faces=set();data={}
for name in ['Eye.L','Eye.R']:
 m=bpy.data.objects[name];d=extract(m);loops,nb=loops_of(d['world'],d['faces']);d['missing']=[]
 for loop in loops[1:]:
  if len(loop)==3:
   key=tuple(sorted(tuple(x) for x in np.round(d['world'][loop],6)));i=body_lookup.get(key)
   if i is not None:
    move_faces.add(i);d['missing'].append(i)
 report['eyes'][name]={'original_vertices':len(d['co']),'original_faces':len(d['faces']),'before_boundary_edges':nb,'before_boundary_loops':[len(v) for v in loops],'transferred_original_triangles':d['missing']};data[name]=d
# Copy exact original face positions, UV and split normals when transferring tiny holes.
for name,d in data.items():
 m=bpy.data.objects[name];inv=m.matrix_world.inverted();co=d['co'].tolist();faces=d['faces'].tolist();uv=d['uv'].tolist();norm=d['norm'].tolist();mats=d['mats'][:]
 for fi in d['missing']:
  bp=body.data.polygons[fi];face=[]
  for vi,li in zip(bp.vertices,bp.loop_indices):
   face.append(len(co));co.append(list(inv@(body.matrix_world@body.data.vertices[vi].co)));uv.append(bdata['uv'][li].tolist());n=m.matrix_world.to_3x3().transposed()@(body.matrix_world.to_3x3().inverted().transposed()@Vector(bdata['norm'][li]));n.normalize();norm.append(list(n))
  faces.append(face);mats.append(bp.material_index)
 d.update(co=np.array(co),faces=np.array(faces),uv=np.array(uv),norm=np.array(norm),mats=mats)
 d['world']=np.array([m.matrix_world@Vector(v) for v in d['co']]);d['loops'],_=loops_of(d['world'],d['faces'])
# Remove transferred faces while retaining body UVs, weights and corner normals.
if move_faces:
 me=body.data;bm=bmesh.new();bm.from_mesh(me);bm.faces.ensure_lookup_table();bm.verts.ensure_lookup_table();tag=bm.faces.layers.int.new('eye_review_original_face')
 for f in bm.faces:f[tag]=f.index
 bmesh.ops.delete(bm,geom=[bm.faces[i] for i in move_faces],context='FACES_ONLY');orig=[f[tag] for f in bm.faces];bm.to_mesh(me);bm.free();me.update();restored=[]
 for p,old in zip(me.polygons,orig):
  oldvs=list(bdata['faces'][old]);oldstart=old*3
  for v in p.vertices:restored.append(bdata['norm'][oldstart+oldvs.index(v)])
 me.normals_split_custom_set(restored);attr=me.attributes.get('eye_review_original_face')
 if attr:me.attributes.remove(attr)
 assert np.max(abs(np.array([v.co[:] for v in me.vertices])-body_coords))==0
 assert [[(g.group,g.weight) for g in v.groups] for v in me.vertices]==body_weights
report['body_transferred_face_count']=len(move_faces)
# White backing material. Exact front texture remains on every existing front face.
white=bpy.data.materials.new('Eye_Back_White');white.use_nodes=True;ns=white.node_tree.nodes;ns.clear();p=ns.new('ShaderNodeBsdfPrincipled');out=ns.new('ShaderNodeOutputMaterial');white.node_tree.links.new(p.outputs['BSDF'],out.inputs['Surface']);p.inputs['Base Color'].default_value=(.82,.835,.85,1);p.inputs['Roughness'].default_value=.28;p.inputs['IOR'].default_value=1.40
centers={}
for name,d in data.items():
 m=bpy.data.objects[name];c=np.array(m.matrix_world.translation);centers[name]=c;world=d['world'];v=world-c;axis=np.mean(v,axis=0);axis/=np.linalg.norm(axis);radius=float(np.median(np.linalg.norm(v,axis=1)));new_co=d['co'].tolist();new_f=d['faces'].tolist();new_uv=d['uv'].tolist();new_norm=d['norm'].tolist();new_mats=d['mats'][:];existing_mats=list(m.data.materials);back_index=len(existing_mats);inv=m.matrix_world.inverted();normal_inv=m.matrix_world.to_3x3().transposed();vn=np.zeros((len(world),3));cnt=np.zeros(len(world))
 for f,norms in zip(d['faces'],d['norm'].reshape(-1,3,3)):
  for vi,n in zip(f,norms):vn[vi]+=n;cnt[vi]+=1
 vn/=np.maximum(cnt[:,None],1);vn/=np.maximum(np.linalg.norm(vn,axis=1)[:,None],1e-10)
 back_flipped=0;back_total=0
 def addface(ids):
  global back_flipped,back_total
  new_f.append(ids);new_mats.append(back_index)
  for vi in ids:
   new_uv.append([0,0]);n=vn[vi] if vi<len(vn) else np.array(new_co[vi]);n=n/max(np.linalg.norm(n),1e-12);new_norm.append(n.tolist())
 for loopi,loop in enumerate(d['loops']):
  if loopi>0:
   # Any non-triangular pinhole is closed locally; main globe loft is separate.
   for i in range(1,len(loop)-1):addface([loop[0],loop[i+1],loop[i]])
   continue
  boundary=world[loop]-c;rr=np.linalg.norm(boundary,axis=1);theta=np.arccos(np.clip(boundary@axis/rr,-1,1));tangent=boundary-(boundary@axis)[:,None]*axis;tangent/=np.linalg.norm(tangent,axis=1)[:,None];prev=loop;steps=24
  for j in range(1,steps):
   t=j/steps;theta_j=theta+(math.pi-theta)*t;blend=min(t/.3,1);blend=blend*blend*(3-2*blend);rad=rr+(radius-rr)*blend;points=c+rad[:,None]*(np.cos(theta_j)[:,None]*axis+np.sin(theta_j)[:,None]*tangent);cur=[]
   for pp in points:cur.append(len(new_co));new_co.append(list(inv@Vector(pp)))
   for i in range(len(loop)):
    k=(i+1)%len(loop);addface([prev[k],prev[i],cur[i]]);addface([prev[k],cur[i],cur[k]])
   prev=cur
  pole=len(new_co);new_co.append(list(inv@Vector(c-axis*radius)))
  for i in range(len(loop)):addface([prev[(i+1)%len(loop)],prev[i],pole])
 old=m.data;me=bpy.data.meshes.new(name+'_ClosedGlobe');me.from_pydata(new_co,[],new_f);me.update();m.data=me
 for mat in existing_mats:me.materials.append(mat)
 me.materials.append(white);uvlayer=me.uv_layers.new(name='UVMap');uvlayer.data.foreach_set('uv',np.array(new_uv,dtype=np.float32).ravel());me.polygons.foreach_set('material_index',np.array(new_mats,dtype=np.int32));me.polygons.foreach_set('use_smooth',np.ones(len(new_f),dtype=bool));me.normals_split_custom_set(new_norm)
 for g in list(m.vertex_groups):m.vertex_groups.remove(g)
 group=m.vertex_groups.new(name=name);group.add(list(range(len(me.vertices))),1.0,'REPLACE')
 for md in list(m.modifiers):m.modifiers.remove(md)
 md=m.modifiers.new('Eye rigid bone','ARMATURE');md.object=a;md.use_deform_preserve_volume=False
 loops,nb=loops_of(np.array([m.matrix_world@v.co for v in me.vertices]),np.array([p.vertices[:] for p in me.polygons]));assert nb==0,(name,'unclosed globe',nb)
 cap_world=np.array([m.matrix_world@v.co for v in me.vertices[:report['eyes'][name]['original_vertices']]]);before=data[name]['world'][:len(cap_world)];assert np.max(abs(cap_world-before))<1e-6
 report['eyes'][name].update({'center_world_m':c.tolist(),'radius_approx_m':radius,'added_back_vertices':len(me.vertices)-len(d['co']),'new_faces':len(me.polygons),'after_boundary_edges':nb,'front_position_error_m':float(np.max(abs(cap_world-before))),'front_uv_error':float(np.max(abs(np.array([x.uv[:] for x in me.uv_layers.active.data])[:len(d['uv'])]-d['uv']))),'front_normal_error':float(np.max(abs(np.array([x.vector[:] for x in me.corner_normals])[:len(d['norm'])]-d['norm'])))})
# Rigid dedicated eye bones beneath the existing head bone.
bpy.ops.object.select_all(action='DESELECT');a.select_set(True);bpy.context.view_layer.objects.active=a;bpy.ops.object.mode_set(mode='EDIT');aw=a.matrix_world.inverted()
for name,c in centers.items():
 b=a.data.edit_bones.get(name) or a.data.edit_bones.new(name);b.head=aw@Vector(c);b.tail=aw@Vector(c+np.array([0,-.045,0]));b.parent=a.data.edit_bones['mixamorig:Head'];b.use_connect=False;b.use_deform=True
bpy.ops.object.mode_set(mode='POSE');a.show_in_front=True;a.data.display_type='STICK';a.data.show_bone_custom_shapes=False
s.tool_settings.transform_pivot_point='INDIVIDUAL_ORIGINS';s.transform_orientation_slots[0].type='GLOBAL';bpy.ops.pose.select_all(action='DESELECT')
for name in centers:a.pose.bones[name].select=True
a.data.bones.active=a.data.bones['Eye.R']
def coords(m):
 bpy.context.view_layer.update();e=m.evaluated_get(bpy.context.evaluated_depsgraph_get());return np.array([e.matrix_world@v.co for v in e.data.vertices])
basebody=coords(body);baseeyes={n:coords(bpy.data.objects[n]) for n in centers};tests=[]
for name in centers:
 pb=a.pose.bones[name];head0=pb.head.copy();base=pb.matrix.copy();pivot=pb.head.copy();pb.matrix=Matrix.Translation(pivot)@Matrix.Rotation(math.radians(25),4,'Z')@Matrix.Translation(-pivot)@base;bpy.context.view_layer.update();other=next(n for n in centers if n!=name);test={'bone':name,'yaw_degrees':25,'eye_motion_m':float(np.linalg.norm(coords(bpy.data.objects[name])-baseeyes[name],axis=1).max()),'other_eye_motion_m':float(np.max(abs(coords(bpy.data.objects[other])-baseeyes[other]))),'body_motion_m':float(np.max(abs(coords(body)-basebody))),'pivot_shift_m':float((pb.head-head0).length*a.scale.x)};assert test['eye_motion_m']>.03 and test['other_eye_motion_m']<1e-6 and test['body_motion_m']<1e-6 and test['pivot_shift_m']<1e-6;tests.append(test);pb.matrix_basis.identity()
report['rotation_tests']=tests;report['source_unchanged']=hashlib.sha256(SRC.read_bytes()).hexdigest()==sha;assert report['source_unchanged'];bpy.context.view_layer.update()
# Comfortable front view, neutral pose, eye bones selected for review.
for screen in bpy.data.screens:
 for area in screen.areas:
  if area.type=='VIEW_3D':
   sp=area.spaces.active;sp.region_3d.view_distance=1.2;sp.region_3d.view_location=(0,-.18,.86);sp.region_3d.view_rotation=Quaternion((1,0,0),math.pi/2);sp.region_3d.view_perspective='ORTHO';sp.show_region_ui=False
bpy.ops.wm.save_as_mainfile(filepath=str(DST),compress=True);(O/'eyeball-shell-validation.json').write_text(json.dumps(report,indent=2));print('CLOSED_EYES_READY',json.dumps(report))
