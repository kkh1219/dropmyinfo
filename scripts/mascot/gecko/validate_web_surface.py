"""Compare decimated/pruned surfaces to approved poses; capture export ground truth."""
import sys,json,hashlib
from pathlib import Path
import bpy,numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0,str(Path(__file__).resolve().parent))
from web_common import ROOT,SOURCE,DEST,OUT,MESHES,reset,positions,frame,mesh_stats

FRAMES=[1,8.5,16,34,46,69,76,99,106,136,166,196,231,241,260,280,310,341,361,381,
        392,396.4,398.5,401,403,406,420,439,451,473.5,496,518.5,541]
OUT.mkdir(exist_ok=True,parents=True)
original={};faces={};hash_before=hashlib.sha256(SOURCE.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
a=reset();a.animation_data.action=bpy.data.actions['Review_Fullbody_And_Connected_Tail']
for n in MESHES:
    o=bpy.data.objects[n];o.data.calc_loop_triangles();faces[n]=np.array([p.vertices[:] for p in o.data.loop_triangles])
for f in FRAMES:
    if f>439:continue
    frame(f);original[f]={n:positions(n) for n in MESHES}

bpy.ops.wm.open_mainfile(filepath=str(DEST));a=reset();a.animation_data.action=bpy.data.actions['Web_Master']
data={};deviation={n:0.0 for n in MESHES};details=[]
for n in MESHES:
    o=bpy.data.objects[n];o.data.calc_loop_triangles();data[n+'__faces']=np.array([p.vertices[:] for p in o.data.loop_triangles])
    names=list(a.data.bones.keys());w=np.zeros((len(o.data.vertices),len(names)),np.float32)
    for v in o.data.vertices:
        for g in v.groups:
            group=o.vertex_groups[g.group].name
            if group in names:w[v.index,names.index(group)]=g.weight
    data[n+'__weights']=w
for i,f in enumerate(FRAMES):
    frame(f)
    for n in MESHES:
        pos=positions(n);data[f'{n}__{i}']=pos.astype(np.float32)
        if f>439:continue
        prev=original[f][n];oldfaces=faces[n];newfaces=data[n+'__faces']
        oldtree=BVHTree.FromPolygons([Vector(v) for v in prev],oldfaces.tolist(),all_triangles=True)
        newtree=BVHTree.FromPolygons([Vector(v) for v in pos],newfaces.tolist(),all_triangles=True)
        # Deterministic evenly spaced surface vertices, including all tail roots
        # and a reverse sample to detect erased details.
        newids=np.unique(newfaces)[::5];oldids=np.unique(oldfaces)[::10]
        error=max(max(oldtree.find_nearest(Vector(v))[3] for v in pos[newids]),
                  max(newtree.find_nearest(Vector(v))[3] for v in prev[oldids]))
        deviation[n]=max(deviation[n],float(error))
        details.append({'frame':f,'mesh':n,'bidirectional_sample_max_m':float(error)})
    print('Surface checked',f,flush=True)
np.savez_compressed(OUT/'expected.npz',**data)
calibration=json.loads((ROOT/'docs/history/evidence/gecko-tail-orbit/build.json').read_text())['calibration']
(OUT/'samples.json').write_text(json.dumps({'frames':FRAMES,'meshes':MESHES,'bones':names,'fps':30,'tail_calibration':calibration},indent=2))
checks={'body_surface_under_2mm':deviation['char1']<.002,
        'eye_surfaces_under_point35mm':max(deviation[n] for n in ['Eye.L','Eye.R'])<.00035,
        'interior_surface_under_2mm':deviation['Mouth.Interior']<.002,
        'tongue_surface_exact':deviation['Tongue']<1e-6,
        'source_preserved':hashlib.sha256(SOURCE.read_bytes()).hexdigest()==hash_before,
        'no_detached_tail':'Tail.Surface' not in bpy.data.objects and 'Tail.Spin' not in a.data.bones}
report={'checks':checks,'surface_max_deviation_m':deviation,'pose_samples':details,'stats':mesh_stats()}
(OUT/'surface-validation.json').write_text(json.dumps(report,indent=2));print(json.dumps({'checks':checks,'deviation':deviation}))
assert all(checks.values()),checks
