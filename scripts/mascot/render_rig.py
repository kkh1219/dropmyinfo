import bpy,math
from pathlib import Path
from mathutils import Vector
root=Path(__file__).resolve().parents[2];out=root/'test-results/mascot-2026-12-05'
bpy.ops.wm.open_mainfile(filepath=str(root/'assets/mascot/work/mascot-rig.blend'))
scene=bpy.context.scene;rig=bpy.data.objects['Mascot_Rig'];action=rig.animation_data.action;rig.animation_data.action=None
for b in rig.pose.bones:b.rotation_mode='XYZ';b.rotation_euler=(0,0,0)
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=16;scene.render.resolution_x=600;scene.render.resolution_y=600;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.film_transparent=True
scene.world=bpy.data.worlds.new('Preview_World');scene.world.use_nodes=True;scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.75,.8,.85,1);scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.45
cam_data=bpy.data.cameras.new('Preview_Camera');cam=bpy.data.objects.new('Preview_Camera',cam_data);scene.collection.objects.link(cam);cam.location=(2.5,-6,2.2);target=Vector((0,-.15,1.0));cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();cam_data.type='ORTHO';cam_data.ortho_scale=2.7;scene.camera=cam
for name,position,energy,size in [('Preview_Key',(-3,-4,6),450,5),('Preview_Fill',(3,-1,4),250,4)]:
 d=bpy.data.lights.new(name,'AREA');d.energy=energy;d.shape='DISK';d.size=size;o=bpy.data.objects.new(name,d);scene.collection.objects.link(o);o.location=position;o.rotation_euler=(target-o.location).to_track_quat('-Z','Y').to_euler()
for name,bone,angle in [('rest',None,0),('head','head',.18),('tail','tail.01',.3)]:
 for b in rig.pose.bones:b.rotation_euler=(0,0,0)
 if bone:rig.pose.bones[bone].rotation_euler.y=angle
 bpy.context.view_layer.update();scene.render.filepath=str(out/f'blender-{name}.png');bpy.ops.render.render(write_still=True)
for b in rig.pose.bones:b.rotation_euler=(0,0,0)
rig.animation_data.action=action;scene.frame_set(1)
bpy.context.view_layer.objects.active=rig
# Keep the useful camera and lighting in the work file. No source overwrite.
bpy.ops.wm.save_as_mainfile(filepath=str(root/'assets/mascot/work/mascot-rig.blend'),compress=True)
