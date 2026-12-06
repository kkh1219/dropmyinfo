"""Show the fixed attachment and circular sway at actual playback speed."""
import sys,json,math
from pathlib import Path
import bpy
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).resolve().parent))
from tail_orbit import OUT,DEST,REJECTED,smooth
from fullbody_common import setup_render
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
before='before' in args
bpy.ops.wm.open_mainfile(filepath=str(REJECTED if before else DEST))
a=bpy.data.objects['Armature'];a.animation_data.action=bpy.data.actions['Tail_Propeller_Flight' if before else 'Tail_Circular_Sway']
scene,camera=setup_render();camera.location=(3,.7,1.25)
camera.rotation_euler=(Vector((.12,.10,.78))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.ortho_scale=1.25
scene.cycles.samples=20;scene.render.resolution_x,scene.render.resolution_y=1000,850
if 'video' in args:
    scene.frame_start,scene.frame_end,scene.frame_step,scene.render.fps=1,171,1,30
    scene.render.resolution_x,scene.render.resolution_y=700,600;scene.cycles.samples=8
    scene.render.image_settings.media_type='VIDEO';scene.render.image_settings.file_format='FFMPEG'
    scene.render.image_settings.color_mode='RGB';scene.render.ffmpeg.format='MPEG4';scene.render.ffmpeg.codec='H264'
    scene.render.ffmpeg.constant_rate_factor='MEDIUM';scene.render.ffmpeg.ffmpeg_preset='GOOD'
    scene.render.filepath=str(OUT/'connected-tail-orbit.mp4');bpy.ops.render.render(animation=True)
    clip=bpy.data.movieclips.load(scene.render.filepath)
    (OUT/'video.json').write_text(json.dumps({'frames':clip.frame_duration,'size':list(clip.size),'fps':30,'actual_speed':True,'path':scene.render.filepath},indent=2))
else:
    frames=[('neutral',1),('opposite',86)] if before else [('neutral',1),('orbit-0',31),('orbit-180',86)]
    if not before:
        for label,phase in [('orbit-90',math.pi/2),('orbit-270',3*math.pi/2)]:
            target=phase/(6*math.pi);lo,hi=0.,1.
            for _ in range(40):
                mid=(lo+hi)/2
                if smooth(mid)<target:lo=mid
                else:hi=mid
            frames.append((label,31+110*(lo+hi)/2))
    for label,frame in frames:
        scene.frame_set(int(frame),subframe=frame%1)
        scene.render.filepath=str(OUT/(('before-' if before else 'after-')+label+'.png'));bpy.ops.render.render(write_still=True)
