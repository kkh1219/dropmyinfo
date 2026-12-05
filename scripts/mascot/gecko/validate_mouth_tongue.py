"""Reload the saved review and check actual animated geometry, not only controls."""
import bpy
import json
import numpy as np
from pathlib import Path

out = Path(__file__).resolve().parents[3] / "test-results/gecko-mouth-review"
bpy.ops.wm.open_mainfile(filepath=str(out / "gecko-manual-15-mouth-tongue-review.blend"))
scene = bpy.context.scene
armature = bpy.data.objects["Armature"]
body = bpy.data.objects["char1"]
reference = np.load(out / "mouth15-validation-reference.npz")
upper, lower = reference["upper"], reference["lower"]

def vertices(obj):
    bpy.context.view_layer.update()
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return np.array([evaluated.matrix_world @ vertex.co for vertex in evaluated.data.vertices])

scene.frame_set(1)
closed = vertices(body)
eyes = {name: vertices(bpy.data.objects[name]) for name in ("Eye.L", "Eye.R")}
assert np.max(abs(closed[:len(reference["original_world"])] - reference["original_world"])) < 2e-6
frames = []
for frame in (1, 5, 10, 18, 19, 20, 21, 23, 32, 42, 48):
    scene.frame_set(frame)
    positions = vertices(body)
    tongue = vertices(bpy.data.objects["Tongue"])
    assert np.isfinite(positions).all() and np.isfinite(tongue).all()
    for name, original in eyes.items():
        assert np.max(abs(vertices(bpy.data.objects[name]) - original)) < 1e-6
    mid = len(upper) // 2
    if frame in (10, 18, 20, 23, 32):
        assert positions[lower[mid], 2] < positions[upper[mid], 2] - .06
    if frame in (1, 42, 48):
        assert np.max(abs(positions - closed)) < 2e-6
    if frame == 20:
        assert tongue[:, 1].min() < -.9
    frames.append({"frame": frame, "lower_lip_minus_upper_z_m": float(positions[lower[mid], 2] - positions[upper[mid], 2]), "tongue_forward_y_m": float(tongue[:, 1].min())})

for obj in (body, bpy.data.objects["Tongue"], bpy.data.objects["Mouth.Interior"]):
    assert max(abs(sum(group.weight for group in vertex.groups) - 1) for vertex in obj.data.vertices) < 2e-5
report = {"saved_file_reloaded": True, "sampled_frames": frames, "all_weights_normalized": True, "eyes_unchanged": True, "jaw_opens_downward": True, "closed_shape_returns": True, "finite_geometry": True, "scope": "Blender asset only; user appearance acceptance and web integration remain separate."}
(out / "mouth-tongue-reload-validation.json").write_text(json.dumps(report, indent=2))
print("RELOAD_VALIDATION", json.dumps(report))
