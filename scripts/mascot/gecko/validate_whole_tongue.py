"""Check the whole-tongue elongation revision and preservation of the approved mouth."""
import hashlib
import json
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "test-results/gecko-tongue-taper"
OUT.mkdir(parents=True, exist_ok=True)
BASE = ROOT / "assets/mascot/checkpoints/gecko-16-volumetric-tongue.blend"
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
TARGET = (Path(args[0]) if args else OUT / "gecko-manual-17-whole-tongue-review.blend").resolve()
SAMPLES = (1, 5, 10, 18, 19, 20, 21, 23, 32, 42, 48)


def vertices(obj):
    bpy.context.view_layer.update()
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return np.array([evaluated.matrix_world @ vertex.co for vertex in evaluated.data.vertices])


def preserved_scene():
    result = {}
    scene = bpy.context.scene
    armature = bpy.data.objects["Armature"]
    for frame in SAMPLES:
        scene.frame_set(frame)
        result[frame] = {
            name: vertices(bpy.data.objects[name])
            for name in ("char1", "Eye.L", "Eye.R", "Mouth.Interior")
        }
        result[frame]["bones"] = np.array([bone.matrix[:] for bone in armature.pose.bones])
    return result


bpy.ops.wm.open_mainfile(filepath=str(BASE))
baseline = preserved_scene()
rest_bones = {bone.name: np.array(bone.matrix_local) for bone in bpy.data.objects["Armature"].data.bones}
source_hash = hashlib.sha256(BASE.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(TARGET))
candidate = preserved_scene()
checks = {}
errors = {}
for name in ("char1", "Eye.L", "Eye.R", "Mouth.Interior", "bones"):
    errors[name] = max(float(np.max(abs(candidate[frame][name] - baseline[frame][name]))) for frame in SAMPLES)
    checks["approved_" + name + "_unchanged"] = errors[name] < 1e-6
armature = bpy.data.objects["Armature"]
checks["rest_bones_unchanged"] = set(rest_bones) == set(armature.data.bones.keys()) and all(
    np.max(abs(np.array(armature.data.bones[name].matrix_local) - matrix)) < 1e-6
    for name, matrix in rest_bones.items()
)
tongue = bpy.data.objects["Tongue"]
poses = {}
for frame in range(1, 49):
    bpy.context.scene.frame_set(frame)
    positions = vertices(tongue)
    assert np.isfinite(positions).all(), ("nonfinite tongue", frame)
    poses[frame] = positions
def profile(positions):
    front = float(positions[:, 1].min())
    stations = np.linspace(.08, .90, 9)
    widths = []
    for station in stations:
        y = -.455 + (front + .455) * station
        distance = abs(positions[:, 1] - y)
        near = distance < max(.012, float(distance.min()) + .006)
        assert near.any(), ("missing tongue cross section", station)
        widths.append(float(np.ptp(positions[near, 0])))
    return widths

short_profile = profile(poses[10])
long_profile = profile(poses[20])
checks["short_tongue_tapers_toward_tip"] = max(np.diff(short_profile)) < .008
checks["long_tongue_has_no_distal_paddle"] = max(np.diff(long_profile)) < .008
checks["extended_shaft_stays_broad"] = min(long_profile[:5]) > .13
checks["long_tip_narrows"] = long_profile[-1] < .60 * long_profile[0]
checks["short_tongue_is_broad"] = short_profile[0] > .14
checks["short_tongue_curves_down"] = poses[10][:, 2].min() < .65
checks["shoot_extends_during_launch"] = poses[20][:, 1].min() < poses[10][:, 1].min() - .40
visible = (poses[10][:, 1] < -.51) & (poses[10][:, 1] > -.62)
whole_stretch_ratio = float(np.ptp(poses[20][visible, 1]) / np.ptp(poses[10][visible, 1]))
checks["visible_front_itself_elongates"] = whole_stretch_ratio > 2.5
checks["retraction_restores_curved_shape"] = np.max(abs(poses[23] - poses[10])) < 2e-6
checks["closing_retracts_tongue_inside"] = poses[1][:, 1].min() > -.47 and np.max(abs(poses[48] - poses[1])) < 2e-6
body_surface = BVHTree.FromPolygons(
    [Vector(point) for point in candidate[1]["char1"]],
    [list(polygon.vertices) for polygon in bpy.data.objects["char1"].data.polygons],
)
exposed = 0
for point in poses[1]:
    hit, _, _, _ = body_surface.ray_cast(Vector((point[0], -3, point[2])), Vector((0, 1, 0)))
    if hit is None or point[1] < hit.y - 2e-5:
        exposed += 1
checks["closed_tongue_occluded_by_face"] = exposed == 0
checks["normalized_weights"] = max(abs(sum(group.weight for group in vertex.groups) - 1) for vertex in tongue.data.vertices) < 2e-5
edges = {}
for face in tongue.data.polygons:
    ids = list(face.vertices)
    for left, right in zip(ids, ids[1:] + ids[:1]):
        key = tuple(sorted((left, right)))
        edges[key] = edges.get(key, 0) + 1
checks["closed_manifold_tongue"] = all(count == 2 for count in edges.values())
checks["source16_preserved"] = hashlib.sha256(BASE.read_bytes()).hexdigest() == source_hash
bpy.context.scene.frame_set(10)
stretch = armature.pose.bones["Tongue.Stretch"]
stretch.scale.y = 12
manual_launch = vertices(tongue)
stretch.scale.y = 1
checks["native_stretch_control_and_return"] = manual_launch[:, 1].min() < -1.05 and np.max(abs(vertices(tongue) - poses[10])) < 2e-6
head = armature.pose.bones["mixamorig:Head"]
head_basis = head.matrix_basis.copy()
old_head_world = armature.matrix_world @ head.matrix
head.matrix_basis = Matrix.Rotation(.15, 4, "Z") @ head_basis
followed = vertices(tongue)
delta = (armature.matrix_world @ head.matrix) @ old_head_world.inverted()
expected = np.array([delta @ Vector(point) for point in poses[10]])
head.matrix_basis = head_basis
checks["tongue_follows_head"] = np.max(abs(followed - expected)) < 2e-6
report = {
    "source": str(BASE), "source_sha256": source_hash, "target": str(TARGET),
    "checks": {name: bool(value) for name, value in checks.items()},
    "preserved_pose_max_errors_m": errors,
    "relaxed_profile_widths_m": short_profile,
    "extended_profile_widths_m": long_profile,
    "visible_front_length_ratio": whole_stretch_ratio,
    "closed_front_exposed_vertices": exposed,
    "relaxed_tongue_front_y_m": float(poses[10][:, 1].min()),
    "shot_tongue_front_y_m": float(poses[20][:, 1].min()),
    "tongue_frames_checked": 48, "preserved_pose_frames_checked": list(SAMPLES),
    "screen_changes": False, "responsive_regression": "N/A: Blender asset only; no application UI changed.",
}
name = "validation-before.json" if TARGET == BASE else "validation.json"
(OUT / name).write_text(json.dumps(report, indent=2))
failed = [name for name, passed in checks.items() if not passed]
print("WHOLE_TONGUE_CHECKS", json.dumps(report))
assert not failed, "Failed requirements: " + ", ".join(failed)
