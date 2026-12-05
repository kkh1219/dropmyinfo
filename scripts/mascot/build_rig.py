"""Create a local, reversible head/body/tail rig from the preserved mascot source.
This foundation deliberately leaves fused arms and facial articulation uncertified.
Run using Blender --background --factory-startup --python-exit-code 1 --python ...
"""
import bpy, math, json, hashlib
from pathlib import Path
from mathutils import Vector
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'assets/mascot/work';EXPORT=ROOT/'assets/mascot/export';REPORT=ROOT/'test-results/mascot-2026-12-05'
OUT.mkdir(parents=True,exist_ok=True);EXPORT.mkdir(parents=True,exist_ok=True)
SOURCE=ROOT/'assets/mascot/source/mascot-original.glb'
sha=hashlib.sha256(SOURCE.read_bytes()).hexdigest()
assert sha=='17f499b8268786fac67ef584fb43a384921b4b6547d890bd1fef345f401e2eba'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(SOURCE))
body=next(o for o in bpy.context.scene.objects if o.type=='MESH');body.name='Mascot_Body'
bpy.context.view_layer.objects.active=body;body.select_set(True)
bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
coords=np.empty(len(body.data.vertices)*3,np.float32);body.data.vertices.foreach_get('co',coords);coords=coords.reshape(-1,3)
zmin=float(coords[:,2].min());scale=2/float(np.ptp(coords[:,2]));coords[:,2]-=zmin;coords*=scale
body.data.vertices.foreach_set('co',coords.ravel());body.data.update()
modifier=body.modifiers.new('Web geometry optimization','DECIMATE');modifier.ratio=30000/len(body.data.polygons);modifier.use_collapse_triangulate=True
bpy.ops.object.modifier_apply(modifier=modifier.name)
for face in body.data.polygons:face.use_smooth=True
# Preserve the input externally; the work copy uses a smaller embedded color image.
for image in list(bpy.data.images):
 if image.size[0]>1024 or image.size[1]>1024:
  image.scale(1024,1024);image.filepath_raw=str(EXPORT/'mascot-color.jpg');image.file_format='JPEG';image.save()
  small=bpy.data.images.load(str(EXPORT/'mascot-color.jpg'),check_existing=False);small.pack()
  for material in bpy.data.materials:
   if material.use_nodes:
    for node in material.node_tree.nodes:
     if node.type=='TEX_IMAGE' and node.image==image:node.image=small
  bpy.data.images.remove(image)
armature=bpy.data.armatures.new('Mascot_Skeleton');rig=bpy.data.objects.new('Mascot_Rig',armature);bpy.context.collection.objects.link(rig)
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);bpy.context.view_layer.objects.active=rig
bpy.ops.object.mode_set(mode='EDIT')
def bone(name,head,tail,parent=None):
 b=armature.edit_bones.new(name);b.head=head;b.tail=tail
 if parent:b.parent=armature.edit_bones[parent]
 return b
bone('root',(0,-.25,0),(0,-.25,.25))
bone('body',(0,-.25,.25),(0,-.38,.84),'root')
bone('neck',(0,-.38,.84),(0,-.46,1.12),'body')
bone('head',(0,-.46,1.12),(0,-.46,1.78),'neck')
tail_points=[(0,.04,.30),(.05,.36,.30),(.09,.70,.34),(.10,.98,.53),(.10,.99,.80),(.10,.83,.90),(.10,.76,.78)]
for i in range(6):bone(f'tail.{i+1:02}',tail_points[i],tail_points[i+1],'root' if i==0 else f'tail.{i:02}')
bpy.ops.object.mode_set(mode='OBJECT')
rig.show_in_front=True;armature.display_type='STICK'
body.parent=rig;mod=body.modifiers.new('Mascot deformation','ARMATURE');mod.object=rig;mod.use_deform_preserve_volume=True
names=[b.name for b in armature.bones];groups={n:body.vertex_groups.new(name=n)for n in names}
def smooth(a,b,x):
 t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
coords=np.array([v.co[:] for v in body.data.vertices]);z=coords[:,2];y=coords[:,1]
h=smooth(1.0,1.30,z);n=smooth(.82,1.04,z)*(1-h);bod=smooth(.16,.45,z)*(1-h-n);root=1-h-n-bod
weights=np.zeros((len(coords),len(names)));idx={n:i for i,n in enumerate(names)}
weights[:,idx['head']]=h;weights[:,idx['neck']]=n;weights[:,idx['body']]=bod;weights[:,idx['root']]=root
mask=smooth(.04,.31,y)*(1-smooth(.90,1.04,z))
weights*=1-mask[:,None]
dist=[]
for a,b in zip(tail_points,tail_points[1:]):
 a=np.array(a);b=np.array(b);d=b-a;t=np.clip(((coords-a)@d)/(d@d),0,1);closest=a+t[:,None]*d;dist.append(np.linalg.norm(coords-closest,axis=1))
dist=np.array(dist).T;nearest=np.argsort(dist,axis=1)[:,:2];selected=np.take_along_axis(dist,nearest,axis=1);scores=np.exp(-selected**2/.045);scores/=scores.sum(axis=1,keepdims=True)
for i in range(len(coords)):
 for j in range(2):weights[i,idx[f'tail.{nearest[i,j]+1:02}']]+=mask[i]*scores[i,j]
weights[weights<.001]=0;weights/=weights.sum(axis=1,keepdims=True)
for name,column in idx.items():
 for i in np.flatnonzero(weights[:,column]):groups[name].add([int(i)],float(weights[i,column]),'REPLACE')
rig['source_sha256']=sha;rig['rig_stage']='Foundation: head/neck/body/tail only';rig['known_limitations']='Fused arms remain fixed; eye/jaw/tongue articulation not yet prepared. Tail spinning is not certified.'
rig['recommended_head_degrees']=15.;rig['recommended_tail_degrees']=20.
# Small demonstration clips are generated here; no hand-authored timing is required.
rig.animation_data_create()
def reset():
 for p in rig.pose.bones:p.rotation_mode='XYZ';p.rotation_euler=(0,0,0);p.location=(0,0,0);p.scale=(1,1,1)
def action(name,poses):
 reset();a=bpy.data.actions.new(name);a.use_fake_user=True;rig.animation_data.action=a
 for frame,changes in poses:
  reset()
  for bone_name,rotation in changes.items():rig.pose.bones[bone_name].rotation_euler=rotation
  for bone_name in {'body','neck','head','tail.01','tail.02','tail.03','tail.04','tail.05','tail.06'}:rig.pose.bones[bone_name].keyframe_insert(data_path='rotation_euler',frame=frame,group=bone_name)
 return a
idle=action('Idle_Breathe',[(1,{}),(25,{'body':(.014,0,0),'neck':(-.010,0,0)}),(49,{})])
look=action('Look_Test',[(1,{}),(21,{'head':(0,0,-.18)}),(41,{'head':(0,0,.18)}),(61,{})])
wag=action('Tail_Test',[(1,{}),(16,{'tail.01':(0,.22,0),'tail.02':(0,.10,0)}),(31,{'tail.01':(0,-.22,0),'tail.02':(0,-.10,0)}),(46,{})])
rig.animation_data.action=idle;reset()
scene=bpy.context.scene;scene.frame_start=1;scene.frame_end=49;scene.render.fps=24;scene.frame_set(1)
# Save a usable, packed working file with the rig selected and material preview.
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);body.select_set(True);bpy.context.view_layer.objects.active=rig
for screen in bpy.data.screens:
 for area in screen.areas:
  if area.type=='VIEW_3D':
   area.spaces.active.shading.type='MATERIAL';area.spaces.active.region_3d.view_distance=3.8;area.spaces.active.region_3d.view_location=(0,-.2,1)
# Export the rest skin for procedural web control; animation samples stay in .blend.
rig.animation_data.action=None;reset();bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=str(EXPORT/'mascot-rig.glb'),export_format='GLB',use_selection=True,export_animations=False,export_skins=True,export_extras=True)
rig.animation_data.action=idle;scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'mascot-rig.blend'),compress=True)
report={'blender':bpy.app.version_string,'source_sha256':sha,'vertices':len(body.data.vertices),'triangles':sum(len(p.vertices)-2 for p in body.data.polygons),'bones':names,'actions':['Idle_Breathe','Look_Test','Tail_Test'],'export_bytes':(EXPORT/'mascot-rig.glb').stat().st_size,'scope':'Head/neck/body/tail foundation. Facial articulation and fused-arm separation pending.'}
(REPORT/'rig-build.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))
