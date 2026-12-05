"""Overlap unfolding/launch, remove the pause, and soften acceleration/return."""
import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from tongue_timing import pose_at

ROOT = HERE.parents[2]
OUT = ROOT / "test-results/gecko-tongue-smooth"
OUT.mkdir(parents=True, exist_ok=True)
SOURCE = ROOT / "assets/mascot/checkpoints/gecko-17-whole-tongue.blend"
DESTINATION = OUT / "gecko-manual-18-smooth-tongue-review.blend"
source_sha = hashlib.sha256(SOURCE.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
scene = bpy.context.scene
armature = bpy.data.objects["Armature"]
tongue = bpy.data.objects["Tongue"]
scene.frame_set(1)
keys = tongue.data.shape_keys
base = np.array([point.co[:] for point in keys.key_blocks["Basis"].data])
short = np.array([point.co[:] for point in keys.key_blocks["Relaxed_Taper"].data])
segments = int(tongue["cross_section_segments"])
regular = len(base) - 2
lift_coords = base.copy()
for start in range(0, regular, segments):
    lift_coords[start:start + segments, 2] += .708 - short[start:start + segments, 2].mean()
lift_coords[-2:, 2] += .708 - short[-2:, 2]
lift = tongue.shape_key_add(name="Emergence_Lift")
lift.data.foreach_set("co", lift_coords.astype(np.float32).ravel())
keys.animation_data_clear()


def drive(key, expression, unfolding=False):
    driver = key.driver_add("value").driver
    driver.type = "SCRIPTED"
    for name, path in (("j", 'pose.bones["Jaw"].rotation_euler[0]'), ("x", 'pose.bones["Tongue.Stretch"].scale[1]')):
        variable = driver.variables.new()
        variable.name, variable.type = name, "SINGLE_PROP"
        variable.targets[0].id = armature
        variable.targets[0].data_path = path
    if unfolding:
        variable = driver.variables.new()
        variable.name, variable.type = "u", "SINGLE_PROP"
        variable.targets[0].id_type = "KEY"
        variable.targets[0].id = keys
        variable.targets[0].data_path = 'key_blocks["Relaxed_Taper"].value'
    driver.expression = expression


def smoother(q):
    return f"({q})**3*(10+({q})*(-15+6*({q})))"


# Unfold inside the mouth first, so the tip crosses the lip near half opening.
unfold = smoother("min(1,max(0,(-j-.0523598776)/.2967059728))")
curl = smoother("min(1,max(0,(-j/.3490658504-.65)/.35))")
reach = "min(1,max(0,(x-1)/11))"
drive(keys.key_blocks["Relaxed_Taper"], unfold)
drive(keys.key_blocks["Whole_Surface_Extend"], "u*" + reach, True)
drive(lift, "u*(1-" + reach + ")*(1-" + curl + ")", True)

# Exact endpoint slopes on dense cubic segments keep subframes smooth as well.
armature.animation_data_create()
action = bpy.data.actions.new("Review_Mouth_Tongue_Smooth")
armature.animation_data.action = action
frames = np.arange(1, 48.001, .25)
for frame in frames:
    mouth, amount, _, _ = pose_at(float(frame))
    armature.pose.bones["Jaw"].rotation_euler.x = -math.radians(20) * mouth
    armature.pose.bones["Jaw"].keyframe_insert("rotation_euler", index=0, frame=float(frame), group="Jaw")
    armature.pose.bones["Tongue.Stretch"].scale.y = 1 + 11 * amount
    armature.pose.bones["Tongue.Stretch"].keyframe_insert("scale", index=1, frame=float(frame), group="Tongue.Stretch")
for layer in action.layers:
    for strip in layer.strips:
        for bag in strip.channelbags:
            for curve in bag.fcurves:
                for key in curve.keyframe_points:
                    frame, value = key.co
                    _, _, mouth_speed, reach_speed = pose_at(float(frame))
                    slope = -math.radians(20) * mouth_speed if 'Jaw' in curve.data_path else 11 * reach_speed
                    key.interpolation = "BEZIER"
                    key.handle_left_type = key.handle_right_type = "FREE"
                    key.handle_left = (frame - .25 / 3, value - slope * .25 / 3)
                    key.handle_right = (frame + .25 / 3, value + slope * .25 / 3)
                curve.update()

scene.frame_start, scene.frame_end, scene.render.fps = 1, 48, 30
scene.frame_set(1)
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(DESTINATION), compress=True)
assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == source_sha
report = {
    "source": str(SOURCE), "source_sha256": source_sha, "output": str(DESTINATION),
    "launch_frames_before": [18,20], "launch_frames_after": [7,10],
    "launch_duration_before_ms": 1000 * 2 / 30, "launch_duration_after_ms": 100,
    "return_frames": [11,15], "mouth_open_frames": [1,10], "mouth_close_frames": [18,29],
    "method": "C2 eased overlapping trajectories; subframe Bezier handles use analytic slopes. Lift the tongue during emergence, then blend back to its original curve.",
    "original_tongue_end_shapes_preserved": True, "screen_changes": False,
    "web_integration": False, "source_unchanged": True,
}
(OUT / "build.json").write_text(json.dumps(report, indent=2))
print("SMOOTH_TONGUE_READY", json.dumps(report))
