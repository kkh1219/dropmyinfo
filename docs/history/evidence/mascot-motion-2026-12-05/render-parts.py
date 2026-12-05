import bpy,math
from pathlib import Path
R=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo');out=R/'test-results/mascot-motion-2026-12-05'
bpy.ops.wm.open_mainfile(filepath=str(R/'assets/mascot/work/mascot-articulated.blend'));scene=bpy.context.scene;rig=bpy.data.objects['Mascot_Rig'];rig.animation_data_clear()
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=16;scene.render.resolution_x=600;scene.render.resolution_y=600;scene.render.resolution_percentage=100;scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG';scene.camera.data.ortho_scale=2.55
poses={'rest':{},'jaw':{'jaw':(.38,0,0)},'eyes':{'eye.L':(0,0,.06),'eye.R':(0,0,.06)},'arms':{'arm.L':(.15,0,-.2),'arm.R':(-.15,0,.2)},'spin':{'tail.spin':(0,math.pi/2,0)},'tongue':{'jaw':(.34,0,0)}}
for name,changes in poses.items():
 for b in rig.pose.bones:b.rotation_mode='XYZ';b.rotation_euler=(0,0,0);b.scale=(1,1,1)
 for n,r in changes.items():rig.pose.bones[n].rotation_euler=r
 if name=='tongue':rig.pose.bones['tongue.extend'].scale.y=19
 bpy.context.view_layer.update();scene.render.filepath=str(out/f'parts-{name}.png');bpy.ops.render.render(write_still=True)
