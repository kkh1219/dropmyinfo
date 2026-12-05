import bpy,json,numpy as np, math
from pathlib import Path
from mathutils import Vector, Matrix
O=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo/test-results/meshy-rig-review-2026-12-05')
bpy.ops.wm.open_mainfile(filepath=str(O/'gecko-manual-04-shared-weights-review.blend'))
s=bpy.context.scene;a=bpy.data.objects['Armature'];m=bpy.data.objects['char1'];a.data.pose_position='REST';bpy.context.view_layer.update()
e=m.evaluated_get(bpy.context.evaluated_depsgraph_get());rest=np.array([e.matrix_world@v.co for v in e.data.vertices]);basecoords=np.array([v.co[:] for v in m.data.vertices])
names=[g.name for g in m.vertex_groups];w=np.zeros((len(m.data.vertices),len(names)))
for v in m.data.vertices:
 for g in v.groups:w[v.index,g.group]=g.weight
# Smooth on a virtual shared surface while preserving actual mesh/UV/normal splits.
u,inv,cnt=np.unique(np.round(rest,7),axis=0,return_inverse=True,return_counts=True)
uw=np.zeros((len(u),len(names)));np.add.at(uw,inv,w);uw/=cnt[:,None]
edges=np.empty(len(m.data.edges)*2,np.int32);m.data.edges.foreach_get('vertices',edges);edges=inv[edges.reshape(-1,2)];edges=np.sort(edges,axis=1);edges=np.unique(edges,axis=0);edges=edges[edges[:,0]!=edges[:,1]]
src=np.concatenate([edges[:,0],edges[:,1]]);dst=np.concatenate([edges[:,1],edges[:,0]]);degree=np.bincount(src,minlength=len(u))
center=np.array([.1143,-.0826,.1658]);radii=np.array([.100,.065,.110]);rho=np.linalg.norm((u-center)/radii,axis=1)
alpha=np.clip((1.15-rho)/.45,0,1);alpha=alpha*alpha*(3-2*alpha)
uc=uw.copy();gi=names.index('mixamorig:LeftLeg')
field=uw[:,gi].copy()
for iteration in range(160):
 mean=np.bincount(src,weights=field[dst],minlength=len(u))/np.maximum(degree,1)
 field += .45*alpha*(mean-field)
# Redistribute the remaining influence proportionally; edit only the moving bone's field.
scale=(1-field)/np.maximum(1-uw[:,gi],1e-12);uc*=scale[:,None];uc[:,gi]=field
candidate=uc[inv];mask=alpha[inv]>0
# Keep the existing total weight at each vertex, and limit edits to the local patch.
candidate[~mask]=w[~mask];candidate/=np.maximum(candidate.sum(1)[:,None],1e-20)
report={'local_vertices':int(mask.sum()),'max_weight_change':float(abs(candidate-w).max()),'geometry_changed':False,'source':str(O/'gecko-manual-04-shared-weights-review.blend'),'preview_only':True}
for group in m.vertex_groups:
 ids=np.flatnonzero(mask)
 for i in ids:
  value=float(candidate[i,group.index])
  if value>1e-8:group.add([int(i)],value,'REPLACE')
  else:group.remove([int(i)])
a.data.pose_position='POSE';bpy.context.view_layer.update();pb=a.pose.bones['mixamorig:LeftLeg'];pb.matrix=Matrix.Translation(pb.head)@Matrix.Rotation(math.radians(15),4,'X')@Matrix.Translation(-pb.head)@pb.matrix;bpy.context.view_layer.update()
# Save a separate candidate, before adding review cameras/lights.
copy=O/'gecko-manual-05-knee-refine-review.blend'
if copy.exists():raise RuntimeError('Refusing overwrite')
for screen in bpy.data.screens:
 for area_ in screen.areas:
  if area_.type=='VIEW_3D':
   rv=area_.spaces.active.region_3d;rv.view_rotation=Vector((-.2,-2.5,1.25)).to_track_quat('-Z','Y');rv.view_location=(.10,-.08,.20);rv.view_distance=.9;rv.view_perspective='ORTHO'
bpy.ops.wm.save_as_mainfile(filepath=str(copy),compress=True)
s.render.engine='CYCLES';s.cycles.samples=24;s.cycles.device='CPU';s.render.resolution_x=900;s.render.resolution_y=700;s.render.resolution_percentage=100;s.render.film_transparent=False;s.render.image_settings.file_format='PNG'
s.world=bpy.data.worlds.new('Weight review world');s.world.color=(.12,.12,.12)
target=Vector((.125,-.08,.18))
def area(name,pos,power,size):
 d=bpy.data.lights.new(name,'AREA');d.energy=power;d.size=size;o=bpy.data.objects.new(name,d);s.collection.objects.link(o);o.location=pos;o.rotation_euler=(target-o.location).to_track_quat('-Z','Y').to_euler()
area('Grazing key',(-.8,1.2,.9),80,.7);area('Soft fill',(.8,1,.4),20,1)
d=bpy.data.cameras.new('Local review');c=bpy.data.objects.new('Local review',d);s.collection.objects.link(c);c.location=target+Vector((.2,2.5,-1.25));c.rotation_euler=(target-c.location).to_track_quat('-Z','Y').to_euler();d.type='ORTHO';d.ortho_scale=.33;s.camera=c
for state,weights in [('04-60',w),('05-60',candidate)]:
 for group in m.vertex_groups:
  for i in np.flatnonzero(mask):
   value=float(weights[i,group.index])
   if value>1e-8:group.add([int(i)],value,'REPLACE')
   else:group.remove([int(i)])
 bpy.context.view_layer.update();s.render.filepath=str(O/f'knee-{state}-close.png');bpy.ops.render.render(write_still=True)
(O/'knee60-weight-candidate-review.json').write_text(json.dumps(report,indent=2));print('LOCAL_REVIEW',json.dumps(report))
