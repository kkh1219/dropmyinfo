"""Add a horizontal axis and closed tail socket, retaining the original outer skin."""
import sys,json,hashlib
from pathlib import Path
import bpy,numpy as np
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).resolve().parent))
from fullbody_common import OUT,SOURCE,DEST,reset,weights
from separate_spin_tail import separate_tail
OUT.mkdir(parents=True,exist_ok=True)
sha=hashlib.sha256(SOURCE.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
for action in bpy.data.actions:action.use_fake_user=True
a=reset()
if bpy.context.mode!='OBJECT':bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.select_all(action='DESELECT');a.hide_set(False);a.select_set(True);bpy.context.view_layer.objects.active=a
original={b.name:np.array(b.matrix_local) for b in a.data.bones}
bpy.ops.object.mode_set(mode='EDIT');bones=a.data.edit_bones
root=bones['Tail.01'];spin=bones.new('Tail.Spin')
spin.head=root.head.copy();spin.tail=spin.head+Vector((0,10,0));spin.roll=0
spin.parent=bones['mixamorig:Hips'];spin.use_deform=False;root.use_connect=False;root.parent=spin
bpy.ops.object.mode_set(mode='OBJECT')
a.pose.bones['Tail.Spin'].rotation_mode='XYZ'
socket=separate_tail(a)
rest_error=max(float(np.max(abs(np.array(a.data.bones[n].matrix_local)-m))) for n,m in original.items())
print('REST_BONE_ROUNDTRIP_LOCAL',rest_error)
assert rest_error*float(a.scale.x)<1e-6
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            rv=area.spaces.active.region_3d;rv.view_rotation=Vector((.9,-2,.3)).to_track_quat('Z','Y')
            rv.view_location=(.03,.03,.70);rv.view_distance=2.8;rv.view_perspective='ORTHO'
bpy.ops.wm.save_as_mainfile(filepath=str(DEST),compress=True)
assert hashlib.sha256(SOURCE.read_bytes()).hexdigest()==sha
(OUT/'build.json').write_text(json.dumps({'source':str(SOURCE),'source_sha256':sha,'output':str(DEST),'added_control':'Tail.Spin','closed_tail_socket':socket,'axis':'horizontal armature Y, at the existing Tail.01 pivot','old_rest_bones_roundtrip_error_local':rest_error,'old_rest_bones_preserved_within_1um':True,'original_outer_surface_retained_except_split_triangles':True,'weights_rebound_in_attachment':True,'web_integration':False},indent=2))
