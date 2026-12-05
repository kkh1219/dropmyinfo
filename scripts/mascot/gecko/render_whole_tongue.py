"""Render mouth preservation, relaxed volume, launch, and return for visual review."""
from pathlib import Path

import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parents[3] / "test-results/gecko-tongue-taper"
bpy.ops.wm.open_mainfile(filepath=str(OUT / "gecko-manual-17-whole-tongue-review.blend"))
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
    ("closed-front", 1, (0, -3, .87), (0, -.34, .84), .90),
    ("relaxed-front", 10, (0, -3, .83), (0, -.38, .78), .90),
    ("relaxed-oblique", 10, (1, -2, .88), (0, -.4, .77), .90),
    ("relaxed-side", 10, (3, -.16, .83), (0, -.4, .77), .90),
    ("launch-oblique", 20, (1.8, -2.4, 1.1), (0, -.75, .77), 1.50),
    ("launch-side", 20, (3, -.6, .9), (0, -.78, .75), 1.50),
    ("returned-oblique", 23, (1, -2, .88), (0, -.4, .77), .90),
)
for name, frame, location, focus, scale in views:
    scene.frame_set(frame)
    camera.location = location
    camera.rotation_euler = (Vector(focus) - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera_data.ortho_scale = scale
    scene.render.filepath = str(OUT / (name + ".png"))
    bpy.ops.render.render(write_still=True)

# Orthographic views of the exposed section make the two requested silhouettes comparable.
for obj in list(scene.objects):
    if obj.type == 'MESH':
        obj.hide_render = True
source = bpy.data.objects['Tongue']
for name, frame, focus, scale in [('short-silhouette',10,(0,-.55,.67),.26),('long-silhouette',20,(0,-.805,.70),1.05)]:
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    evaluated = source.evaluated_get(bpy.context.evaluated_depsgraph_get())
    first = int(source['visible_start_ring']) * int(source['cross_section_segments'])
    faces = [list(face.vertices) for face in evaluated.data.polygons if min(face.vertices) >= first]
    mesh = bpy.data.meshes.new('Exposed tongue review')
    mesh.from_pydata([evaluated.matrix_world @ vertex.co for vertex in evaluated.data.vertices], [], faces)
    mesh.materials.append(source.data.materials[0])
    for polygon in mesh.polygons: polygon.use_smooth = True
    obj = bpy.data.objects.new('Exposed tongue review', mesh)
    scene.collection.objects.link(obj)
    camera.location = (0,focus[1],3)
    camera.rotation_euler = (Vector(focus)-camera.location).to_track_quat('-Z','Y').to_euler()
    camera_data.ortho_scale = scale
    scene.render.filepath = str(OUT / (name+'.png'))
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(obj,do_unlink=True)

# Same-scale comparison matching the user's short-left / elongated-right drawing.
for frame, x_offset, y_offset in [(10,-.16,-.18),(20,.16,0)]:
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    evaluated = source.evaluated_get(bpy.context.evaluated_depsgraph_get())
    faces = [list(face.vertices) for face in evaluated.data.polygons if min(face.vertices) >= first]
    mesh = bpy.data.meshes.new('Same-scale tongue comparison')
    mesh.from_pydata([evaluated.matrix_world @ vertex.co for vertex in evaluated.data.vertices], [], faces)
    mesh.materials.append(source.data.materials[0])
    for polygon in mesh.polygons: polygon.use_smooth = True
    obj = bpy.data.objects.new('Same-scale tongue comparison',mesh)
    scene.collection.objects.link(obj)
    obj.location=(x_offset,y_offset,0)
camera.location=(0,-.8075,3)
camera.rotation_euler=(Vector((0,-.8075,.70))-camera.location).to_track_quat('-Z','Y').to_euler()
camera_data.ortho_scale=1.0
scene.render.filepath=str(OUT/'shape-comparison.png')
bpy.ops.render.render(write_still=True)
