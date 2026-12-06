"""Render reviewed combinations and flight tail spin with identical lighting."""
import sys
from pathlib import Path
import bpy
import json
sys.path.insert(0,str(Path(__file__).resolve().parent))
from fullbody_common import OUT,SOURCE,DEST,apply_case,setup_render,camera_view
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
label=args[0] if args else 'after'
bpy.ops.wm.open_mainfile(filepath=str(SOURCE if label=='before' else DEST))
scene,camera=setup_render()
if 'video' in args:
    a=bpy.data.objects['Armature'];a.animation_data.action=bpy.data.actions['Tail_Propeller_Flight']
    camera_view(camera,back=True,flight=True)
    scene.frame_start,scene.frame_end,scene.frame_step,scene.render.fps=1,171,2,15
    scene.render.resolution_x,scene.render.resolution_y=640,600;scene.cycles.samples=8
    scene.render.image_settings.media_type='VIDEO';scene.render.image_settings.file_format='FFMPEG'
    scene.render.image_settings.color_mode='RGB';scene.render.ffmpeg.format='MPEG4';scene.render.ffmpeg.codec='H264'
    scene.render.ffmpeg.constant_rate_factor='MEDIUM';scene.render.ffmpeg.ffmpeg_preset='GOOD'
    scene.render.filepath=str(OUT/'flight-preview.mp4');bpy.ops.render.render(animation=True)
    clip=bpy.data.movieclips.load(scene.render.filepath)
    (OUT/'video.json').write_text(json.dumps({'path':scene.render.filepath,'frames':clip.frame_duration,'size':list(clip.size),'fps':15,'source_fps':30,'source_frame_step':2,'actual_speed':True},indent=2))
    raise SystemExit(0)
for name in args[1:] or ['neutral','wave-left','wave-right','combined','tail-left','tail-curl','spin-90','spin-180','spin-270']:
    apply_case(name);camera_view(camera,back=name.startswith('tail-') or name.startswith('spin-'),flight=name.startswith('spin-'))
    scene.render.filepath=str(OUT/(label+'-'+name+'.png'));bpy.ops.render.render(write_still=True)
