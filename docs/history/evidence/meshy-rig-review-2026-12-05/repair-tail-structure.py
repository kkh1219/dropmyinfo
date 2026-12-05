import bpy,json,hashlib,numpy as np
from pathlib import Path
from mathutils import Matrix
O=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo/test-results/meshy-rig-review-2026-12-05')
BASE=O/'gecko-manual-05-knee-refine-review.blend'
SRC=Path('/Users/kimkyunghan/Downloads/gecko-manual-07-tail-bones.blend')
OUT=O/'gecko-manual-08-tail-structure-fixed.blend'
assert not OUT.exists(),'Refusing to overwrite existing output'
source_hash=hashlib.sha256(SRC.read_bytes()).hexdigest()
def active_edit(a):
 if bpy.context.mode!='OBJECT':bpy.ops.object.mode_set(mode='OBJECT')
 for o in bpy.context.view_layer.objects:o.select_set(False)
 a.select_set(True);bpy.context.view_layer.objects.active=a;bpy.ops.object.mode_set(mode='EDIT')
def bdata(b):return {'head':list(b.head),'tail':list(b.tail),'roll':b.roll,'parent':b.parent.name if b.parent else None,'connected':b.use_connect,'deform':b.use_deform}
def meshdata(m):
 return {'positions':np.array([v.co[:] for v in m.data.vertices]),'triangles':np.array([p.vertices[:] for p in m.data.polygons]),'uv':np.array([x.uv[:] for x in m.data.uv_layers.active.data]),'normals':np.array([x.vector[:] for x in m.data.corner_normals])}
def weights(m,names):
 w=np.zeros((len(m.data.vertices),len(names)),np.float32);idx={n:i for i,n in enumerate(names)}
 for v in m.data.vertices:
  for g in v.groups:w[v.index,idx[m.vertex_groups[g.group].name]]=g.weight
 return w
def evaluated(m):
 bpy.context.view_layer.update();e=m.evaluated_get(bpy.context.evaluated_depsgraph_get());return np.array([e.matrix_world@v.co for v in e.data.vertices])
bpy.ops.wm.open_mainfile(filepath=str(BASE));a=bpy.data.objects['Armature'];m=bpy.data.objects['char1']
reference=meshdata(m);names=[g.name for g in m.vertex_groups];reference_weights=weights(m,names)
a.data.pose_position='REST';reference_rest=evaluated(m)
active_edit(a);body={b.name:bdata(b) for b in a.data.edit_bones};bpy.ops.object.mode_set(mode='OBJECT')
assert len(body)==24 and 'mixamorig:Head' in body
bpy.ops.wm.open_mainfile(filepath=str(SRC));a=bpy.data.objects['Armature'];m=bpy.data.objects['char1']
assert 'mixamorig:Head' not in a.data.bones and 'Tail.01' in a.data.bones
active_edit(a);tail={f'Tail.{i:02d}':bdata(a.data.edit_bones[f'Tail.{i:02d}']) for i in range(1,10)};bpy.ops.object.mode_set(mode='OBJECT')
failed_state={'missing_head':True,'tail01_parent':a.data.bones['Tail.01'].parent.name,'head_top_parent':a.data.bones['mixamorig:HeadTop_End'].parent.name,'unused_bone':'Bone' in a.data.bones}
# Restore the skin group name separately before renaming the mistaken head bone.
assert m.vertex_groups.get('Tail.01') and not m.vertex_groups.get('mixamorig:Head')
m.vertex_groups['Tail.01'].name='mixamorig:Head'
active_edit(a);ed=a.data.edit_bones
for name in list(body)+list(tail):
 if name in ed:ed[name].use_connect=False
for i in range(2,10):ed[f'Tail.{i:02d}'].parent=None
ed['Tail.01'].name='mixamorig:Head'
if 'Bone' in ed:
 assert not any(g.name=='Bone' for g in m.vertex_groups)
 ed.remove(ed['Bone'])
# Restore every original body bone from the verified pre-tail checkpoint.
for name,d in body.items():
 b=ed[name];b.parent=None;b.head=d['head'];b.tail=d['tail'];b.roll=d['roll'];b.use_deform=d['deform']
for name,d in body.items():
 b=ed[name];b.parent=ed.get(d['parent']) if d['parent'] else None;b.use_connect=d['connected']
# Preserve the user's nine tail placements and rolls, but give them their own hierarchy.
for i in range(1,10):
 name=f'Tail.{i:02d}';d=tail[name];b=ed.get(name) or ed.new(name)
 b.parent=None;b.use_connect=False;b.head=d['head'];b.tail=d['tail'];b.roll=d['roll'];b.use_deform=True
for i in range(1,10):
 b=ed[f'Tail.{i:02d}'];b.parent=ed['mixamorig:Hips'] if i==1 else ed[f'Tail.{i-1:02d}'];b.use_connect=i>1
bpy.ops.object.mode_set(mode='OBJECT')
if a.animation_data:
 a.animation_data.action=None;a.animation_data.use_nla=False
 for t in a.animation_data.nla_tracks:t.mute=True
for p in a.pose.bones:p.matrix_basis.identity()
a.data.pose_position='POSE';a.data.display_type='STICK';a.data.show_bone_custom_shapes=False;a.show_in_front=True
current=meshdata(m);preserved={k:bool(np.array_equal(reference[k],current[k])) for k in reference}
assert all(preserved.values()),preserved
weight_error=float(np.max(abs(reference_weights-weights(m,names))))
assert weight_error==0,weight_error
neutral=evaluated(m);neutral_error=float(np.max(abs(neutral-reference_rest)));assert neutral_error<1e-6,neutral_error
# The actual failure case: rotating Tail.01 must move tail bones only, never the head or its skin.
base_mats={p.name:p.matrix.copy() for p in a.pose.bones}
p=a.pose.bones['Tail.01'];p.matrix=Matrix.Translation(p.head)@Matrix.Rotation(np.deg2rad(10),4,'X')@Matrix.Translation(-p.head)@p.matrix
posed=evaluated(m);body_motion=max(float(np.max(abs(np.array(a.pose.bones[n].matrix)-np.array(base_mats[n])))) for n in body)
tail_tip_move=float(np.linalg.norm(np.array(a.pose.bones['Tail.09'].matrix.translation)-np.array(base_mats['Tail.09'].translation)))*float(a.scale.x)
head_mask=reference_rest[:,2]>.60;head_motion=float(np.max(np.linalg.norm(posed[head_mask]-neutral[head_mask],axis=1)))
assert body_motion<1e-5,(body_motion,head_motion)
assert head_motion<1e-6,head_motion
assert tail_tip_move>.02,tail_tip_move
for p in a.pose.bones:p.matrix_basis.identity()
bpy.context.view_layer.update()
# Check saved rest placement and parent links against the user's latest nine bones.
active_edit(a);placement_error=0
for i in range(1,10):
 name=f'Tail.{i:02d}';b=a.data.edit_bones[name];d=tail[name]
 placement_error=max(placement_error,float(np.max(abs(np.array(b.head)-d['head']))),float(np.max(abs(np.array(b.tail)-d['tail']))))
 assert b.parent.name==('mixamorig:Hips' if i==1 else f'Tail.{i-1:02d}')
assert placement_error<1e-5,placement_error
bpy.ops.object.mode_set(mode='POSE')
bpy.ops.pose.select_all(action='DESELECT')
b=a.data.bones['Tail.01'];a.data.bones.active=b
a.pose.bones['Tail.01'].select=True
for screen in bpy.data.screens:
 for area in screen.areas:
  if area.type=='VIEW_3D':
   space=area.spaces.active;space.shading.type='MATERIAL';rv=space.region_3d
   rv.view_rotation=Matrix.Rotation(np.pi/2,4,'Z').to_quaternion()@Matrix.Rotation(np.pi/2,4,'X').to_quaternion()
   rv.view_location=(.10,0,.60);rv.view_distance=2.4;rv.view_perspective='ORTHO'
  elif area.type=='PROPERTIES':area.spaces.active.context='DATA'
bpy.ops.wm.save_as_mainfile(filepath=str(OUT),compress=True)
assert hashlib.sha256(SRC.read_bytes()).hexdigest()==source_hash
report={'source':str(SRC),'output':str(OUT),'failure_reproduced':failed_state,'body_bones_restored':len(body),'tail_bones':len(tail),'total_bones':len(a.data.bones),'source_preserved_sha256':source_hash,'unchanged_mesh':preserved,'original_body_weight_max_difference':weight_error,'neutral_surface_max_error_m':neutral_error,'tail_placement_max_error_local':placement_error,'tail01_x10_test':{'body_bone_matrix_max_motion':body_motion,'head_skin_max_motion_m':head_motion,'tail09_joint_motion_m':tail_tip_move},'tail_skin_binding':'NOT YET ASSIGNED; tail bone test only','wrinkle_polish':'deferred for grouped review as requested','application_changes':False}
(O/'tail-structure-repair-validation.json').write_text(json.dumps(report,indent=2));print('REPAIRED',json.dumps(report))
