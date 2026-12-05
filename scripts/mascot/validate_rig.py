"""Run in Blender against our working copy. Never opens or changes the source."""
import bpy,json,math,sys
from pathlib import Path
from mathutils import Vector
root=Path(__file__).resolve().parents[2]
path=root/'assets/mascot/work/mascot-rig.blend'
assert path.exists(), 'Rigged work file has not been created yet'
bpy.ops.wm.open_mainfile(filepath=str(path))
rig=bpy.data.objects.get('Mascot_Rig');body=bpy.data.objects.get('Mascot_Body')
assert rig and rig.type=='ARMATURE'
assert body and body.type=='MESH'
required={'root','body','neck','head','tail.01','tail.02','tail.03','tail.04','tail.05','tail.06'}
assert required <= set(rig.data.bones.keys())
assert len(body.data.polygons)<=45000
assert any(m.type=='ARMATURE' and m.object==rig for m in body.modifiers)
for vertex in body.data.vertices:
 total=sum(g.weight for g in vertex.groups)
 assert abs(total-1)<.001, (vertex.index,total)
 assert all(math.isfinite(v) for v in vertex.co)
# An actual evaluated pose must move the head while leaving planted feet fixed.
for bone in rig.pose.bones:bone.rotation_mode='XYZ';bone.rotation_euler=(0,0,0)
rig.animation_data_clear();bpy.context.view_layer.update()
def evaluated_positions():
 deps=bpy.context.evaluated_depsgraph_get();evaluated=body.evaluated_get(deps);mesh=evaluated.to_mesh();p=[body.matrix_world@v.co for v in mesh.vertices];evaluated.to_mesh_clear();return p
rest=evaluated_positions();rig.pose.bones['head'].rotation_euler.y=.15;bpy.context.view_layer.update();posed=evaluated_positions()
head=[(a-b).length for a,b in zip(rest,posed)if a.z>1.4];feet=[(a-b).length for a,b in zip(rest,posed)if a.z<.1]
assert max(head)>.02 and max(feet)<.0001,(max(head),max(feet))
rig.pose.bones['head'].rotation_euler=(0,0,0);rig.pose.bones['tail.01'].rotation_euler.y=.25;bpy.context.view_layer.update();posed=evaluated_positions()
tail=[(a-b).length for a,b in zip(rest,posed)if a.y>.45];assert max(tail)>.04
result={'required_bones_present':True,'all_vertices_normalized':True,'finite_geometry':True,'triangles':sum(len(p.vertices)-2 for p in body.data.polygons),'head_motion':max(head),'planted_foot_drift':max(feet),'tail_motion':max(tail),'source_sha256':rig.get('source_sha256'),'scope':'body/head/neck/tail deformation; face/arm articulation not certified'}
(root/'test-results/mascot-2026-12-05/rig-validation.json').write_text(json.dumps(result,indent=2));print(json.dumps(result))
