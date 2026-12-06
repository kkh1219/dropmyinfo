"""Local, reproducible web export from the approved connected-tail checkpoint."""
from pathlib import Path
import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / 'assets/mascot/checkpoints/gecko-21-connected-tail-orbit.blend'
DEST = ROOT / 'assets/mascot/checkpoints/gecko-22-web-ready.blend'
GLB = ROOT / 'assets/mascot/export/gecko-22-web.glb'
OUT = ROOT / 'test-results/gecko-web-export'
MESHES = ['char1', 'Eye.L', 'Eye.R', 'Mouth.Interior', 'Tongue']
# Inclusive Blender frames; glTF clips start at zero seconds.
CLIPS = {
    'Fullbody_Review': (1, 439),
    'Wave_Left': (1, 31),
    'Wave_Right': (31, 61),
    'Arms_Forward': (61, 91),
    'Body_Combined': (91, 121),
    'Tail_Circular_Sway': (211, 381),
    'Mouth_Tongue': (392, 439),
    'Tail_Orbit_Loop': (451, 541),
}

def curves(action):
    return [c for layer in action.layers for strip in layer.strips
            for bag in strip.channelbags for c in bag.fcurves]

def mesh_stats():
    rows = {}
    for name in MESHES:
        o = bpy.data.objects[name]
        o.data.calc_loop_triangles()
        rows[name] = dict(vertices=len(o.data.vertices), triangles=len(o.data.loop_triangles),
                          max_influences=max(sum(g.weight > 1e-7 for g in v.groups) for v in o.data.vertices))
    return rows

def reset():
    a = bpy.data.objects['Armature']
    a.animation_data.action = None
    a.location = (0, 0, 0)
    for p in a.pose.bones:
        p.matrix_basis.identity()
    bpy.context.view_layer.update()
    return a

def positions(name):
    o = bpy.data.objects[name]
    bpy.context.view_layer.update()
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    v = np.empty(len(e.data.vertices) * 3, np.float32)
    e.data.vertices.foreach_get('co', v)
    m = np.array(e.matrix_world)
    return v.reshape(-1, 3).astype(float) @ m[:3, :3].T + m[:3, 3]

def frame(f):
    bpy.context.scene.frame_set(int(f), subframe=float(f) % 1)
