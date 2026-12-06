"""Full-body review poses for the approved Meshy character, independent of UI."""
from pathlib import Path
import math
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'test-results/gecko-fullbody'
SOURCE = ROOT / 'assets/mascot/checkpoints/gecko-19-joint-polish.blend'
DEST = OUT / 'gecko-manual-20-fullbody-review.blend'
CASES = {
    'neutral': {},
    'wave-left': {'mixamorig:LeftArm': (0,-55,0), 'mixamorig:LeftForeArm': (0,-25,0), 'mixamorig:Head': (0,0,-12)},
    'wave-right': {'mixamorig:RightArm': (0,55,0), 'mixamorig:RightForeArm': (0,25,0), 'mixamorig:Head': (0,0,12)},
    'arms-forward': {'mixamorig:LeftArm': (-35,0,0), 'mixamorig:RightArm': (-35,0,0), 'mixamorig:LeftForeArm': (-25,0,0), 'mixamorig:RightForeArm': (-25,0,0)},
    'combined': {'mixamorig:Spine': (8,0,0), 'mixamorig:Head': (0,0,20), 'mixamorig:LeftArm': (0,-25,0), 'mixamorig:RightArm': (0,25,0), 'mixamorig:LeftLeg': (25,0,0), 'mixamorig:RightLeg': (15,0,0), 'Tail.01': (0,0,10), 'Tail.04': (6,0,0), 'Eye.L': (0,0,10), 'Eye.R': (0,0,10)},
    'tail-left': {'Tail.01': (0,0,14), 'Tail.04': (0,0,7), 'Tail.07': (0,0,5)},
    'tail-right': {'Tail.01': (0,0,-14), 'Tail.04': (0,0,-7), 'Tail.07': (0,0,-5)},
    'tail-curl': {'Tail.03': (8,0,0), 'Tail.05': (10,0,0), 'Tail.07': (8,0,0)},
}

def reset():
    a = bpy.data.objects['Armature']
    if a.animation_data: a.animation_data.action = None
    a.location = (0,0,0)
    for p in a.pose.bones: p.matrix_basis.identity()
    bpy.context.view_layer.update()
    return a

def rotate_global(name, angles):
    a = bpy.data.objects['Armature']; p = a.pose.bones[name]
    world = a.matrix_world @ p.matrix
    rotation = Matrix.Identity(4)
    for axis, angle in zip('XYZ', angles):
        rotation = Matrix.Rotation(math.radians(angle),4,axis) @ rotation
    pivot = world.translation.copy()
    p.matrix = a.matrix_world.inverted() @ Matrix.Translation(pivot) @ rotation @ Matrix.Translation(-pivot) @ world
    bpy.context.view_layer.update()

def apply_case(name):
    a = reset()
    if name.startswith('spin-'):
        a.location.z = .30
        p = a.pose.bones.get('Tail.Spin') or a.pose.bones['Tail.01']; p.rotation_mode = 'XYZ'
        p.rotation_euler.y = math.radians(float(name.split('-')[1]))
        bpy.context.view_layer.update()
    else:
        for bone,angles in CASES[name].items(): rotate_global(bone,angles)
        # Clear the ground with the bent feet during the combined gesture.
        if name=='combined' and 'Tail.Spin' in a.pose.bones:a.location.z=.022
    return a

def vertices(obj):
    bpy.context.view_layer.update()
    e = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    c = np.empty(len(e.data.vertices)*3,np.float32); e.data.vertices.foreach_get('co',c)
    matrix = np.array(e.matrix_world)
    return c.reshape(-1,3).astype(float) @ matrix[:3,:3].T + matrix[:3,3]

def weights(obj):
    result = np.zeros((len(obj.data.vertices),len(obj.vertex_groups)))
    for v in obj.data.vertices:
        for g in v.groups: result[v.index,g.group] = g.weight
    return result

def skin_objects():
    return [bpy.data.objects[n] for n in ['char1','Tail.Surface'] if n in bpy.data.objects]

def skin_vertices():
    return np.concatenate([vertices(o) for o in skin_objects()])

def setup_render():
    scene = bpy.context.scene
    bpy.data.objects['Armature'].hide_set(True)
    scene.world = bpy.data.worlds.new('Full-body Review World'); scene.world.color = (.25,.25,.25)
    data = bpy.data.cameras.new('Full-body Review Camera')
    camera = bpy.data.objects.new(data.name,data); scene.collection.objects.link(camera)
    data.type = 'ORTHO'; scene.camera = camera
    for location,energy,size in (((-2,-3,3),300,3),((2,2,2),250,3)):
        ld = bpy.data.lights.new('Full-body Review Light','AREA'); ld.energy = energy; ld.size = size
        light = bpy.data.objects.new(ld.name,ld); scene.collection.objects.link(light); light.location = location
        light.rotation_euler = (Vector((0,0,.7))-light.location).to_track_quat('-Z','Y').to_euler()
    scene.render.engine = 'CYCLES'; scene.cycles.samples = 18
    scene.render.resolution_x,scene.render.resolution_y = 1000,900
    scene.render.resolution_percentage = 100
    return scene,camera

def camera_view(camera,back=False,flight=False):
    focus = Vector((.03,.05,.78 if flight else .60))
    camera.location = (2.6,3 if back else -3,1.5 if flight else 1.2)
    camera.rotation_euler = (focus-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale = 1.9 if flight else 1.6
