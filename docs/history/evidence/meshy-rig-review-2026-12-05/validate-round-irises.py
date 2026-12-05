import bpy,numpy as np,math,json,hashlib
from pathlib import Path
from mathutils import Matrix
O=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo/test-results/meshy-rig-review-2026-12-05');F=O/'gecko-manual-14-round-iris-review.blend';bpy.ops.wm.open_mainfile(filepath=str(F));a=bpy.data.objects['Armature'];body=bpy.data.objects['char1'];s=bpy.context.scene
for p in a.pose.bones:p.matrix_basis.identity()
def coords(o):
 bpy.context.view_layer.update();e=o.evaluated_get(bpy.context.evaluated_depsgraph_get());return np.array([e.matrix_world@v.co for v in e.data.vertices])
basebody=coords(body);names=['Eye.L','Eye.R'];base={n:coords(bpy.data.objects[n]) for n in names};checks=[]
for n in names:
 me=bpy.data.objects[n].data;counts=np.zeros(len(me.edges),int)
 for p in me.polygons:
  for li in p.loop_indices:counts[me.loops[li].edge_index]+=1
 assert np.all(counts==2),(n,'nonmanifold')
 for axis,deg in [('Z',25),('Z',-25),('X',15),('X',-15)]:
  pb=a.pose.bones[n];pb.matrix_basis.identity();bpy.context.view_layer.update();matrix=pb.matrix.copy();pivot=pb.head.copy();pb.matrix=Matrix.Translation(pivot)@Matrix.Rotation(math.radians(deg),4,axis)@Matrix.Translation(-pivot)@matrix;bpy.context.view_layer.update();other=next(k for k in names if k!=n);q=coords(bpy.data.objects[n]);expected=(a.matrix_world@Matrix.Translation(pivot)@Matrix.Rotation(math.radians(deg),4,axis)@Matrix.Translation(-pivot)@a.matrix_world.inverted());pred=np.array([expected@bpy.data.objects[n].matrix_world@v.co for v in me.vertices]);check={'eye':n,'axis':axis,'degrees':deg,'eye_motion_m':float(np.linalg.norm(q-base[n],axis=1).max()),'other_eye_motion_m':float(np.max(abs(coords(bpy.data.objects[other])-base[other]))),'body_motion_m':float(np.max(abs(coords(body)-basebody))),'rigid_rotation_error_m':float(np.max(abs(q-pred)))};print('ROT_CHECK',check);assert check['other_eye_motion_m']<1e-6 and check['body_motion_m']<1e-6 and check['rigid_rotation_error_m']<1e-6;checks.append(check);pb.matrix_basis.identity()
# Test both selected eye bones using the same native rotate operator the user will use.
bpy.ops.pose.select_all(action='DESELECT')
for n in names:a.pose.bones[n].select=True
a.data.bones.active=a.data.bones['Eye.R'];area=next(x for x in bpy.context.window.screen.areas if x.type=='VIEW_3D');region=next(x for x in area.regions if x.type=='WINDOW')
with bpy.context.temp_override(window=bpy.context.window,area=area,region=region):bpy.ops.transform.rotate(value=math.radians(25),orient_axis='Z',orient_type='GLOBAL',constraint_axis=(False,False,True))
operator_motion={n:float(np.linalg.norm(coords(bpy.data.objects[n])-base[n],axis=1).max()) for n in names};assert min(operator_motion.values())>.04
for n in names:a.pose.bones[n].matrix_basis.identity()
head=a.pose.bones['mixamorig:Head'];old=head.matrix.copy();p=head.head.copy();head.matrix=Matrix.Translation(p)@Matrix.Rotation(math.radians(20),4,'Z')@Matrix.Translation(-p)@old;bpy.context.view_layer.update();delta=a.matrix_world@head.matrix@old.inverted()@a.matrix_world.inverted();errors={}
for n in names:
 expected=np.array([delta@__import__('mathutils').Vector(v) for v in base[n]]);errors[n]=float(np.max(abs(coords(bpy.data.objects[n])-expected)));assert errors[n]<1e-6
head.matrix_basis.identity();bpy.context.view_layer.update();assert all(np.max(abs(coords(bpy.data.objects[n])-base[n]))<1e-6 for n in names)
r=json.loads((O/'round-iris-restoration-validation.json').read_text());r.update({'rotation_tests':checks,'native_both_eye_rotation_motion_m':operator_motion,'head_follow_max_error_m':errors,'all_globe_edges_manifold':True,'source12_sha256':hashlib.sha256(Path('/Users/kimkyunghan/Downloads/gecko-manual-12-eyeball-centers.blend').read_bytes()).hexdigest(),'manual_object_origins_preserved':{n:list(bpy.data.objects[n].matrix_world.translation) for n in names}});(O/'round-iris-restoration-validation.json').write_text(json.dumps(r,indent=2));print('SPHERE_EYE_VALIDATION',json.dumps(r))
