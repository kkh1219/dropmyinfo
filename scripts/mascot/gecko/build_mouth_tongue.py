import bpy,numpy as np,math,json,hashlib
from pathlib import Path
from collections import deque
from mathutils import Vector,Matrix,Quaternion
O=Path(__file__).resolve().parents[3]/'test-results/gecko-mouth-review';O.mkdir(parents=True,exist_ok=True);SRC=Path(__file__).resolve().parents[3]/'assets/mascot/checkpoints/gecko-14-round-iris.blend';DST=O/'gecko-manual-15-mouth-tongue-review.blend';sha=hashlib.sha256(SRC.read_bytes()).hexdigest();bpy.ops.wm.open_mainfile(filepath=str(SRC));s=bpy.context.scene;a=bpy.data.objects['Armature'];m=bpy.data.objects['char1'];a.hide_set(False)
if bpy.context.mode!='OBJECT':bpy.ops.object.mode_set(mode='OBJECT')
for pb in a.pose.bones:pb.matrix_basis.identity()
bpy.context.view_layer.update();me=m.data;co=np.array([v.co[:] for v in me.vertices]);world=np.array([m.matrix_world@v.co for v in me.vertices]);faces=np.array([p.vertices[:] for p in me.polygons]);uv=np.array([v.uv[:] for v in me.uv_layers.active.data]);norm=np.array([v.vector[:] for v in me.corner_normals]);materials=list(me.materials);matidx=[p.material_index for p in me.polygons];weights=[{g.group:g.weight for g in v.groups} for v in me.vertices];names=[g.name for g in m.vertex_groups];q=np.load(str(O/'gecko-mouth-path.npz'));u=q['unique'];inv=q['inverse'];uf=q['faces'];path=q['path'];p=u[path];pathset=set(path.tolist());cut={tuple(sorted((int(x),int(y)))) for x,y in zip(path[:-1],path[1:])};edgefaces={};vf={int(v):set() for v in path}
for fi,face in enumerate(uf):
 for v in face:
  if int(v) in vf:vf[int(v)].add(fi)
 for x,y in zip(face,np.roll(face,-1)):edgefaces.setdefault(tuple(sorted((int(x),int(y)))),[]).append(fi)
tangent=np.gradient(p,axis=0);tangent/=np.linalg.norm(tangent,axis=1)[:,None];bnorm=np.cross(q['normals'][path],tangent);bnorm/=np.linalg.norm(bnorm,axis=1)[:,None];bnorm[bnorm[:,2]<0]*=-1;centers=u[uf].mean(1);lowerfan={};upperfan={};lowernear=set();uppernear=set()
for j,v in enumerate(path):
 v=int(v)
 if j in [0,len(path)-1]:lowerfan[v]=set();upperfan[v]=vf[v];continue
 fs=vf[v];seed=min(fs,key=lambda fi:float((centers[fi]-p[j])@bnorm[j]));todo=[seed];low={seed}
 while todo:
  fi=todo.pop()
  for z in uf[fi]:
   z=int(z)
   if z==v:continue
   key=tuple(sorted((v,z)))
   if key in cut:continue
   for nb in edgefaces[key]:
    if nb in fs and nb not in low:low.add(nb);todo.append(nb)
 assert 0<len(low)<len(fs),(j,'lip fan was not split')
 lowerfan[v]=low;upperfan[v]=fs-low
 for fi in low:lowernear.update(int(z) for z in uf[fi] if z not in pathset)
 for fi in fs-low:uppernear.update(int(z) for z in uf[fi] if z not in pathset)
def smooth(x):x=np.clip(x,0,1);return x*x*(3-2*x)
# Skin field follows the actual curved lip side and fades into the cheeks and neck.
jaw=np.zeros(len(world));eligible=np.where((abs(world[:,0])<.30)&(world[:,1]<-.195)&(world[:,2]>.585)&(world[:,2]<.795))[0];nearest=np.zeros(len(world),int)
for ids in np.array_split(eligible,max(1,len(eligible)//3000)):
 if len(ids):nearest[ids]=np.argmin(np.sum((world[ids,None,:]-p[None,:,:])**2,axis=2),axis=1)
side=np.sum((world[eligible]-p[nearest[eligible]])*bnorm[nearest[eligible]],axis=1)<0
for k,vi in enumerate(eligible):
 ui=int(inv[vi])
 if ui in lowernear and ui not in uppernear:side[k]=True
 if ui in uppernear and ui not in lowernear:side[k]=False
jaw[eligible]=side*smooth((.284-abs(world[eligible,0]))/.072)*smooth((-world[eligible,1]-.195)/.14)*smooth((world[eligible,2]-.59)/.075)
# Remove isolated classification islands at folded parts of the crease.
adj=[set() for _ in range(len(u))]
for face in uf:
 for x,y in zip(face,np.roll(face,-1)):adj[int(x)].add(int(y));adj[int(y)].add(int(x))
ujaw=np.zeros(len(u));np.maximum.at(ujaw,inv,jaw)
fixed_islands=[i for i in np.flatnonzero(ujaw>0) if i not in pathset and adj[i] and all(ujaw[z]<1e-8 for z in adj[i])]
for i in fixed_islands:jaw[inv==i]=0
# Each side of the slit gets its own coincident edge; all existing loop UVs remain intact.
newco=co.tolist();newweights=[w.copy() for w in weights];newjaw=jaw.tolist();dup={};newfaces=faces.copy();upper=[];lower=[];cornerfactor=smooth((.284-abs(p[:,0]))/.072)
for j,v in enumerate(path):
 v=int(v);raw=np.where(inv==v)[0]
 for vi in raw:newjaw[int(vi)]=0.
 topids=[];lowids=[]
 for fi in vf[v]:
  for k,vi in enumerate(faces[fi]):
   if inv[vi]!=v:continue
   if fi in lowerfan[v]:
    if int(vi) not in dup:dup[int(vi)]=len(newco);newco.append(co[vi].tolist());newweights.append(weights[vi].copy());newjaw.append(float(cornerfactor[j]))
    newfaces[fi,k]=dup[int(vi)];lowids.append(dup[int(vi)])
   else:topids.append(int(vi))
 upper.append(topids[0] if topids else int(raw[0]));lower.append(lowids[0] if lowids else upper[-1])
new=bpy.data.meshes.new('Gecko_Surface_Curved_Mouth');new.from_pydata(newco,[],newfaces.tolist());new.update();m.data=new
for mat in materials:new.materials.append(mat)
layer=new.uv_layers.new(name='UVMap');layer.data.foreach_set('uv',uv.astype(np.float32).ravel());new.polygons.foreach_set('material_index',np.array(matidx,np.int32));new.polygons.foreach_set('use_smooth',np.ones(len(new.polygons),bool));new.normals_split_custom_set(norm)
for groupname in names:
 if m.vertex_groups.get(groupname) is None:m.vertex_groups.new(name=groupname)
gjaw=m.vertex_groups.get('Jaw') or m.vertex_groups.new(name='Jaw');jidx=gjaw.index
for vi,(w,jw) in enumerate(zip(newweights,newjaw)):
 for gi,value in w.items():
  value*=1-jw
  if value>1e-8:m.vertex_groups[gi].add([vi],value,'REPLACE')
 if jw>1e-8:gjaw.add([vi],jw,'REPLACE')
def named_weights(index):
 out={m.vertex_groups[g].name:w*(1-newjaw[index]) for g,w in newweights[index].items() if w*(1-newjaw[index])>1e-8}
 if newjaw[index]>1e-8:out['Jaw']=newjaw[index]
 return out
def mixweights(wa,wb,t):return {k:wa.get(k,0)*(1-t)+wb.get(k,0)*t for k in wa.keys()|wb.keys() if wa.get(k,0)*(1-t)+wb.get(k,0)*t>1e-8}
def mat(name,color,rough=.4):
 ma=bpy.data.materials.new(name);ma.use_nodes=True;nodes=ma.node_tree.nodes;nodes.clear();bs=nodes.new('ShaderNodeBsdfPrincipled');out=nodes.new('ShaderNodeOutputMaterial');ma.node_tree.links.new(bs.outputs['BSDF'],out.inputs['Surface']);bs.inputs['Base Color'].default_value=(*color,1);bs.inputs['Roughness'].default_value=rough;return ma
lining=mat('Mouth dark rose interior',(.085,.012,.021),.5);tonguemat=mat('Tongue warm pink',(.58,.105,.16),.24)
def mesh_obj(name,vs,fs,ws,ma):
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(vs,[],fs);mesh.update();ob=bpy.data.objects.new(name,mesh);s.collection.objects.link(ob);mesh.materials.append(ma)
 for f in mesh.polygons:f.use_smooth=True
 ob.parent=a;ob.matrix_world=Matrix.Identity(4)
 for key in sorted(set(k for w in ws for k in w)):
  group=ob.vertex_groups.new(name=key)
  for i,w in enumerate(ws):
   if w.get(key,0)>1e-8:group.add([i],w[key],'REPLACE')
 md=ob.modifiers.new('Armature','ARMATURE');md.object=a;md.use_deform_preserve_volume=False;return ob
# Oral roof/floor/side/back lining is attached to the exact two lip edges.
vs=[];fs=[];ws=[];grids=[];N=len(p);depths=np.linspace(0,1,9)
for bottom in [False,True]:
 grid=[]
 for dep in depths:
  row=[]
  for j,pt in enumerate(p):
   xx=pt[0]*(1-.25*dep);yy=pt[1]*(1-dep)+(-.205)*dep;centerfade=smooth((.284-abs(pt[0]))/.072);backz=.738 if not bottom else .682;zz=pt[2]*(1-dep)+backz*dep+(1 if not bottom else -1)*.025*math.sin(math.pi*dep)*centerfade;row.append(len(vs));vs.append([xx,yy,zz]);edgeweights=named_weights(lower[j] if bottom else upper[j]);dest={'Jaw':float(centerfade),'mixamorig:Head':float(1-centerfade)} if bottom else {'mixamorig:Head':1.};ws.append(mixweights(edgeweights,dest,float(smooth(dep))))
  grid.append(row)
 for k in range(len(depths)-1):
  for j in range(N-1):
   a0,b0,c0,d0=grid[k][j],grid[k][j+1],grid[k+1][j+1],grid[k+1][j];fs.append([a0,b0,c0,d0] if bottom else [d0,c0,b0,a0])
 grids.append(grid)
top,bottom=grids
for k in range(len(depths)-1):
 for j in [0,N-1]:fs.append([top[k][j],bottom[k][j],bottom[k+1][j],top[k+1][j]])
for j in range(N-1):fs.append([top[-1][j],top[-1][j+1],bottom[-1][j+1],bottom[-1][j]])
interior=mesh_obj('Mouth.Interior',vs,fs,ws,lining)
# A hidden root, a longitudinal stretch segment, and a bulb that does not inherit stretching.
tvs=[];tfs=[];tws=[];rings=[];K=32
spec=[]
for y in np.linspace(-.305,-.35,5,endpoint=False):spec.append((y,.008,'Tongue.Root'))
for y in np.linspace(-.35,-.42,15,endpoint=False):spec.append((y,.008+.002*(abs(y+.35)/.07),'Tongue.Stretch'))
for t in np.linspace(0,1,13,endpoint=False):spec.append((-.42-.035*t,.010+.008*math.sin(math.pi*t),'Tongue.Tip'))
for yy,rr,bone in spec:
 ring=[]
 for j in range(K):
  ang=2*math.pi*j/K;ring.append(len(tvs));tvs.append([rr*math.cos(ang),yy,.705+rr*math.sin(ang)]);tws.append({bone:1.})
 rings.append(ring)
for k in range(len(rings)-1):
 for j in range(K):jj=(j+1)%K;tfs.append([rings[k][j],rings[k][jj],rings[k+1][jj],rings[k+1][j]])
start=len(tvs);tvs.append([0,-.305,.705]);tws.append({'Tongue.Root':1.});end=len(tvs);tvs.append([0,-.456,.705]);tws.append({'Tongue.Tip':1.})
for j in range(K):jj=(j+1)%K;tfs.append([start,rings[0][jj],rings[0][j]]);tfs.append([end,rings[-1][j],rings[-1][jj]])
tongue=mesh_obj('Tongue',tvs,tfs,tws,tonguemat)
# New controls are independent children of the approved original head rig.
bpy.ops.object.select_all(action='DESELECT');a.select_set(True);bpy.context.view_layer.objects.active=a;bpy.ops.object.mode_set(mode='EDIT');aw=a.matrix_world.inverted()
def bone(name,head,tail,parent,inherit='FULL'):
 b=a.data.edit_bones.new(name);b.head=aw@Vector(head);b.tail=aw@Vector(tail);b.parent=a.data.edit_bones[parent];b.use_connect=False;b.inherit_scale=inherit;return b
bone('Jaw',(0,-.205,.695),(0,-.415,.695),'mixamorig:Head');bone('Tongue.Root',(0,-.305,.705),(0,-.35,.705),'mixamorig:Head');bone('Tongue.Stretch',(0,-.35,.705),(0,-.42,.705),'Tongue.Root');bone('Tongue.Tip',(0,-.42,.705),(0,-.456,.705),'Tongue.Stretch','NONE');bpy.ops.object.mode_set(mode='POSE')
for name in ['Jaw','Tongue.Root','Tongue.Stretch','Tongue.Tip']:a.pose.bones[name].rotation_mode='XYZ'
a.show_in_front=True;a.data.display_type='STICK';a.data.show_bone_custom_shapes=False
bpy.context.view_layer.update()
def evaluated(ob):
 bpy.context.view_layer.update();e=ob.evaluated_get(bpy.context.evaluated_depsgraph_get());return np.array([e.matrix_world@v.co for v in e.data.vertices])
rest=evaluated(m);neutral_error=float(np.max(abs(rest[:len(world)]-world)));assert neutral_error<2e-6
bodybase=rest.copy();eyebase={n:evaluated(bpy.data.objects[n]) for n in ['Eye.L','Eye.R']};jawpb=a.pose.bones['Jaw'];jawpb.rotation_euler.x=math.radians(-20);opened=evaluated(m);gap=np.linalg.norm(opened[lower]-opened[upper],axis=1);outside=(world[:,2]>.795)|(world[:,2]<.57)|(world[:,1]>.0);outsideerror=float(np.max(abs(opened[:len(world)][outside]-bodybase[:len(world)][outside])));assert gap.max()>.06 and outsideerror<1e-6
mid=len(path)//2;assert opened[lower[mid],2]<opened[upper[mid],2]-.06, 'jaw must open downward'
tri=np.array(newfaces);rest_lengths=np.max(np.linalg.norm(rest[tri]-rest[np.roll(tri,1,axis=1)],axis=2),axis=1);open_lengths=np.max(np.linalg.norm(opened[tri]-opened[np.roll(tri,1,axis=1)],axis=2),axis=1);cent=rest[tri].mean(1);assert not np.any((rest_lengths<.03)&(open_lengths>.055)&(cent[:,1]<-.35)&(cent[:,2]>.68)), 'no long narrow facial spikes'
for n,baseline in eyebase.items():assert np.max(abs(evaluated(bpy.data.objects[n])-baseline))<1e-6
short=evaluated(tongue);tipids=[i for i,w in enumerate(tws) if 'Tongue.Tip' in w];shorttip=short[tipids].ptp(0) if hasattr(short,'ptp') else np.ptp(short[tipids],axis=0);a.pose.bones['Tongue.Stretch'].scale.y=12;extended=evaluated(tongue);longtip=np.ptp(extended[tipids],axis=0);tip_error=float(np.max(abs(shorttip-longtip)));assert tip_error<2e-6
assert extended[:,1].min()<-.9 and np.max(abs(evaluated(m)-opened))<1e-6
report={'source':str(SRC),'source_sha256':sha,'output':str(DST),'original_body_vertices':len(world),'new_lip_edge_vertices':len(newco)-len(world),'lip_path_vertices':len(path),'lip_endpoints':p[[0,-1]].tolist(),'neutral_original_surface_error_m':neutral_error,'jaw_open_degrees_tested':-20,'lip_gap_max_m':float(gap.max()),'unrelated_body_motion_m':outsideerror,'tongue_max_forward_y_m':float(extended[:,1].min()),'tongue_tip_dimension_error_m':tip_error,'added_bones':['Jaw','Tongue.Root','Tongue.Stretch','Tongue.Tip'],'isolated_weight_islands_fixed':len(fixed_islands),'mouth_curve_preserved':True,'screen_changes':False,'responsive_regression':'N/A: Blender asset review only.'}
# Timeline preview: open, launch, retract and close. Existing eye/tail controls have no added keys.
a.pose.bones['Tongue.Stretch'].scale=(1,1,1);jawpb.rotation_euler=(0,0,0)
a.animation_data_create();action=bpy.data.actions.new('Review_Mouth_Tongue');a.animation_data.action=action
for frame,angle,stretch in [(1,0,1),(10,-20,1),(18,-20,1),(20,-20,12),(23,-20,1),(32,-20,1),(42,0,1),(48,0,1)]:
 jawpb.rotation_euler.x=math.radians(angle);jawpb.keyframe_insert(data_path='rotation_euler',frame=frame,group='Jaw');pb=a.pose.bones['Tongue.Stretch'];pb.scale.y=stretch;pb.keyframe_insert(data_path='scale',frame=frame,group='Tongue.Stretch')
s.render.fps=30;s.frame_start=1;s.frame_end=48;s.frame_set(1);bpy.ops.pose.select_all(action='DESELECT');jawpb.select=True;a.data.bones.active=a.data.bones['Jaw'];s.tool_settings.transform_pivot_point='INDIVIDUAL_ORIGINS';s.transform_orientation_slots[0].type='GLOBAL'
for screen in bpy.data.screens:
 for area in screen.areas:
  if area.type=='VIEW_3D':sp=area.spaces.active;sp.region_3d.view_distance=1.3;sp.region_3d.view_location=(0,-.20,.80);sp.region_3d.view_rotation=Quaternion((1,0,0),math.pi/2);sp.region_3d.view_perspective='ORTHO';sp.show_region_ui=False
np.savez_compressed(str(O/'mouth15-validation-reference.npz'),original_world=world,upper=np.array(upper),lower=np.array(lower),path=p)
bpy.ops.wm.save_as_mainfile(filepath=str(DST),compress=True);assert hashlib.sha256(SRC.read_bytes()).hexdigest()==sha;report['source_unchanged']=True;(O/'mouth-tongue-validation.json').write_text(json.dumps(report,indent=2));print('MOUTH_TONGUE_READY',json.dumps(report))
