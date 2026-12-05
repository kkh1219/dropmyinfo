import bpy
from pathlib import Path
from mathutils import Vector
O=Path(__file__).resolve().parents[3]/'test-results/gecko-mouth-review'
bpy.ops.wm.open_mainfile(filepath=str(O/'gecko-manual-15-mouth-tongue-review.blend'))
s=bpy.context.scene;a=bpy.data.objects['Armature'];a.hide_set(True)
s.world=bpy.data.worlds.new('Review World');s.world.color=(.25,.25,.25)
target=Vector((0,-.34,.82));d=bpy.data.cameras.new('Review Camera');cam=bpy.data.objects.new('Review Camera',d);s.collection.objects.link(cam);d.type='ORTHO';s.camera=cam
for loc,power,size in [((-2,-3,3),300,3),((2,-2,1),150,2)]:
 ld=bpy.data.lights.new('Review Light','AREA');ld.energy=power;ld.size=size;l=bpy.data.objects.new('Review Light',ld);s.collection.objects.link(l);l.location=loc;l.rotation_euler=(target-l.location).to_track_quat('-Z','Y').to_euler()
s.render.engine='CYCLES';s.cycles.samples=24;s.render.resolution_x=1100;s.render.resolution_y=850;s.render.resolution_percentage=100
for label,frame,loc,focus,scale in [('closed-front',1,(0,-3,.87),(0,-.34,.84),.90),('open-front',10,(0,-3,.82),(0,-.34,.81),.90),('open-oblique',10,(1,-2,.88),(0,-.34,.79),.90),('tongue-side',20,(3,-1,.92),(0,-.67,.74),1.4)]:
 s.frame_set(frame);target=Vector(focus);cam.location=loc;cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();d.ortho_scale=scale;s.render.filepath=str(O/('mouth-tongue-'+label+'.png'));bpy.ops.render.render(write_still=True)
