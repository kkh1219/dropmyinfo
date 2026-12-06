"""Render identical views of approved source and reimported GLB, not a UI rollout."""
import sys,json
from pathlib import Path
import bpy
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).resolve().parent))
from web_common import SOURCE,GLB,OUT
from fullbody_common import setup_render

def use_imported_clip(name):
    for o in bpy.data.objects:
        ids=[o]
        if o.type=='MESH' and o.data.shape_keys:ids.append(o.data.shape_keys)
        for item in ids:
            if item.animation_data:
                item.animation_data.action=None
                for track in item.animation_data.nla_tracks:track.mute=track.name!=name

views=[('neutral',1,(1.8,-3,1.6),(.02,-.1,.9),1.25),
       ('tongue',401,(1.8,-3,1.6),(.02,-.1,.9),1.25),
       ('tail',267,(3,.7,1.25),(.12,.1,.78),1.25),
       ('wave',16,(1.8,-3,1.6),(.02,0,.7),1.7)]
for label in ['source','web']:
    if label=='source':
        bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
        a=bpy.data.objects['Armature'];a.animation_data.action=bpy.data.actions['Review_Fullbody_And_Connected_Tail']
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps=30
        bpy.ops.import_scene.gltf(filepath=str(GLB));use_imported_clip('Fullbody_Review')
    s,c=setup_render();s.render.fps=30;s.cycles.samples=16
    s.render.resolution_x,s.render.resolution_y=800,720
    for name,f,location,focus,scale in views:
        s.frame_set(f);c.location=location;c.rotation_euler=(Vector(focus)-c.location).to_track_quat('-Z','Y').to_euler();c.data.ortho_scale=scale
        s.render.image_settings.file_format='PNG';s.render.filepath=str(OUT/f'{label}-{name}.png')
        bpy.ops.render.render(write_still=True)
    if label=='web' and '--video' in sys.argv:
        use_imported_clip('Mouth_Tongue')
        c.location=(1.8,-3,1.6);c.rotation_euler=(Vector((.02,-.1,.9))-c.location).to_track_quat('-Z','Y').to_euler();c.data.ortho_scale=1.25
        s.frame_start,s.frame_end=1,48;s.render.resolution_x,s.render.resolution_y=600,540;s.cycles.samples=8
        s.render.image_settings.media_type='VIDEO';s.render.image_settings.file_format='FFMPEG'
        s.render.ffmpeg.format='MPEG4';s.render.ffmpeg.codec='H264';s.render.ffmpeg.constant_rate_factor='MEDIUM'
        s.render.filepath=str(OUT/'web-mouth-tongue.mp4');bpy.ops.render.render(animation=True)
        use_imported_clip('Tail_Orbit_Loop')
        c.location=(3,.7,1.05);c.rotation_euler=(Vector((.12,.1,.55))-c.location).to_track_quat('-Z','Y').to_euler();c.data.ortho_scale=1.25
        s.frame_start,s.frame_end=1,91;s.render.filepath=str(OUT/'web-tail-orbit-loop.mp4');bpy.ops.render.render(animation=True)
(OUT/'reimport.json').write_text(json.dumps({'source':str(SOURCE),'glb':str(GLB),'renderer':'Cycles 16 samples','matched_still_views':[v[0] for v in views],
    'web_clips_reimported':8,'video':'--video' in sys.argv,'ui_changed':False},indent=2))
