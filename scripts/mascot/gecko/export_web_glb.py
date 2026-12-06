"""Bake drivers/skin at 60 Hz; produce separate synchronized reusable clips."""
import sys,json
from pathlib import Path
import bpy
sys.path.insert(0,str(Path(__file__).resolve().parent))
from web_common import DEST,GLB,OUT,MESHES,CLIPS,curves
from gltf_io import split_clips

bpy.ops.wm.open_mainfile(filepath=str(DEST))
if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
a=bpy.data.objects['Armature'];a.animation_data.action=bpy.data.actions['Web_Master']
# Twice the frame samples, identical duration. Modify only this unsaved export.
for c in curves(a.animation_data.action):
    for k in c.keyframe_points:
        k.co.x=2*(k.co.x-1)+1
        k.handle_left.x=2*(k.handle_left.x-1)+1
        k.handle_right.x=2*(k.handle_right.x-1)+1
    c.update()
s=bpy.context.scene;s.frame_start,s.frame_end,s.render.fps=1,1081,60;s.frame_set(1)
bpy.ops.object.select_all(action='DESELECT')
for name in ['Armature',*MESHES]:bpy.data.objects[name].select_set(True)
bpy.context.view_layer.objects.active=a
raw=OUT/'web-master.glb'
bpy.ops.export_scene.gltf(filepath=str(raw),export_format='GLB',use_selection=True,
    export_animations=True,export_animation_mode='SCENE',export_anim_scene_split_object=False,
    export_frame_range=True,export_frame_step=1,export_force_sampling=True,
    export_bake_animation=True,export_anim_slide_to_zero=True,
    export_optimize_animation_size=False,export_influence_nb=4,export_all_influences=False,
    export_morph=True,export_morph_animation=True,export_morph_normal=True,
    export_skins=True,export_def_bones=False,export_image_format='AUTO',
    export_extras=True,export_unused_images=False,export_unused_textures=False)
report=split_clips(raw,GLB,CLIPS)
(OUT/'export.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))
