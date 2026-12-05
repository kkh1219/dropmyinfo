import bpy,json,math
from pathlib import Path
root=Path(__file__).resolve().parents[2];path=root/'assets/mascot/work/mascot-articulated.blend'
assert path.exists(),'Articulated work copy does not exist yet'
bpy.ops.wm.open_mainfile(filepath=str(path));rig=bpy.data.objects['Mascot_Rig']
required=['jaw','eye.L','eye.R','arm.L','arm.R','tail.spin','tongue.anchor']
assert all(n in rig.data.bones for n in required)
names=['Mascot_Jaw','Mascot_Eye.L','Mascot_Eye.R','Mascot_Arm.L','Mascot_Arm.R','Mascot_Tail','Mascot_MouthInterior','Mascot_Tongue']
assert all(n in bpy.data.objects for n in names)
meshes=[bpy.data.objects[n]for n in names]+[bpy.data.objects['Mascot_Body']]
for ob in meshes:
 if ob.type!='MESH':continue
 for v in ob.data.vertices:
  assert abs(sum(g.weight for g in v.groups)-1)<.001,(ob.name,v.index)
  assert all(math.isfinite(n)for n in v.co)
assert min(v.co.x for v in bpy.data.objects['Mascot_Arm.L'].data.vertices)>0.01
assert max(v.co.x for v in bpy.data.objects['Mascot_Arm.R'].data.vertices)<-.01
rig.animation_data_clear()
for b in rig.pose.bones:b.rotation_mode='XYZ';b.rotation_euler=(0,0,0)
bpy.context.view_layer.update()
def coords(ob):
 e=ob.evaluated_get(bpy.context.evaluated_depsgraph_get());m=e.to_mesh();p=[e.matrix_world@v.co for v in m.vertices];e.to_mesh_clear();return p
base={ob.name:coords(ob)for ob in meshes}
checks={}
for bn,on in [('jaw','Mascot_Jaw'),('eye.L','Mascot_Eye.L'),('arm.L','Mascot_Arm.L'),('tail.spin','Mascot_Tail')]:
 for b in rig.pose.bones:b.rotation_euler=(0,0,0)
 rig.pose.bones[bn].rotation_euler.x=.25;bpy.context.view_layer.update();posed=coords(bpy.data.objects[on]);movement=max((a-b).length for a,b in zip(base[on],posed));assert movement>.005,(bn,movement)
 body=coords(bpy.data.objects['Mascot_Body']);drift=max((a-b).length for a,b in zip(base['Mascot_Body'],body));assert drift<1e-5,(bn,'body stretch',drift)
 checks[bn]={'movement':movement,'unrelated_body_drift':drift}
(root/'test-results/mascot-motion-2026-12-05/articulation-validation.json').write_text(json.dumps(checks,indent=2));print(json.dumps(checks))
# The fast tongue must extend its own geometry without pulling the body/feet.
for b in rig.pose.bones:b.rotation_euler=(0,0,0);b.scale=(1,1,1)
rig.pose.bones['jaw'].rotation_euler.x=.34
rig.pose.bones['tongue.extend'].scale.y=19
bpy.context.view_layer.update();posed=coords(bpy.data.objects['Mascot_Tongue'])
movement=max((a-b).length for a,b in zip(base['Mascot_Tongue'],posed));assert movement>.7,movement
assert max((a-b).length for a,b in zip(base['Mascot_Body'],coords(bpy.data.objects['Mascot_Body'])))<1e-5
checks['tongue']={'extension_movement':movement,'unrelated_body_drift':0}
for b in rig.pose.bones:b.rotation_euler=(0,0,0);b.scale=(1,1,1)
for angle in [0,math.pi/2,math.pi,math.pi*1.5,math.tau]:
 rig.pose.bones['tail.spin'].rotation_euler.y=angle;bpy.context.view_layer.update()
 assert max((a-b).length for a,b in zip(base['Mascot_Body'],coords(bpy.data.objects['Mascot_Body'])))<1e-5
checks['full_tail_spin']={'sampled_angles':5,'unrelated_body_drift':0}
(root/'test-results/mascot-motion-2026-12-05/articulation-validation.json').write_text(json.dumps(checks,indent=2))
print(json.dumps(checks))
