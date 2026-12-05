import bpy
from pathlib import Path
root=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo');path=root/'assets/mascot/work/mascot-rig.blend'
bpy.ops.wm.open_mainfile(filepath=str(path));rig=bpy.data.objects['Mascot_Rig'];rig.data.display_type='STICK';cam=bpy.data.objects.get('Preview_Camera')
for obj in bpy.context.scene.objects:
 if obj.type in {'CAMERA','LIGHT'}:obj.hide_set(True)
 obj.select_set(False)
rig.select_set(True);bpy.context.view_layer.objects.active=rig
for screen in bpy.data.screens:
 for area in screen.areas:
  if area.type=='VIEW_3D':
   space=area.spaces.active;space.shading.type='MATERIAL';space.region_3d.view_distance=3.5;space.region_3d.view_location=(0,-.2,1);space.region_3d.view_perspective='ORTHO'
   if cam:space.region_3d.view_rotation=cam.rotation_euler.to_quaternion()
bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)
