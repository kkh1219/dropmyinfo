"""Reduce geometry/textures, measure skin pruning, and bake a web master timeline."""
import sys, json, hashlib, math
from pathlib import Path
import bpy, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform
sys.path.insert(0, str(Path(__file__).resolve().parent))
from web_common import ROOT, SOURCE, DEST, OUT, MESHES, mesh_stats, reset, positions, frame, curves
from tail_orbit import calibrate, controls_for, RADIUS, CONTROLS
from fit_web_weights import fit

OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
source_hash = hashlib.sha256(SOURCE.read_bytes()).hexdigest()
before = mesh_stats()
baseline = {'triangles_under_150k': sum(r['triangles'] for r in before.values()) < 150000,
            'four_influences': all(r['max_influences'] <= 4 for r in before.values()),
            'textures_at_most_2048': all(max(i.size) <= 2048 for i in bpy.data.images),
            'standalone_constant_orbit_loop': 'Tail_Orbit_Loop' in bpy.data.actions}
(OUT / 'validation-before.json').write_text(json.dumps({'checks': baseline, 'stats': before}, indent=2))
assert not all(baseline.values()), 'The baseline must demonstrate unmet web export requirements'

# Compare four-weight pruning against the original at accepted extreme poses.
a = reset()
samples = [1, 16, 46, 76, 106, 136, 166, 196, 241, 267, 297, 321, 401, 406, 420]
a.animation_data.action = bpy.data.actions['Review_Fullbody_And_Connected_Tail']
reference = {}
matrices = {n: [] for n in MESHES}
for f in samples:
    frame(f)
    reference[f] = {n: positions(n) for n in MESHES}
    for n in MESHES:
        o = bpy.data.objects[n]
        matrices[n].append({b.name: np.array(a.matrix_world @ a.pose.bones[b.name].matrix @ b.matrix_local.inverted() @ a.matrix_world.inverted() @ o.matrix_world) for b in a.data.bones})
frame(1)
reset(); frame(1)
pruning = {n: 0.0 for n in MESHES}

# Collapse only the static meshes. Tongue topology/morph targets remain exact.
# UV and material interpolation are handled by Blender's QEM modifier.
surface_error = {}
for name, ratio in [('char1', .45), ('Eye.L', .5), ('Eye.R', .5), ('Mouth.Interior', .65)]:
    o = bpy.data.objects[name]
    old = positions(name)
    group_count = len(o.vertex_groups)
    old_weights = np.zeros((len(old),group_count))
    for v in o.data.vertices:
        for g in v.groups: old_weights[v.index,g.group] = g.weight
    used_old = sorted({i for p in o.data.polygons for i in p.vertices})
    o.data.calc_loop_triangles()
    old_faces = np.array([p.vertices[:] for p in o.data.loop_triangles])
    tree = BVHTree.FromPolygons([Vector(v) for v in old], old_faces.tolist(), all_triangles=True)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    mod = o.modifiers.new('Web surface reduction', 'DECIMATE'); mod.ratio = ratio
    mod.use_collapse_triangulate = True
    # Keep reduction in rest space, before deformation.
    bpy.ops.object.modifier_move_up(modifier=mod.name)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    new = positions(name)
    used_new = sorted({i for p in o.data.polygons for i in p.vertices})
    error = max(tree.find_nearest(Vector(v))[3] for v in new[used_new])
    # Reverse sampling detects erased protrusions as well as retained-vertex error.
    ntree = BVHTree.FromPolygons([Vector(v) for v in new], [p.vertices[:] for p in o.data.polygons])
    reverse = max(ntree.find_nearest(Vector(v))[3] for v in old[used_old])
    surface_error[name] = {'forward_m': float(error), 'reverse_m': float(reverse)}
    assert max(error, reverse) < (.00035 if name.startswith('Eye.') else .0015), surface_error
    # Fit AFTER collapse: interpolating already-pruned weights can reintroduce
    # >4 bones and lose their cancellation. Map the new vertices onto source
    # triangles, and fit the same barycentric points throughout the poses.
    if not name.startswith('Eye.'):
        target_poses = [np.empty_like(new) for _ in samples]
        for vi, v in enumerate(new):
            vertex_weights = np.zeros(group_count)
            for g in o.data.vertices[vi].groups: vertex_weights[g.group] = g.weight
            candidates = tree.find_nearest_range(Vector(v),.0005)
            if not candidates: candidates = [tree.find_nearest(Vector(v))]
            best = None
            for near, _, face_id, dist in candidates:
                tri = old_faces[face_id];p, q, r = (Vector(old[j]) for j in tri)
                bary = np.array(barycentric_transform(near,p,q,r,Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1))))
                # Closed upper/lower lips can occupy the same coordinates.
                # Their skin binding distinguishes the two source surfaces.
                score = dist + .1*np.linalg.norm(bary @ old_weights[tri]-vertex_weights)
                if best is None or score < best[0]: best = (score,near,face_id,bary)
            _,near,face_id,bary = best
            tri = old_faces[face_id];p, q, r = (Vector(old[j]) for j in tri)
            for j, f in enumerate(samples):
                target_poses[j][vi] = bary @ reference[f][name][tri] + v-np.array(near)
        # Loose, non-surface vertices have no visible role; retain their original
        # skin targets rather than forcing a projection onto the nearby skin.
        for vi in set(range(len(new)))-set(used_new):
            nearest = int(np.linalg.norm(old-new[vi],axis=1).argmin())
            for j, f in enumerate(samples): target_poses[j][vi] = reference[f][name][nearest]
        fit(o, matrices[name], target_poses)
        a.animation_data.action = bpy.data.actions['Review_Fullbody_And_Connected_Tail']
        for j, f in enumerate(samples):
            frame(f)
            actual=positions(name);errs=np.linalg.norm(actual[used_new]-target_poses[j][used_new],axis=1)
            err=float(errs.max())
            if err>pruning[name]:
                vi=used_new[int(errs.argmax())]
                print('Fit debug',name,f,vi,err,'actual',actual[vi].tolist(),'target',target_poses[j][vi].tolist(),
                      'groups',[(o.vertex_groups[g.group].name,g.weight) for g in o.data.vertices[vi].groups],flush=True)
            pruning[name] = max(pruning[name],err)
        reset();frame(1)
print('Fitted weight error:', pruning, flush=True)
assert max(pruning.values()) < .0015, pruning

# glTF additive targets all reference Basis. Express the chained extension as
# Basis + (extension - relaxed), retaining the exact Blender deformation.
keys = bpy.data.objects['Tongue'].data.shape_keys.key_blocks
for key in list(keys)[1:]:
    if key.relative_key != keys[0]:
        basis = np.array([p.co[:] for p in keys[0].data])
        relative = np.array([p.co[:] for p in key.relative_key.data])
        coords = np.array([p.co[:] for p in key.data])
        key.data.foreach_set('co',(basis+coords-relative).astype(np.float32).ravel())
        key.relative_key = keys[0]

# Preserve full round iris resolution; resize only 4096px material maps.
# JPEG is restricted to base color. Normal/roughness stay lossless PNG.
textures = []
for im in list(bpy.data.images):
    if max(im.size) <= 2048: continue
    im.scale(2048, 2048)
    is_color = im.name == 'texture_0'
    path = OUT / (im.name + ('.jpg' if is_color else '.png'))
    im.filepath_raw = str(path); im.file_format = 'JPEG' if is_color else 'PNG'; im.save()
    small = bpy.data.images.load(str(path), check_existing=False); small.name = im.name + '_Web2048'; small.pack()
    small.colorspace_settings.name = im.colorspace_settings.name
    for mat in bpy.data.materials:
        if mat.use_nodes:
            for node in mat.node_tree.nodes:
                if node.type == 'TEX_IMAGE' and node.image == im: node.image = small
    textures.append({'source': im.name, 'output': small.name, 'size': list(small.size), 'format': small.file_format})
    bpy.data.images.remove(im)

# Add a constant-speed, fixed-root cycle without takeoff/landing for web looping.
a = reset(); calibration = calibrate(); reset()
loop = bpy.data.actions.new('Tail_Orbit_Loop'); loop.use_fake_user = True; a.animation_data.action = loop
for f in range(1, 92):
    theta = 2*math.pi*(f-1)/90
    controls_for(RADIUS*np.array([math.cos(theta), math.sin(theta)]), calibration)
    for n, _ in CONTROLS: a.pose.bones[n].keyframe_insert('rotation_quaternion', frame=f, group=n)
for c in curves(loop):
    for k in c.keyframe_points: k.interpolation = 'LINEAR'

# A single master scene gives skin and driven shape keys identical sample times.
master = bpy.data.actions['Review_Fullbody_And_Connected_Tail'].copy()
master.name = 'Web_Master'; master.use_fake_user = True
a.animation_data.action = master
for f in [439, 450]:
    for n, _ in CONTROLS:
        a.pose.bones[n].rotation_quaternion = (1,0,0,0)
        a.pose.bones[n].keyframe_insert('rotation_quaternion',frame=f,group=n)
for c in curves(loop):
    for k in c.keyframe_points:
        a.path_resolve(c.data_path)[c.array_index] = k.co.y
        a.keyframe_insert(c.data_path, index=c.array_index, frame=k.co.x+450, group='Tail orbit loop')
# Remove inherited hover height at the isolated loop.
for f in [439, 450, 451, 541]:
    a.location = (0, 0, 0); a.keyframe_insert('location', frame=f, group='Hover')
for c in curves(master):
    for k in c.keyframe_points:
        if k.co.x >= 450: k.interpolation = 'LINEAR'
scene = bpy.context.scene
scene.frame_start, scene.frame_end, scene.render.fps = 1, 541, 30
frame(1)
after = mesh_stats()
assert sum(r['triangles'] for r in after.values()) < 150000, after
assert all(r['max_influences'] <= 4 for r in after.values()), after
assert 'Tail.Surface' not in bpy.data.objects and 'Tail.Spin' not in a.data.bones
bpy.ops.wm.save_as_mainfile(filepath=str(DEST), compress=True)
report = {'source': str(SOURCE.relative_to(ROOT)), 'source_sha256': source_hash,
          'checkpoint': str(DEST.relative_to(ROOT)), 'before': before, 'after': after,
          'fitted_skin_deviation_from_source_triangle_targets_m': pruning, 'rest_surface_deviation': surface_error,
          'textures': textures, 'tongue_topology_preserved': True,
          'master_frames': [1,541], 'fps': 30, 'source_preserved': hashlib.sha256(SOURCE.read_bytes()).hexdigest() == source_hash}
(OUT/'build.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report))
