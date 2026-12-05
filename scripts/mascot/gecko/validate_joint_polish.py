"""Fail the baseline, then check cleanup and preservation from saved files."""
import hashlib,json,sys
from pathlib import Path
import bpy,numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree
sys.path.insert(0,str(Path(__file__).resolve().parent))
from polish_common import OUT,SOURCE,DEST,pose,vertices
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
target=Path(args[0]) if args else DEST
label=args[1] if len(args)>1 else 'after'
before=json.loads((OUT/'measure-before.json').read_text())
current=json.loads((OUT/('measure-'+label+'.json')).read_text())
checks={};details={}
for name,old in before['deformation'].items():
    ratio=current['deformation'][name]['rms_m']/old['rms_m']
    # The displacement Laplacian also contains original surface curvature under
    # rigid rotation. Require a material reduction; verify facial cracks below
    # with an actual lip coincidence test instead of treating this as wrinkle %.
    checks[name+'_roughness_reduced']=ratio<.85
    details[name+'_roughness_ratio']=ratio
for side in ['L','R']:
    checks[side+'_eyelid_edge_rounded']=current['eyelids'][side]['max_kink_m']<before['eyelids'][side]['max_kink_m']*.65
    checks[side+'_eyelid_contacts_globe']=current['eyelids'][side]['rim_radius_range'][1]<current['eyelids'][side]['radius_m']-.0005

def read_scene(path):
    bpy.ops.wm.open_mainfile(filepath=str(path))
    a=bpy.data.objects['Armature'];o=bpy.data.objects['char1']
    a.animation_data.action=bpy.data.actions['Review_Mouth_Tongue_Smooth']
    data={'rest_bones':{b.name:np.array(b.matrix_local) for b in a.data.bones},
          'uv':np.array([l.uv[:] for l in o.data.uv_layers.active.data]),
          'faces':np.array([p.vertices[:] for p in o.data.polygons]),
          'rest':np.array([v.co[:] for v in o.data.vertices]),'animation':{}}
    for frame in [1,5.4,7.5,10,12,15,20,29,48]:
        bpy.context.scene.frame_set(int(frame),subframe=frame%1)
        data['animation'][frame]={name:vertices(bpy.data.objects[name]) for name in ['char1','Eye.L','Eye.R','Tongue','Mouth.Interior']}
        data['animation'][frame]['bones']=np.array([p.matrix[:] for p in a.pose.bones])
    # Closed lips must remain coincident while the head itself turns/tilts.
    uu,ii,cc=np.unique(np.round(data['rest'],6),axis=0,return_inverse=True,return_counts=True)
    groups=[np.flatnonzero(ii==i) for i in np.flatnonzero((cc>1)&(uu[:,2]>.72*100)&(uu[:,2]<.78*100)&(uu[:,1]<-.24*100))]
    data['closed_lip_gaps']={}
    for name in ['head-turn','head-down','neck-bend']:
        pose(name);coords=vertices(o)
        data['closed_lip_gaps'][name]=max(float(np.linalg.norm(np.ptp(coords[ids],axis=0))) for ids in groups)
    data['image_signatures']={im.name:hashlib.sha256(im.packed_file.data).hexdigest() for im in bpy.data.images if im.packed_file}
    return data
old=read_scene(SOURCE);new=read_scene(target)
checks['rest_bones_unchanged']=old['rest_bones'].keys()==new['rest_bones'].keys() and all(np.max(abs(v-new['rest_bones'][k]))<1e-7 for k,v in old['rest_bones'].items())
checks['faces_unchanged']=np.array_equal(old['faces'],new['faces'])
checks['original_packed_textures_unchanged']=old['image_signatures']==new['image_signatures']
for name,gap in new['closed_lip_gaps'].items():
    checks[name+'_closed_lips_stay_joined']=gap<.00005
    details[name+'_lip_gap_before_m']=old['closed_lip_gaps'][name]
    details[name+'_lip_gap_after_m']=gap
uvchanged=np.max(abs(old['uv']-new['uv']),axis=1)>1e-7
loopvertices=np.array([l.vertex_index for l in bpy.data.objects['char1'].data.loops])
uvrest=old['rest'][loopvertices[uvchanged]]*.01
checks['uv_edits_only_inner_eyelid_band']=bool(np.all((uvrest[:,2]>.78)&(uvrest[:,1]<-.24)))
unchanged=np.max(abs(old['rest']-new['rest']),axis=1)<1e-7
boundary=np.concatenate([np.load(OUT/('eye-loop-'+side+'-before.npy')) for side in ['L','R']])
kd=KDTree(len(boundary))
for i,p in enumerate(boundary):kd.insert(Vector(p),i)
kd.balance()
max_band_distance=max((kd.find(Vector(p*.01))[2] for p in old['rest'][~unchanged]),default=0)
details['rest_edit_max_distance_from_original_eyelid_m']=max_band_distance
checks['rest_edits_local_to_eye_band']=max_band_distance<.02105
for name in ['char1','Eye.L','Eye.R','Tongue','Mouth.Interior','bones']:
    error=max(float(np.max(abs(old['animation'][f][name][unchanged] - new['animation'][f][name][unchanged]))) if name=='char1' else float(np.max(abs(old['animation'][f][name]-new['animation'][f][name]))) for f in old['animation'])
    details[name+'_preserved_animation_error_m']=error
    checks[name+'_animation_preserved']=error<3e-6
checks['source_sha_preserved']=hashlib.sha256(SOURCE.read_bytes()).hexdigest()==before['sha256']
o=bpy.data.objects['char1']
checks['normalized_nonnegative_weights']=max(abs(sum(g.weight for g in v.groups)-1) for v in o.data.vertices)<2e-6 and all(g.weight>=0 for v in o.data.vertices for g in v.groups)
checks['saved_file_reloaded']=bpy.data.filepath==str(target.resolve())
if target.resolve()!=SOURCE.resolve():
    timeline=json.loads((OUT/'review-timeline.json').read_text());a=bpy.data.objects['Armature']
    review=bpy.data.actions[timeline['review_action']]
    review_error=0
    for name,frame in timeline['joint_peaks'].items():
        pose(name);expected=vertices(o)
        a.animation_data.action=review;bpy.context.scene.frame_set(frame)
        review_error=max(review_error,float(np.max(abs(vertices(o)-expected))))
    details['one_click_review_pose_error_m']=review_error
    checks['one_click_review_matches_tested_poses']=review_error<3e-6
    a.animation_data.action=review
    for frame,original in [(timeline['mouth_peak'],10),(timeline['mouth_returned'],15),(timeline['mouth_closed'],29)]:
        bpy.context.scene.frame_set(frame)
        checks['review_tongue_matches_original_'+str(original)]=bool(np.max(abs(vertices(bpy.data.objects['Tongue'])-old['animation'][original]['Tongue']))<3e-6)
report={'source':str(SOURCE),'target':str(target),'checks':checks,'details':details,'passed':all(checks.values()),'responsive_impact':'N/A: Blender-only asset, no app view or deploy changed.'}
(OUT/('validation-'+label+'.json')).write_text(json.dumps(report,indent=2))
print(json.dumps(report));assert all(checks.values()),[k for k,v in checks.items() if not v]
