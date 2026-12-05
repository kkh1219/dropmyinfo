"""Build a short tapered tongue whose whole visible surface elongates on launch."""
import hashlib
import json
import math
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "test-results/gecko-tongue-taper"
OUT.mkdir(parents=True, exist_ok=True)
SOURCE = ROOT / "assets/mascot/checkpoints/gecko-16-volumetric-tongue.blend"
DESTINATION = OUT / "gecko-manual-17-whole-tongue-review.blend"
source_sha = hashlib.sha256(SOURCE.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
if bpy.context.mode != "OBJECT":
    bpy.ops.object.mode_set(mode="OBJECT")
scene = bpy.context.scene
scene.frame_set(1)
armature = bpy.data.objects["Armature"]
tongue = bpy.data.objects["Tongue"]
materials = list(tongue.data.materials)
SEGMENTS, ROOT_RINGS, SURFACE_RINGS = 64, 18, 96
hidden, relaxed, launched, rings = [], [], [], []


def smooth(t):
    return t * t * (3 - 2 * t)


def section(center, tangent, width, thickness, angle):
    dy, dz = tangent
    length = math.hypot(dy, dz)
    offset = thickness * math.sin(angle)
    return [width * math.cos(angle), center[0] + dz / length * offset, center[1] - dy / length * offset]


def add_ring(states):
    indices = []
    for j in range(SEGMENTS):
        indices.append(len(hidden))
        for target, state in zip((hidden, relaxed, launched), states):
            target.append(section(*state, 2 * math.pi * j / SEGMENTS))
    rings.append(indices)


# This widening connection stays inside the mouth; the exposed tongue starts broad.
for t in np.linspace(0, 1, ROOT_RINGS, endpoint=False):
    t = float(t)
    blend = smooth(t)
    add_ring((
        ((-.305 - .110 * t, .705), (-1, 0), .014 + .041 * blend, .009 + .005 * blend),
        ((-.305 - .150 * t, .705 - .008 * blend), (-.150, -.048 * t * (1 - t)), .014 + .076 * blend, .009 + .013 * blend),
        ((-.305 - .150 * t, .705 - .005 * blend), (-.150, -.030 * t * (1 - t)), .014 + .072 * blend, .009 + .011 * blend),
    ))

# Both silhouettes taper. The extended tongue retains a broad continuous shaft,
# instead of translating a fixed paddle on a narrow stretched stem.
for u in np.linspace(0, 1, SURFACE_RINGS, endpoint=False):
    u = float(u)
    short_width = .090 * max(0, 1 - u ** 1.8) ** .85
    taper = max(0, (u - .55) / .45)
    long_width = .086 * max(0, 1 - taper * taper) ** .85
    short_thickness = .022 * math.sqrt(max(0, 1 - u ** 2.4))
    long_thickness = .020 * math.sqrt(long_width / .086)
    add_ring((
        ((-.415 - .020 * u, .705), (-1, 0), short_width * .055 / .090, short_thickness * .014 / .022),
        ((-.455 - .185 * u, .697 - .075 * smooth(u)), (-.185, -.450 * u * (1 - u)), short_width, short_thickness),
        ((-.455 - .705 * u, .700 - .003 * math.sin(math.pi * u) ** 2), (-.705, -.006 * math.pi * math.sin(math.pi * u) * math.cos(math.pi * u)), long_width, long_thickness),
    ))

faces = []
for first, second in zip(rings[:-1], rings[1:]):
    for j in range(SEGMENTS):
        next_j = (j + 1) % SEGMENTS
        faces.append((first[j], first[next_j], second[next_j], second[j]))
start = len(hidden)
for target in (hidden, relaxed, launched):
    target.append([0, -.305, .705])
end = len(hidden)
hidden.append([0, -.435, .705])
relaxed.append([0, -.640, .622])
launched.append([0, -1.160, .700])
for j in range(SEGMENTS):
    next_j = (j + 1) % SEGMENTS
    faces.append((start, rings[0][next_j], rings[0][j]))
    faces.append((end, rings[-1][j], rings[-1][next_j]))

mesh = bpy.data.meshes.new("Tongue_Whole_Tapered_Surface")
mesh.from_pydata(hidden, [], faces)
mesh.update()
tongue.data = mesh
tongue["cross_section_segments"] = SEGMENTS
tongue["visible_start_ring"] = ROOT_RINGS
for material in materials:
    mesh.materials.append(material)
for polygon in mesh.polygons:
    polygon.use_smooth = True
for group in list(tongue.vertex_groups):
    tongue.vertex_groups.remove(group)
root = tongue.vertex_groups.new(name="Tongue.Root")
root.add(list(range(len(hidden))), 1, "REPLACE")

tongue.shape_key_add(name="Basis")
short = tongue.shape_key_add(name="Relaxed_Taper")
short.data.foreach_set("co", np.asarray(relaxed, np.float32).ravel())
long = tongue.shape_key_add(name="Whole_Surface_Extend")
long.data.foreach_set("co", np.asarray(launched, np.float32).ravel())
long.relative_key = short


def drive(key, expression):
    driver = key.driver_add("value").driver
    driver.type = "SCRIPTED"
    for name, path in (("jaw", 'pose.bones["Jaw"].rotation_euler[0]'), ("stretch", 'pose.bones["Tongue.Stretch"].scale[1]')):
        variable = driver.variables.new()
        variable.name, variable.type = name, "SINGLE_PROP"
        variable.targets[0].id = armature
        variable.targets[0].data_path = path
    driver.expression = expression


# Keep this revision's mouth timing unchanged; half-open web timing is the next task.
show = "min(1,max(0,(-jaw-0.20943951)/0.13962634))"
drive(short, show)
drive(long, show + "*min(1,max(0,(stretch-1)/11))")
scene.frame_set(10)
bpy.context.view_layer.update()
bpy.context.view_layer.objects.active = armature
armature.select_set(True)
bpy.ops.object.mode_set(mode="POSE")
bpy.ops.pose.select_all(action="DESELECT")
armature.pose.bones["Tongue.Stretch"].select = True
armature.data.bones.active = armature.data.bones["Tongue.Stretch"]
bpy.ops.wm.save_as_mainfile(filepath=str(DESTINATION), compress=True)
assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == source_sha
report = {
    "source": str(SOURCE), "source_sha256": source_sha, "output": str(DESTINATION),
    "modified_objects": ["Tongue"], "source_preserved": True,
    "method": "Whole visible surface changes length and tapered silhouette; no rigid front paddle.",
    "control": "Tongue.Stretch Y scale 1..12 drives whole-surface extension; Tongue.Root aims/follows the head.",
    "rest_visible_length_m": .185, "launched_visible_length_m": .705,
    "screen_changes": False, "web_half_open_timing": "Recorded for the next task, not changed here.",
}
(OUT / "build.json").write_text(json.dumps(report, indent=2))
print("WHOLE_TONGUE_READY", json.dumps(report))
