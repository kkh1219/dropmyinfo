"""Measure actual overlap and launch speed rather than checking only keyframe counts."""
import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "test-results/gecko-tongue-smooth"
OUT.mkdir(parents=True, exist_ok=True)
SOURCE = ROOT / "assets/mascot/checkpoints/gecko-17-whole-tongue.blend"
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
TARGET = (Path(args[0]) if args else OUT / "gecko-manual-18-smooth-tongue-review.blend").resolve()


def sample(path):
    bpy.ops.wm.open_mainfile(filepath=str(path))
    scene = bpy.context.scene
    armature = bpy.data.objects["Armature"]
    tongue = bpy.data.objects["Tongue"]
    rows = []
    for frame in np.arange(1, 29.01, .1):
        scene.frame_set(int(frame), subframe=float(frame % 1))
        evaluated = tongue.evaluated_get(bpy.context.evaluated_depsgraph_get())
        points = np.empty((len(evaluated.data.vertices), 3), np.float32)
        evaluated.data.vertices.foreach_get("co", points.ravel())
        matrix = np.array(evaluated.matrix_world)
        points = points @ matrix[:3, :3].T + matrix[:3, 3]
        assert np.isfinite(points).all(), ("nonfinite tongue", frame)
        rows.append((float(frame), float(-armature.pose.bones["Jaw"].rotation_euler.x / math.radians(20)), float((armature.pose.bones["Tongue.Stretch"].scale.y - 1) / 11), float(points[:, 1].min())))
    values = np.array(rows)
    outside = values[values[:, 3] < -.49][0]
    start = values[values[:, 2] > .02][0]
    end = values[values[:, 2] > .98][0]
    moving = values[(values[:,0] >= outside[0]) & (values[:,0] <= end[0])]
    pause = longest_pause = 0.0
    for left, right in zip(moving[:-1], moving[1:]):
        pause = pause + right[0] - left[0] if abs(right[3] - left[3]) < 1e-5 else 0.0
        longest_pause = max(longest_pause, pause)
    return {
        "first_out_frame": float(outside[0]), "first_out_mouth_fraction": float(outside[1]),
        "launch_start_frame": float(start[0]), "launch_end_frame": float(end[0]),
        "mouth_fraction_when_launch_starts": float(start[1]),
        "peak_launch_speed_per_frame": float(np.max(np.gradient(values[:, 2], values[:, 0]))),
        "longest_visible_pause_before_launch_frames": float(longest_pause),
        "rows": rows,
    }


def fixed_poses(path):
    bpy.ops.wm.open_mainfile(filepath=str(path))
    armature = bpy.data.objects["Armature"]
    bpy.context.scene.frame_set(1)
    armature.animation_data.action = None
    poses = {}
    for name, angle, stretch in (("closed",0,1),("short",20,1),("extended",20,12)):
        armature.pose.bones["Jaw"].rotation_euler.x = -math.radians(angle)
        armature.pose.bones["Tongue.Stretch"].scale.y = stretch
        bpy.context.view_layer.update()
        poses[name] = {}
        for obj_name in ("char1","Eye.L","Eye.R","Mouth.Interior","Tongue"):
            obj = bpy.data.objects[obj_name].evaluated_get(bpy.context.evaluated_depsgraph_get())
            points = np.empty((len(obj.data.vertices),3),np.float32)
            obj.data.vertices.foreach_get("co",points.ravel())
            matrix = np.array(obj.matrix_world)
            poses[name][obj_name] = points @ matrix[:3,:3].T + matrix[:3,3]
    return poses


source_sha = hashlib.sha256(SOURCE.read_bytes()).hexdigest()
before = sample(SOURCE)
after = sample(TARGET)
ratio = after["peak_launch_speed_per_frame"] / before["peak_launch_speed_per_frame"]
original_poses = fixed_poses(SOURCE)
revised_poses = fixed_poses(TARGET)
pose_errors = {name: max(float(np.max(abs(original_poses[pose][name]-revised_poses[pose][name]))) for pose in original_poses) for name in original_poses["closed"]}
checks = {
    "emerges_near_half_open": .40 <= after["first_out_mouth_fraction"] <= .62,
    "launch_overlaps_mouth_opening": after["mouth_fraction_when_launch_starts"] < .98,
    "no_visible_pause_before_launch": after["longest_visible_pause_before_launch_frames"] <= .2,
    "launch_is_a_little_slower": .65 < ratio < .93,
    "extension_and_return_controls_in_range": all(-1e-5 <= row[2] <= 1.00001 for row in after["rows"]),
    "source_unchanged": hashlib.sha256(SOURCE.read_bytes()).hexdigest() == source_sha,
    "original_end_shapes_and_mouth_preserved": max(pose_errors.values()) < 2e-6,
}
report = {"source": str(SOURCE), "target": str(TARGET), "before": before, "after": after, "peak_speed_ratio": ratio, "fixed_pose_max_errors_m": pose_errors, "checks": checks}
(OUT / ("before.json" if TARGET == SOURCE else "validation.json")).write_text(json.dumps(report, indent=2))
print("SMOOTH_TIMING_CHECKS", json.dumps({"before": {k:v for k,v in before.items() if k != "rows"}, "after": {k:v for k,v in after.items() if k != "rows"}, "peak_speed_ratio":ratio, "checks":checks}))
assert all(checks.values()), "Failed: " + ", ".join(key for key, passed in checks.items() if not passed)
