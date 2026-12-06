"""Measure actual combined poses and all tail rotation quadrants before editing."""
import sys,json,hashlib
from pathlib import Path
import bpy,numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0,str(Path(__file__).resolve().parent))
from fullbody_common import OUT,SOURCE,DEST,CASES,apply_case,vertices,weights,skin_objects,skin_vertices
args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
target = Path(args[0]) if args else SOURCE
label = args[1] if len(args)>1 else 'before'
OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(target)); apply_case('neutral')
o = bpy.data.objects['char1'];objects=skin_objects();r=skin_vertices();w=np.concatenate([weights(m) for m in objects]);names=list(o.vertex_groups.keys())
faces=[];tags=[];offset=0
for tag,m in enumerate(objects):
    faces.append(np.array([p.vertices[:] for p in m.data.polygons])+offset);tags.extend([tag]*len(m.data.vertices));offset+=len(m.data.vertices)
f=np.concatenate(faces)
tailweight = w[:,[i for i,n in enumerate(names) if n.startswith('Tail.')]].sum(1)
tail = tailweight>.995; fixed = tailweight<1e-7
attachment=(tailweight>1e-6)&(r[:,1]>.06)&(r[:,1]<.14)
root_rest=np.array(bpy.data.objects['Armature'].matrix_world@bpy.data.objects['Armature'].data.bones['Tail.01'].head_local)
rest_radius=np.linalg.norm((r-root_rest)[:,[0,2]],axis=1)
attachment&=rest_radius>.025
restareas = np.linalg.norm(np.cross(r[f[:,1]]-r[f[:,0]],r[f[:,2]]-r[f[:,0]]),axis=1)
unique,inv,count = np.unique(np.c_[np.round(r,6),(w[:,names.index('Jaw')]>.001).astype(int),np.array(tags)],axis=0,return_inverse=True,return_counts=True)
shared = [np.flatnonzero(inv==i) for i in np.flatnonzero(count>1)]
cases={}; neutral=r.copy()
for name in [*CASES,*['spin-'+str(i) for i in range(0,361,30)]]:
    a=apply_case(name); posed=skin_vertices(); motion=np.linalg.norm(posed-neutral,axis=1)
    area=np.linalg.norm(np.cross(posed[f[:,1]]-posed[f[:,0]],posed[f[:,2]]-posed[f[:,0]]),axis=1)
    seam=max(float(np.linalg.norm(np.ptp(posed[ids],axis=0))) for ids in shared)
    # A closed socket intentionally overlaps only inside the attachment.
    collision_tail=tail&(r[:,1]>.14)
    td=f[np.all(collision_tail[f],axis=1)]; bd=f[np.all(fixed[f],axis=1)]
    ttree=BVHTree.FromPolygons([Vector(p) for p in posed],td.tolist())
    btree=BVHTree.FromPolygons([Vector(p) for p in posed],bd.tolist())
    overlap=len(ttree.overlap(btree))
    case={'finite':bool(np.isfinite(posed).all()),'shared_surface_max_gap_m':seam,'tail_body_intersecting_triangle_pairs':overlap,
          'min_height_m':float(posed[:,2].min()),'tail_min_height_m':float(posed[tail,2].min()),
          'new_area_collapse_faces':int(((area/np.maximum(restareas,1e-20)<.03)&(restareas>1e-8)).sum()),
          'tail_motion_m':float(motion[tail].max()),'fixed_skin_motion_minus_root_m':float(np.linalg.norm((posed-neutral-np.array(a.location))[fixed],axis=1).max())}
    cases[name]=case
    collapse=(area/np.maximum(restareas,1e-20)<.03)&(restareas>1e-8)
    case['exposed_tail_area_collapse_faces']=int((collapse&(r[f].mean(1)[:,1]>.06)).sum())
    # Distinguish internal attachment compression from visible collapsed skin.
    visible=[]
    if collapse.any():
        tree=BVHTree.FromPolygons([Vector(p) for p in posed],f.tolist())
        directions=[Vector((x,y,z)).normalized() for x,y,z in [(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1),(1,1,1),(-1,1,1),(1,-1,1),(-1,-1,1)]]
        for fi in np.flatnonzero(collapse):
            center=Vector(posed[f[fi]].mean(0))
            for direction in directions:
                _,_,hit,_=tree.ray_cast(center+direction*3,-direction,4)
                if hit==int(fi):visible.append(int(fi));break
    case['collapsed_faces_visible_from_10_directions']=len(visible)
    if name.startswith('spin-'):
        root=np.array(a.matrix_world@a.data.bones['Tail.01'].head_local)
        radial=np.linalg.norm((posed-root)[:,[0,2]],axis=1)
        case['attachment_min_radial_ratio']=float(np.min(radial[attachment]/rest_radius[attachment]))
apply_case('neutral')
rep={'target':str(target),'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'cases':cases,
     'body_vertices':len(r),'body_triangles':len(f),'bones':len(a.data.bones),'max_influences':int((w>1e-7).sum(1).max()),
     'vertices_over_4_influences':int(((w>1e-7).sum(1)>4).sum()),'vertices_over_8_influences':int(((w>1e-7).sum(1)>8).sum())}
if label=='after':
    preflight={'status':'Blender review only; user visual approval and web export pending',
               'objects':[{'name':m.name,'vertices':len(m.data.vertices),'triangles':sum(len(p.vertices)-2 for p in m.data.polygons),'morph_targets':list(m.data.shape_keys.key_blocks.keys()) if m.data.shape_keys else []} for m in bpy.data.objects if m.type=='MESH'],
               'packed_images':[{'name':im.name,'size':list(im.size),'packed':bool(im.packed_file)} for im in bpy.data.images if im.type=='IMAGE'],
               'max_skin_influences':rep['max_influences'],'vertices_over_8_influences':rep['vertices_over_8_influences'],
               'required_before_web':['Reduce triangles and compare silhouette/eyes/mouth/tail','Choose and validate 4/8 influence pruning against saved poses','Bake tongue morph drivers into exported actions','Retain Tail.Spin or bake its inherited transform into Tail.01','Export Tail.Surface and the closed socket as separate skinned parts','Verify repeated 360 turns, morph timing and material appearance after GLB reload','Run RWD-001 when connected to an app view'],
               'runtime_spin_contract':{'control':'Tail.Spin','angle':'local Euler Y radians','tail_mesh':'Tail.Surface','hover_height_m':.30},
               'production_changed':False,'ai_calls':False}
    (OUT/'web-export-preflight.json').write_text(json.dumps(preflight,indent=2))
(OUT/('inspection-'+label+'.json')).write_text(json.dumps(rep,indent=2));print(json.dumps(rep))
