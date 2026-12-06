"""Check full-body/rotation failures and preserve the approved 19th checkpoint."""
import sys,json,hashlib,math
from pathlib import Path
import bpy,numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parent))
from fullbody_common import OUT,SOURCE,DEST,reset,apply_case,vertices,weights,skin_objects,skin_vertices
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
target=Path(args[0]) if args else DEST
label=args[1] if len(args)>1 else 'after'
report=json.loads((OUT/('inspection-'+label+'.json')).read_text());checks={};details={}
for name,case in report['cases'].items():
    checks[name+'_finite']=case['finite']
    checks[name+'_shared_seams_closed']=case['shared_surface_max_gap_m']<1e-6
    checks[name+'_clears_floor']=case['min_height_m']>=-1e-5
    checks[name+'_tail_body_surface_no_intersection']=case['tail_body_intersecting_triangle_pairs']==0
    checks[name+'_no_exposed_tail_collapse']=case['exposed_tail_area_collapse_faces']==0
    if 'collapsed_faces_visible_from_10_directions' in case:
        checks[name+'_no_visible_collapsed_skin']=case['collapsed_faces_visible_from_10_directions']==0
    if name.startswith('spin-'):
        checks[name+'_body_not_pulled']=case['fixed_skin_motion_minus_root_m']<1e-6
        checks[name+'_exposed_root_keeps_volume']=case['attachment_min_radial_ratio']>.50

def read_scene(path):
    bpy.ops.wm.open_mainfile(filepath=str(path));a=reset();o=bpy.data.objects['char1']
    objects=skin_objects();source_ids=[];uv_ids=[];uvs=[];coords=[];faces=[];offset=0;newpoints=[]
    for m in objects:
        at=m.data.attributes.get('source_vertex')
        ids=np.array([x.value for x in at.data]) if at else np.arange(len(m.data.vertices))
        source_ids.extend(ids);coords.extend([v.co[:] for v in m.data.vertices])
        if at:newpoints.extend([m.data.vertices[i].co[:] for i in np.flatnonzero((ids<0)&(np.arange(len(ids))<len(ids)-1))])
        lat=m.data.attributes.get('source_loop')
        uv_ids.extend([x.value for x in lat.data] if lat else np.arange(len(m.data.loops)))
        uvs.extend([v.uv[:] for v in m.data.uv_layers.active.data])
        faces.extend((np.array([p.vertices[:] for p in m.data.polygons])+offset).tolist());offset+=len(m.data.vertices)
    source_ids=np.array(source_ids);coords=np.array(coords);faces=np.array(faces);uv_ids=np.array(uv_ids);uvs=np.array(uvs)
    N=int(source_ids.max())+1;valid=source_ids>=0
    mapped=np.full((N,3),np.nan);mapped[source_ids[valid]]=coords[valid]
    mappedw=np.zeros((N,len(o.vertex_groups)));mappedw[source_ids[valid]]=np.concatenate([weights(m) for m in objects])[valid]
    data={'rest':mapped,'uv':uvs,'uv_ids':uv_ids,'source_ids':source_ids,'mapped_faces':source_ids[faces],
          'faces':faces,'weights':mappedw,'groups':list(o.vertex_groups.keys()),'new_outer_points':newpoints,
          'images':{im.name:hashlib.sha256(im.packed_file.data).hexdigest() for im in bpy.data.images if im.packed_file},
          'bones':{b.name:np.array(b.matrix_local) for b in a.data.bones},'poses':{}}
    a.animation_data.action=bpy.data.actions['Review_Mouth_Tongue_Smooth']
    for frame in [1,5.4,7.5,10,12,15,29,48]:
        bpy.context.scene.frame_set(int(frame),subframe=frame%1)
        mappedpos=np.full((N,3),np.nan);mappedpos[source_ids[valid]]=skin_vertices()[valid]
        data['poses'][frame]={name:vertices(bpy.data.objects[name]) for name in ['Eye.L','Eye.R','Tongue','Mouth.Interior']}
        data['poses'][frame]['char1']=mappedpos
    return data
old=read_scene(SOURCE);new=read_scene(target);a=bpy.data.objects['Armature']
used=np.unique(old['faces'])
checks['approved_outer_vertices_retained']=bool(np.array_equal(old['rest'][used],new['rest'][used]))
corner=new['uv_ids']>=0
checks['original_corner_uv_retained']=bool(np.array_equal(new['uv'][corner],old['uv'][new['uv_ids'][corner]]))
sourcefaces=old['mapped_faces'];points=old['rest'][sourcefaces]
split=(points[:,:,1].min(1)<2)&(points[:,:,1].max(1)>2)&(points[:,:,2].max(1)<60)
expected={tuple(sorted(f)) for f in sourcefaces[~split]}
actual={tuple(sorted(f)) for f in new['mapped_faces'][np.all(new['mapped_faces']>=0,axis=1)]}
checks['outer_triangles_preserved_except_socket_cut']=expected==actual
checks['packed_textures_unchanged']=old['images']==new['images']
rest_error=max(float(np.max(abs(m-new['bones'][n])))*float(a.scale.x) for n,m in old['bones'].items())
checks['old_bones_preserved_within_1um']=rest_error<1e-6;details['old_rest_matrix_roundtrip_scaled_error']=rest_error
checks['horizontal_tail_spin_control']='Tail.Spin' in a.data.bones and a.data.bones['Tail.01'].parent.name=='Tail.Spin' and not a.data.bones['Tail.Spin'].use_deform
beta=old['weights'][:,[i for i,n in enumerate(old['groups']) if n.startswith('Tail.')]].sum(1)
changed=np.max(abs(new['weights']-old['weights']),axis=1)>2e-6
changed&=np.isin(np.arange(len(changed)),used)
checks['weights_edited_only_flexible_tail_attachment']=bool(np.all((beta[changed]>1e-7)&(beta[changed]<1-1e-7)))
checks['normalized_nonnegative_weights']=bool(np.max(abs(new['weights'][used].sum(1)-1))<2e-6 and new['weights'][used].min()>=0)
for name in ['char1','Eye.L','Eye.R','Tongue','Mouth.Interior']:
    error=max(float(np.max(abs(new['poses'][frame][name][used]-old['poses'][frame][name][used]))) if name=='char1' else float(np.max(abs(new['poses'][frame][name]-old['poses'][frame][name]))) for frame in old['poses'])
    checks[name+'_approved_mouth_animation_preserved']=error<3e-6;details[name+'_mouth_animation_max_error_m']=error
checks['approved_19_source_hash_preserved']=hashlib.sha256(SOURCE.read_bytes()).hexdigest()==json.loads((OUT/'inspection-before.json').read_text())['sha256']
tail=bpy.data.objects.get('Tail.Surface')
closed=False
if tail:
    co=np.array([v.co[:] for v in tail.data.vertices]);_,iv=np.unique(np.round(co,5),axis=0,return_inverse=True)
    tf=iv[np.array([p.vertices[:] for p in tail.data.polygons])]
    edges=np.sort(np.concatenate([tf[:,[0,1]],tf[:,[1,2]],tf[:,[2,0]]]),axis=1)
    _,counts=np.unique(edges,axis=0,return_counts=True);closed=bool(np.all(counts==2))
    details['tail_welded_nonmanifold_edges']=int((counts!=2).sum())
checks['separate_tail_is_closed']=closed

if target.resolve()!=SOURCE.resolve() and (OUT/'timeline.json').exists():
    timeline=json.loads((OUT/'timeline.json').read_text());review=bpy.data.actions.get(timeline['review_action']);flight=bpy.data.actions.get(timeline['flight_action'])
    checks['saved_review_and_flight_actions']=review is not None and flight is not None
    max_pose_error=0
    for name,frame in timeline['gesture_peaks'].items():
        apply_case(name);expected=skin_vertices()
        a.animation_data.action=review;bpy.context.scene.frame_set(frame)
        max_pose_error=max(max_pose_error,float(np.max(abs(skin_vertices()-expected))))
    checks['one_click_gestures_match_checked_poses']=max_pose_error<3e-6;details['review_pose_max_error_m']=max_pose_error
    reset();a.animation_data.action=flight
    flight_coords={};min_height=1e9;angles=[]
    for frame in np.arange(1,171.01,.5):
        bpy.context.scene.frame_set(int(frame),subframe=frame%1)
        pos=skin_vertices();min_height=min(min_height,float(pos[:,2].min()))
        assert np.isfinite(pos).all()
        angles.append(float(a.pose.bones['Tail.Spin'].rotation_euler.y))
        if frame in [1,171]:flight_coords[frame]=pos
    checks['whole_flight_subframes_clear_floor']=min_height>-1e-5;details['whole_flight_min_height_m']=min_height
    checks['flight_returns_to_original_surface']=float(np.max(abs(flight_coords[171]-flight_coords[1])))<3e-6
    checks['three_full_rotations_without_reverse']=abs(angles[-1]-angles[0]-6*math.pi)<1e-5 and min(np.diff(angles))>-1e-6
    checks['approved_joint_review_action_retained']='Review_Joints_And_Approved_Tongue' in bpy.data.actions
    a.animation_data.action=review
    for frame,reference in [(timeline['mouth_peak'],10),(timeline['mouth_return'],15),(timeline['mouth_closed'],29)]:
        bpy.context.scene.frame_set(frame)
        checks['appended_tongue_matches_19_'+str(reference)]=bool(np.max(abs(vertices(bpy.data.objects['Tongue'])-old['poses'][reference]['Tongue']))<3e-6)

checks={k:bool(v) for k,v in checks.items()}
result={'source':str(SOURCE),'target':str(target),'checks':checks,'details':details,'passed':all(checks.values()),
        'scope':'Blender full-body/flight review only; web export, RWD and production deployment remain separate.'}
(OUT/('validation-'+label+'.json')).write_text(json.dumps(result,indent=2));print(json.dumps(result));assert all(checks.values()),[k for k,v in checks.items() if not v]
