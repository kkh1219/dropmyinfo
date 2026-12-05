"""Replace only the tongue of the approved mouth rig with a soft curved paddle."""
import hashlib
import json
import math
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "test-results/gecko-tongue-volume"
OUT.mkdir(parents=True, exist_ok=True)
SOURCE = ROOT / "assets/mascot/checkpoints/gecko-15-mouth-tongue.blend"
DESTINATION = OUT / "gecko-manual-16-volumetric-tongue-review.blend"
source_sha = hashlib.sha256(SOURCE.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
if bpy.context.mode != "OBJECT":
    bpy.ops.object.mode_set(mode="OBJECT")
scene = bpy.context.scene
scene.frame_set(1)
armature = bpy.data.objects["Armature"]
tongue = bpy.data.objects["Tongue"]

# Every ring has a hidden, relaxed, and launch state with identical topology.
# The ellipses follow the centerline, so the lower bend has real thickness.
SEGMENTS = 64
hidden, relaxed, launch, groups = [], [], [], []
rings = []


def point(center, tangent, width, thickness, angle, groove=0):
    dy, dz = tangent
    length = math.hypot(dy, dz)
    ny, nz = dz / length, -dy / length
    sine = math.sin(angle)
    vertical = thickness * sine - groove * max(0, sine) ** 10
    return [width * math.cos(angle), center[0] + ny * vertical, center[1] + nz * vertical]


def ring(states, bone):
    indices = []
    for j in range(SEGMENTS):
        angle = 2 * math.pi * j / SEGMENTS
        indices.append(len(hidden))
        for target, state in zip((hidden, relaxed, launch), states):
            target.append(point(*state, angle))
        groups.append(bone)
    rings.append(indices)


for t in np.linspace(0, 1, 8, endpoint=False):
    y = -.305 - .045 * float(t)
    width = .014 + .014 * float(t)
    thickness = .009 + .005 * float(t)
    state = ((y, .705), (-1, 0), width, thickness)
    ring((state, state, state), "Tongue.Root")

for t in np.linspace(0, 1, 22, endpoint=False):
    t = float(t)
    center = (-.35 - .07 * t, .705)
    width, thickness = .028 + .010 * t, .014 + .003 * t
    normal = (center, (-1, 0), width, thickness)
    shot = (center, (-1, 0), width * (1 - .18 * t), thickness * (1 - .12 * t))
    ring((normal, normal, shot), "Tongue.Stretch")

for t in np.linspace(0, 1, 58, endpoint=False):
    t = float(t)
    if t < .35:
        blend = (t / .35) ** 2 * (3 - 2 * t / .35)
        width, thickness = .038 + .052 * blend, .017 + .009 * blend
    elif t < .72:
        width = .090 + .005 * math.sin(math.pi * (t - .35) / .37) ** 2
        thickness = .026
    else:
        cap = math.sqrt(max(0, 1 - ((t - .72) / .28) ** 2))
        width, thickness = .090 * cap, .026 * cap
    hide_factor = .65 + .35 * (1 - t) ** 4
    hidden_state = ((-.42 - .026 * t, .705), (-1, 0), width * hide_factor, thickness * .78)
    bend = t * t * (3 - 2 * t)
    relaxed_state = ((-.42 - .23 * t, .705 - .078 * bend), (-.23, -.468 * t * (1 - t)), width, thickness)
    shot_state = ((-.42 - .23 * t, .705 - .003 * math.sin(math.pi * t) ** 2), (-.23, -.006 * math.pi * math.sin(math.pi * t) * math.cos(math.pi * t)), width * .82, thickness * .88)
    ring((hidden_state, relaxed_state, shot_state), "Tongue.Tip")

faces = []
for first, second in zip(rings[:-1], rings[1:]):
    for j in range(SEGMENTS):
        next_j = (j + 1) % SEGMENTS
        faces.append((first[j], first[next_j], second[next_j], second[j]))
start = len(hidden)
for target in (hidden, relaxed, launch):
    target.append([0, -.305, .705])
groups.append("Tongue.Root")
end = len(hidden)
hidden.append([0, -.446, .705])
relaxed.append([0, -.65, .627])
launch.append([0, -.65, .705])
groups.append("Tongue.Tip")
for j in range(SEGMENTS):
    next_j = (j + 1) % SEGMENTS
    faces.append((start, rings[0][next_j], rings[0][j]))
    faces.append((end, rings[-1][j], rings[-1][next_j]))

mesh = bpy.data.meshes.new("Tongue_Curved_Fleshy_Paddle")
mesh.from_pydata(hidden, [], faces)
mesh.update()
tongue.data = mesh
tongue["cross_section_segments"] = SEGMENTS
for group in list(tongue.vertex_groups):
    tongue.vertex_groups.remove(group)
for name in ("Tongue.Root", "Tongue.Stretch", "Tongue.Tip"):
    group = tongue.vertex_groups.new(name=name)
    group.add([i for i, owner in enumerate(groups) if owner == name], 1, "REPLACE")
for polygon in mesh.polygons:
    polygon.use_smooth = True

tongue.shape_key_add(name="Basis")
loll = tongue.shape_key_add(name="Relaxed_Curve")
loll.data.foreach_set("co", np.asarray(relaxed, np.float32).ravel())
shot = tongue.shape_key_add(name="Launch_Straighten")
shot.data.foreach_set("co", np.asarray(launch, np.float32).ravel())
shot.relative_key = loll


def driver(key, expression):
    curve = key.driver_add("value")
    control = curve.driver
    control.type = "SCRIPTED"
    for name, path in (("jaw", 'pose.bones["Jaw"].rotation_euler[0]'), ("stretch", 'pose.bones["Tongue.Stretch"].scale[1]')):
        variable = control.variables.new()
        variable.name = name
        variable.type = "SINGLE_PROP"
        variable.targets[0].id = armature
        variable.targets[0].data_path = path
    control.expression = expression


# Wait for enough mouth opening before the relaxed tongue unfolds outside.
show = "min(1,max(0,(-jaw-0.20943951)/0.13962634))"
driver(loll, show)
driver(shot, show + "*min(1,max(0,(stretch-1)/11))")

material = bpy.data.materials.new("Tongue soft coral pink")
material.use_nodes = True
material.node_tree.nodes.clear()
principled = material.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
output = material.node_tree.nodes.new("ShaderNodeOutputMaterial")
material.node_tree.links.new(principled.outputs["BSDF"], output.inputs["Surface"])
principled.inputs["Base Color"].default_value = (.68, .085, .125, 1)
principled.inputs["Roughness"].default_value = .30
principled.inputs["Subsurface Weight"].default_value = .07
principled.inputs["Subsurface Radius"].default_value = (.035, .018, .012)
principled.inputs["Coat Weight"].default_value = .12
principled.inputs["Coat Roughness"].default_value = .25
mesh.materials.append(material)

scene.frame_set(10)
bpy.context.view_layer.update()
for obj in bpy.context.selected_objects:
    obj.select_set(False)
armature.select_set(True)
bpy.context.view_layer.objects.active = armature
bpy.ops.object.mode_set(mode="POSE")
bpy.ops.pose.select_all(action="DESELECT")
armature.pose.bones["Tongue.Stretch"].select = True
armature.data.bones.active = armature.data.bones["Tongue.Stretch"]
bpy.ops.wm.save_as_mainfile(filepath=str(DESTINATION), compress=True)
assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == source_sha
report = {
    "source": str(SOURCE), "source_sha256": source_sha, "output": str(DESTINATION),
    "modified_objects": ["Tongue"], "approved_mouth_kept": True,
    "tongue_vertices": len(hidden), "tongue_faces": len(faces),
    "opens_at_frame": 10,
    "method": "Closed volumetric paddle with elliptical cross sections, jaw-driven unfolding, and launch-driven straightening. Original stretch/tip bones retained.",
    "reference": "User-provided rounded, thick, drooping cartoon gecko tongue.",
    "source_unchanged": True, "screen_changes": False,
}
(OUT / "build.json").write_text(json.dumps(report, indent=2))
print("VOLUMETRIC_TONGUE_READY", json.dumps(report))
