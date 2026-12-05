import bpy,json,hashlib,numpy as np,math
from pathlib import Path
from mathutils import Matrix,Vector
O=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo/test-results/meshy-rig-review-2026-12-05')
SRC=O/'gecko-manual-08-tail-structure-fixed.blend';OUT=O/'gecko-manual-09-tail-skin-review.blend'
assert not OUT.exists(),'Refusing overwrite'
source_hash=hashlib.sha256(SRC.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(SRC));s=bpy.context.scene;a=bpy.data.objects['Armature'];m=bpy.data.objects['char1']
if bpy.context.mode!='OBJECT':bpy.ops.object.mode_set(mode='OBJECT')
a.data.pose_position='POSE'
for p in a.pose.bones:p.matrix_basis.identity()
def coordinates():
 bpy.context.view_layer.update();e=m.evaluated_get(bpy.context.evaluated_depsgraph_get());return np.array([e.matrix_world@v.co for v in e.data.vertices])
def reset():
 for p in a.pose.bones:p.matrix_basis.identity()
 bpy.context.view_layer.update()
def rotate(name,degrees,axis='X'):
 p=a.pose.bones[name];p.matrix=Matrix.Translation(p.head)@Matrix.Rotation(math.radians(degrees),4,axis)@Matrix.Translation(-p.head)@p.matrix
 bpy.context.view_layer.update()
rest=coordinates();local=np.array([v.co[:] for v in m.data.vertices]);uv=np.array([x.uv[:] for x in m.data.uv_layers.active.data]);normals=np.array([x.vector[:] for x in m.data.corner_normals]);faces=np.array([p.vertices[:] for p in m.data.polygons])
head_mask=rest[:,2]>.6;body_mask=rest[:,1]<=0;far_tail=(rest[:,1]>.15)&(rest[:,2]<.58)
rotate('Tail.01',10);unbound=float(np.linalg.norm(coordinates()[far_tail]-rest[far_tail],axis=1).max());assert unbound<1e-6
reset()
old_names=[g.name for g in m.vertex_groups];old=np.zeros((len(local),len(old_names)))
for v in m.data.vertices:
 for g in v.groups:old[v.index,g.group]=g.weight
points=np.array([a.matrix_world@a.data.bones[f'Tail.{i:02d}'].head_local for i in range(1,10)]+[a.matrix_world@a.data.bones['Tail.09'].tail_local])
segments=np.diff(points,axis=0);lengths=np.linalg.norm(segments,axis=1);arc=np.r_[0,np.cumsum(lengths)];centers=(arc[:-1]+arc[1:])*.5
# Work on shared positions, keeping the actual UV/normal splits intact.
u,inv,count=np.unique(np.round(rest,7),axis=0,return_inverse=True,return_counts=True)
best=np.full(len(u),np.inf);along=np.zeros(len(u))
for i,(start,vec,L) in enumerate(zip(points[:-1],segments,lengths)):
 t=np.clip((u-start)@vec/(L*L),0,1);dist=np.linalg.norm(u-(start+t[:,None]*vec),axis=1);take=dist<best;best[take]=dist[take];along[take]=arc[i]+t[take]*L
smooth=lambda x:(lambda t:t*t*(3-2*t))(np.clip(x,0,1))
radius=np.interp(along,arc,[.18,.15,.14,.12,.10,.075,.06,.055,.05,.045])
radial=smooth((radius*1.3-best)/(radius*.45))
beta=smooth(u[:,1]/.14)*(1-smooth((u[:,2]-.58)/.04))
beta[(u[:,1]>=.14)&(u[:,2]<.58)]=1
beta[u[:,2]>=.60]=0;beta[beta<1e-5]=0;beta[beta>1-1e-5]=1
width=np.maximum(lengths*.80,.035)
tw=np.exp(-.5*((along[:,None]-centers[None,:])/width[None,:])**2);tw/=tw.sum(1)[:,None]
root_mix=smooth((u[:,1]-.14)/.06);tw*=root_mix[:,None];tw[:,0]+=1-root_mix
expanded_beta=beta[inv];mask=expanded_beta>0;ids=np.flatnonzero(mask)
new=np.zeros((len(local),len(old_names)+9));new[:,:len(old_names)]=old*(1-expanded_beta[:,None]);new[:,len(old_names):]=tw[inv]*expanded_beta[:,None]
# Keep at most four influences in newly bound tail regions for standard web skinning.
chunk=new[mask].copy();order=np.argsort(chunk,axis=1);np.put_along_axis(chunk,order[:,:-4],0,axis=1);chunk/=chunk.sum(1)[:,None];new[mask]=chunk
assert np.array_equal(new[body_mask,:len(old_names)],old[body_mask])
assert np.array_equal(new[head_mask,:len(old_names)],old[head_mask])
for i in range(1,10):assert not m.vertex_groups.get(f'Tail.{i:02d}');m.vertex_groups.new(name=f'Tail.{i:02d}')
for group in m.vertex_groups:
 group.remove(ids.tolist())
 for idx in ids:
  value=float(new[idx,group.index])
  if value>1e-8:group.add([int(idx)],value,'REPLACE')
neutral=coordinates();neutral_error=float(np.max(abs(neutral-rest)));assert neutral_error<1e-6
assert np.array_equal(local,np.array([v.co[:] for v in m.data.vertices]))
assert np.array_equal(uv,np.array([x.uv[:] for x in m.data.uv_layers.active.data]))
assert np.array_equal(normals,np.array([x.vector[:] for x in m.data.corner_normals]))
assert np.array_equal(faces,np.array([p.vertices[:] for p in m.data.polygons]))
checks=[]
for bone,angle in [('Tail.01',10),('Tail.04',8),('Tail.07',10)]:
 reset();rotate(bone,angle);posed=coordinates();motion=np.linalg.norm(posed-neutral,axis=1)
 case={'bone':bone,'global_x_degrees':angle,'tail_max_motion_m':float(motion[far_tail].max()),'head_max_motion_m':float(motion[head_mask].max()),'front_body_max_motion_m':float(motion[body_mask].max())}
 assert case['tail_max_motion_m']>.005,case
 assert case['head_max_motion_m']<1e-6 and case['front_body_max_motion_m']<1e-6,case
 checks.append(case)
# Independent head control must leave the far tail fixed.
reset();rotate('mixamorig:Head',15,'Z');head_case=coordinates();head_tail_motion=float(np.max(np.linalg.norm(head_case[far_tail]-neutral[far_tail],axis=1)));assert head_tail_motion<1e-6
reset()
# Verify equal weights at coincident surface positions after float storage.
stored=np.zeros_like(new)
for v in m.data.vertices:
 for g in v.groups:stored[v.index,g.group]=g.weight
mx=np.full((len(u),stored.shape[1]),-np.inf);mn=np.full_like(mx,np.inf);np.maximum.at(mx,inv,stored);np.minimum.at(mn,inv,stored);seam_mismatches=int(((mx-mn).max(1)>1e-5).sum());assert seam_mismatches==0
for ob in bpy.context.view_layer.objects:ob.select_set(False)
a.select_set(True);bpy.context.view_layer.objects.active=a;bpy.ops.object.mode_set(mode='POSE');bpy.ops.pose.select_all(action='DESELECT');a.data.bones.active=a.data.bones['Tail.01'];a.pose.bones['Tail.01'].select=True
bpy.ops.wm.save_as_mainfile(filepath=str(OUT),compress=True)
assert hashlib.sha256(SRC.read_bytes()).hexdigest()==source_hash
report={'source':str(SRC),'output':str(OUT),'unbound_failure_tail_motion_m':unbound,'newly_bound_vertices':len(ids),'original_mesh_positions_faces_uv_normals_unchanged':True,'neutral_surface_max_error_m':neutral_error,'body_and_head_weights_preserved':True,'seam_weight_mismatches':seam_mismatches,'max_influences_in_new_tail':int((stored[mask]>1e-7).sum(1).max()),'pose_tests':checks,'head_z15_far_tail_motion_m':head_tail_motion,'source_sha256_preserved':source_hash,'remaining':'visual motion review, full rotation animation, facial controls and grouped wrinkle polish; no app integration'}
(O/'tail-skin-binding-validation.json').write_text(json.dumps(report,indent=2));print('BOUND',json.dumps(report))
# Render three fixed-view comparisons without saving cameras or lights into the working file.
s.render.engine='CYCLES';s.cycles.samples=16;s.cycles.device='CPU';s.render.resolution_x=768;s.render.resolution_y=768;s.render.resolution_percentage=100;s.render.film_transparent=False;s.render.image_settings.file_format='PNG'
s.world=bpy.data.worlds.new('Tail review world');s.world.color=(.16,.16,.16)
target=Vector((.08,.03,.60))
for name,pos,power,size in [('Key',(2,-2,3),250,2.5),('Fill',(2,2,1.5),180,2)]:
 d=bpy.data.lights.new(name,'AREA');d.energy=power;d.size=size;o=bpy.data.objects.new(name,d);s.collection.objects.link(o);o.location=pos;o.rotation_euler=(target-o.location).to_track_quat('-Z','Y').to_euler()
d=bpy.data.cameras.new('Tail review camera');c=bpy.data.objects.new('Tail review camera',d);s.collection.objects.link(c);c.location=(3,.03,.75);c.rotation_euler=(target-c.location).to_track_quat('-Z','Y').to_euler();d.type='ORTHO';d.ortho_scale=1.65;s.camera=c
for name,bone,angle in [('neutral',None,0),('root10','Tail.01',10),('middle8','Tail.04',8),('tip10','Tail.07',10)]:
 reset()
 if bone:rotate(bone,angle)
 s.render.filepath=str(O/f'tail-skin-{name}.png');bpy.ops.render.render(write_still=True)
