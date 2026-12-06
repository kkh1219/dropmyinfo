"""Validate actual Three.js playback against saved Blender surface samples."""
import sys,json,io,hashlib
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parent))
from gltf_io import read,accessor
ROOT=Path(__file__).resolve().parents[3];OUT=ROOT/'test-results/gecko-web-export'
GLB=ROOT/'assets/mascot/export/gecko-22-web.glb'
ALIASES={'char1':'char1','EyeL_1':'Eye.L','EyeR_1':'Eye.R','MouthInterior':'Mouth.Interior','Tongue':'Tongue'}
manifest=json.loads((OUT/'three-samples.json').read_text());plan=json.loads((OUT/'samples.json').read_text())
expected=np.load(OUT/'expected.npz');maps={};details=[];errors={n:0. for n in plan['meshes']}
def points(row):return np.fromfile(OUT/row['file'],dtype='<f4').reshape(-1,3)
for row in manifest['samples']:
    n=ALIASES[row['mesh']]
    if row['clip']=='Fullbody_Review' and row['frame']==1:
        ref=expected[f'{n}__0']
        binding=next(b for b in manifest['bindings'] if b['mesh']==row['mesh'])
        weights=np.fromfile(OUT/binding['file'],dtype='<f4').reshape(-1,len(plan['bones']))
        ref_weights=expected[n+'__weights'].copy()
        ref_weights/=np.maximum(ref_weights.sum(axis=1,keepdims=True),1e-20)
        ref_features=np.column_stack([ref,.1*ref_weights])
        features=np.column_stack([points(row),.1*weights])
        dist,ids=cKDTree(ref_features).query(features);maps[n]=ids
        if dist.max()>1e-6:
            j=int(dist.argmax());print('Binding correspondence',n,float(dist[j]),'position error',float(np.linalg.norm(points(row)[j]-ref[ids[j]])),
                'weight error',float(np.linalg.norm(weights[j]-ref_weights[ids[j]])))
        assert dist.max()<.0001,(n,float(dist.max()))
for row in manifest['samples']:
    n=ALIASES[row['mesh']];i=plan['frames'].index(row['frame'])
    ref=expected[f'{n}__{i}'][maps[n]]
    error=np.linalg.norm(points(row)-ref,axis=1)
    errors[n]=max(errors[n],float(error.max()))
    details.append({'clip':row['clip'],'frame':row['frame'],'mesh':n,'max_m':float(error.max()),'rms_m':float(np.sqrt((error**2).mean()))})
doc,binary=read(GLB);triangles=0;influences=0;normalized_error=0.;images=[];morph_channels=[]
for mesh in doc['meshes']:
    for p in mesh['primitives']:
        triangles+=doc['accessors'][p['indices']]['count']//3
        attrs=p['attributes'];assert 'JOINTS_1' not in attrs and 'WEIGHTS_1' not in attrs
        w=accessor(doc,binary,attrs['WEIGHTS_0']);influences=max(influences,int((w>1e-7).sum(1).max()))
        normalized_error=max(normalized_error,float(abs(w.sum(1)-1).max()))
for im in doc['images']:
    v=doc['bufferViews'][im['bufferView']];start=v.get('byteOffset',0)
    image=Image.open(io.BytesIO(binary[start:start+v['byteLength']])).copy()
    images.append({'name':im.get('name'),'size':list(image.size),'mode':image.mode,'mime':im['mimeType'],'bytes':v['byteLength']})
    image.thumbnail((512,512));image.save(OUT/(im.get('name','image').replace('/','_')+'-texture-preview.png'))
for anim in doc['animations']:
    morph_channels.extend({'clip':anim['name'],'node':doc['nodes'][c['target']['node']].get('name')}
                          for c in anim['channels'] if c['target']['path']=='weights')
checks={'three_170_loader_and_mixer':manifest['three']=='170',
        'eight_named_clips':len(manifest['clips'])==8,
        'five_skinned_meshes':len(manifest['meshes'])==5,
        'triangles_under_150k':triangles<150000,
        'at_most_four_skin_weights':influences<=4,
        'normalized_skin_weights':normalized_error<1e-6,
        'all_embedded_textures_2048_or_smaller':all(max(im['size'])<=2048 for im in images),
        'driven_tongue_morphs_in_mouth_and_review':{c['clip'] for c in morph_channels}=={'Fullbody_Review','Mouth_Tongue'},
        'tail_clips_do_not_reset_gaze_or_mouth':all(c['target']['path']!='weights' and
            doc['nodes'][c['target']['node']].get('name','').startswith(('Tail.','Armature'))
            for a in doc['animations'] if a['name'].startswith('Tail_') for c in a['channels']),
        'body_runtime_error_under_point3mm':errors['char1']<.0003,
        'eyes_runtime_error_under_point1mm':max(errors[n] for n in ['Eye.L','Eye.R'])<.0001,
        'interior_runtime_error_under_point3mm':errors['Mouth.Interior']<.0003,
        'tongue_runtime_error_under_1mm':errors['Tongue']<.001,
        'no_detached_tail_or_spin':not any(n.get('name') in ['Tail.Surface','Tail.Spin'] for n in doc['nodes'])}
report={'checks':checks,'glb':str(GLB.relative_to(ROOT)),'sha256':hashlib.sha256(GLB.read_bytes()).hexdigest(),
        'bytes':GLB.stat().st_size,'triangles':triangles,'max_influences':influences,
        'max_weight_sum_error':normalized_error,'runtime_max_deviation_m':errors,'images':images,
        'clips':manifest['clips'],'morph_channels':morph_channels,'pose_samples':details,
        'scope':'Actual Three.js 170 loader/mixer/CPU skinning; no GPU/browser UI performance claim'}
tail=json.loads((OUT/'three-tail.json').read_text());tail_details=[]
for row in tail['tail']:
    captures=row['captures'];skin=np.array([c['skin'] for c in captures]);tip=np.array([c['tip'] for c in captures])
    q=np.array([c['quaternion'] for c in captures]);angle=2*np.arccos(np.clip(abs(q@q[0]),0,1))
    root_error=float(np.linalg.norm(skin-skin[0],axis=2).max())
    fixed_error=max(float(np.linalg.norm(np.array([c[k] for c in captures])-captures[0][k],axis=1).max()) for k in ['first','second'])
    checks[row['clip']+'_attachment_fixed']=row['attachment_vertices']>1000 and root_error<.00002
    checks[row['clip']+'_first_two_bones_fixed']=fixed_error<.00002
    checks[row['clip']+'_no_full_axial_turn']=float(angle.max())<np.deg2rad(45)
    item={'clip':row['clip'],'samples':len(captures),'attachment_vertices':row['attachment_vertices'],
          'max_attachment_motion_m':root_error,'first_two_bones_error_m':fixed_error,
          'max_tip_direction_change_degrees':float(np.rad2deg(angle.max()))}
    if row['clip']=='Tail_Orbit_Loop':
        zup=tip[:,[0,2,1]]*np.array([1,-1,1])
        p=(zup-np.array(plan['tail_calibration']['origin']))@np.array(plan['tail_calibration']['plane']).T
        fit=np.linalg.lstsq(np.column_stack([2*p,np.ones(len(p))]),(p*p).sum(1),rcond=None)[0]
        radius=np.linalg.norm(p-fit[:2],axis=1);ratio=float(np.ptp(radius)/radius.mean())
        checks['constant_loop_round_tip_path']=ratio<.05
        checks['constant_loop_position_continuous']=float(np.linalg.norm(tip[-1]-tip[0]))<.00001
        velocity_error=float(np.linalg.norm((tip[1]-tip[0])-(tip[-1]-tip[-2])))
        checks['constant_loop_velocity_continuous']=velocity_error<.001
        checks['constant_loop_no_hover_translation']=float(np.ptp(np.array([c['root'] for c in captures]),axis=0).max())<1e-7
        item.update(tip_end_radius_m=float(radius.mean()),relative_radius_range=ratio,endpoint_velocity_delta_m_per_sample=velocity_error)
    tail_details.append(item)
checks['simultaneous_mouth_and_tail_do_not_interfere']=tail['simultaneous_mouth_tail_max_deviation_m']<1e-7
report['tail']=tail_details
report['simultaneous_mouth_tail_deviation_m']=tail['simultaneous_mouth_tail_max_deviation_m']
checks={k:bool(v) for k,v in checks.items()};report['checks']=checks
(OUT/'runtime-validation.json').write_text(json.dumps(report,indent=2));print(json.dumps({'checks':checks,'errors':errors,'triangles':triangles,'bytes':GLB.stat().st_size}))
assert all(checks.values()),checks
