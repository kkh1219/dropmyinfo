import bpy,json,math,numpy as np
from pathlib import Path
from mathutils import Vector
R=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo');O=R/'test-results/meshy-rig-review-2026-12-05'
bpy.ops.wm.open_mainfile(filepath=str(O/'inspection.blend'))
scene=bpy.context.scene;arm=bpy.data.objects['Armature'];mesh=bpy.data.objects['char1'];ad=arm.animation_data
ad.use_nla=False;ad.action=None
for t in ad.nla_tracks:t.mute=True
for b in arm.pose.bones:b.matrix_basis.identity()
arm.data.pose_position='REST'
for ob in list(scene.objects):
 if ob.type=='MESH' and ob!=mesh:ob.hide_render=True
bpy.context.view_layer.update()
def coordinates():
 e=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get());m=e.to_mesh();c=np.empty(len(m.vertices)*3,np.float32);m.vertices.foreach_get('co',c);c=c.reshape(-1,3);w=np.array(e.matrix_world);result=c@w[:3,:3].T+w[:3,3];e.to_mesh_clear();return result
rest=coordinates();lo=rest.min(axis=0);hi=rest.max(axis=0);h=hi[2]-lo[2];center=(lo+hi)/2
report={'rest_bounds':[lo.tolist(),hi.tolist()],'height':float(h),'poses':[],'region_weights':{}}
# Report controlling bones for the head and the tail. Tail mask is geometrical,
# and will be described as an approximate review region, not exact segmentation.
groups={g.index:g.name for g in mesh.vertex_groups}
for name,mask in [('head',rest[:,2]>lo[2]+h*.56),('tail_approx',(rest[:,1]>np.quantile(rest[:,1],.92))&(rest[:,2]<lo[2]+h*.60))]:
 totals={};count=int(mask.sum())
 for i in np.flatnonzero(mask):
  for g in mesh.data.vertices[int(i)].groups:totals[groups[g.group]]=totals.get(groups[g.group],0)+g.weight/count
 report['region_weights'][name]={'vertices':count,'mean_weights':sorted(totals.items(),key=lambda x:-x[1])[:10]}
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=16;scene.render.resolution_x=640;scene.render.resolution_y=640;scene.render.resolution_percentage=100;scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG'
scene.world=bpy.data.worlds.new('Review world');scene.world.color=(.25,.25,.25)
def area(name,pos,power,size):
 data=bpy.data.lights.new(name,'AREA');data.energy=power;data.shape='DISK';data.size=size;ob=bpy.data.objects.new(name,data);scene.collection.objects.link(ob);ob.location=pos;ob.rotation_euler=(Vector(center)-ob.location).to_track_quat('-Z','Y').to_euler()
area('Key',center+np.array([-2*h,-3*h,3*h]),350,3*h)
area('Fill',center+np.array([3*h,-h,1.5*h]),200,3*h)
area('Rim',center+np.array([h,2*h,2*h]),300,2*h)
camd=bpy.data.cameras.new('Review camera');cam=bpy.data.objects.new('Review camera',camd);scene.collection.objects.link(cam);scene.camera=cam;camd.type='ORTHO';camd.ortho_scale=h*1.55
cam.location=center+np.array([h*.7,-h*5,h*.65]);cam.rotation_euler=(Vector(center)-cam.location).to_track_quat('-Z','Y').to_euler()
def render(name):
 c=coordinates();span=c.max(axis=0)-c.min(axis=0);report['poses'].append({'name':name,'bounds':[c.min(axis=0).tolist(),c.max(axis=0).tolist()],'span_over_rest_height':(span/h).tolist(),'max_vertex_displacement_over_height':float(np.linalg.norm(c-rest,axis=1).max()/h)})
 scene.render.filepath=str(O/(name+'.png'));bpy.ops.render.render(write_still=True)
render('rest')
arm.data.pose_position='POSE'
for name,frames in [('Walking',[0,6,12,18]),('Running',[0,4,8,12])]:
 a=bpy.data.actions[name];ad.action=a;ad.action_slot=a.slots[0]
 for f in frames:
  scene.frame_set(f);bpy.context.view_layer.update();render(name.lower()+'-'+str(f))
ad.action=None;arm.data.pose_position='REST';bpy.context.view_layer.update()
(O/'render-inspection.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report))
