"""Render mouth preservation, relaxed volume, launch, and return for visual review."""
from pathlib import Path
import sys

import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parents[3] / "test-results/gecko-tongue-smooth"
bpy.ops.wm.open_mainfile(filepath=str(OUT / "gecko-manual-18-smooth-tongue-review.blend"))
scene = bpy.context.scene
bpy.data.objects["Armature"].hide_set(True)
scene.world = bpy.data.worlds.new("Tongue Review World")
scene.world.color = (.25, .25, .25)
camera_data = bpy.data.cameras.new("Tongue Review Camera")
camera = bpy.data.objects.new("Tongue Review Camera", camera_data)
scene.collection.objects.link(camera)
camera_data.type = "ORTHO"
scene.camera = camera
target = Vector((0, -.4, .77))
for location, energy, size in (((-2, -3, 3), 300, 3), ((2, -2, 1), 150, 2)):
    data = bpy.data.lights.new("Tongue Review Light", "AREA")
    data.energy, data.size = energy, size
    light = bpy.data.objects.new("Tongue Review Light", data)
    scene.collection.objects.link(light)
    light.location = location
    light.rotation_euler = (target - light.location).to_track_quat("-Z", "Y").to_euler()
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.render.resolution_x = 1100
scene.render.resolution_y = 850
scene.render.resolution_percentage = 100

views = (
    ('half-open',5.4,(1,-2,.88),(0,-.4,.77),.90),
    ('overlap',7.5,(1,-2,.88),(0,-.4,.77),.90),
    ('full-launch',10,(1.8,-2.4,1.1),(0,-.75,.77),1.50),
    ('returned',15,(1,-2,.88),(0,-.4,.77),.90),
    ('closed',29,(0,-3,.87),(0,-.34,.84),.90),
)
for name,frame,location,focus,scale in (() if '--video-only' in sys.argv else views):
    scene.frame_set(int(frame),subframe=frame%1)
    camera.location=location
    camera.rotation_euler=(Vector(focus)-camera.location).to_track_quat('-Z','Y').to_euler()
    camera_data.ortho_scale=scale
    scene.render.filepath=str(OUT/(name+'.png'))
    bpy.ops.render.render(write_still=True)

# Retiming only this unsaved render scene produces a true-speed 60 fps preview.
for layer in bpy.data.objects['Armature'].animation_data.action.layers:
    for strip in layer.strips:
        for bag in strip.channelbags:
            for curve in bag.fcurves:
                for key in curve.keyframe_points:
                    co,left,right=key.co.copy(),key.handle_left.copy(),key.handle_right.copy()
                    key.co=(co.x*2,co.y)
                    key.handle_left=(left.x*2,left.y)
                    key.handle_right=(right.x*2,right.y)
                curve.update()
scene.frame_start,scene.frame_end,scene.render.fps=2,66,60
scene.frame_set(2)
scene.render.resolution_x,scene.render.resolution_y=800,600
scene.cycles.samples=12
camera.location=(1.8,-2.4,1.1)
camera.rotation_euler=(Vector((0,-.75,.77))-camera.location).to_track_quat('-Z','Y').to_euler()
camera_data.ortho_scale=1.50
scene.render.image_settings.media_type='VIDEO'
scene.render.image_settings.file_format='FFMPEG'
scene.render.image_settings.color_mode='RGB'
scene.render.ffmpeg.format='MPEG4'
scene.render.ffmpeg.codec='H264'
scene.render.ffmpeg.constant_rate_factor='MEDIUM'
scene.render.ffmpeg.ffmpeg_preset='GOOD'
scene.render.filepath=str(OUT/'motion-preview.mp4')
bpy.ops.render.render(animation=True)
