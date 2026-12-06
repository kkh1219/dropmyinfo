"""Reject a detached spinning tail; verify a connected fixed-root circular sway."""
import sys,json,hashlib,math
from pathlib import Path
import bpy,numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0,str(Path(__file__).resolve().parent))
from tail_orbit import OUT,SOURCE,REJECTED,DEST,calibrate,tip_position,RADIUS
from fullbody_common import reset,vertices,weights,skin_vertices
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
target=Path(args[0]) if args else DEST;label=args[1] if len(args)>1 else 'after'
OUT.mkdir(parents=True,exist_ok=True)

def signature():
    o=bpy.data.objects['char1'];a=bpy.data.objects['Armature']
    return {'co':np.array([v.co[:] for v in o.data.vertices]),'faces':np.array([p.vertices[:] for p in o.data.polygons]),
            'uv':np.array([v.uv[:] for v in o.data.uv_layers.active.data]),'weights':weights(o),
            'bones':{b.name:np.array(b.matrix_local) for b in a.data.bones},
            'images':{im.name:hashlib.sha256(im.packed_file.data).hexdigest() for im in bpy.data.images if im.packed_file}}

bpy.ops.wm.open_mainfile(filepath=str(SOURCE));a=reset();reference=signature();calibration=calibrate();reset()
a.animation_data.action=bpy.data.actions['Review_Mouth_Tongue_Smooth'];mouth={}
for f in [1,5.4,7.5,10,12,15,29,48]:
    bpy.context.scene.frame_set(int(f),subframe=f%1)
    mouth[f]={n:vertices(bpy.data.objects[n]) for n in ['char1','Eye.L','Eye.R','Tongue','Mouth.Interior']}
source_hash=hashlib.sha256(SOURCE.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(REJECTED));a=reset();a.animation_data.action=bpy.data.actions['Review_Fullbody_And_Tail']
arm_names=['mixamorig:'+side+part for side in ['Left','Right'] for part in ['Shoulder','Arm','ForeArm','Hand']]
accepted_arms={}
for frame in [16,46,76,106]:
    bpy.context.scene.frame_set(frame)
    accepted_arms[frame]={n:np.array(a.matrix_world@a.pose.bones[n].matrix) for n in arm_names}
bpy.ops.wm.open_mainfile(filepath=str(target));a=reset();candidate=signature();checks={};details={}
checks['one_connected_body_tail_surface']='Tail.Surface' not in bpy.data.objects
checks['no_axial_spin_control']='Tail.Spin' not in a.data.bones
for key in ['co','faces','uv','weights']:
    checks['original_19_'+key+'_exact']=np.array_equal(reference[key],candidate[key])
checks['original_39_rest_bones_exact']=reference['bones'].keys()==candidate['bones'].keys() and all(np.array_equal(v,candidate['bones'][n]) for n,v in reference['bones'].items())
checks['original_textures_exact']=reference['images']==candidate['images']
compatible=checks['original_19_co_exact'] and checks['original_19_faces_exact']
action=bpy.data.actions.get('Tail_Circular_Sway') or bpy.data.actions.get('Tail_Propeller_Flight')
checks['circular_sway_action_saved']='Tail_Circular_Sway' in bpy.data.actions
a.animation_data.action=action;bpy.context.scene.frame_set(1)
base=vertices(bpy.data.objects['char1'])-np.array(a.location)
rootmat={n:a.pose.bones[n].matrix.copy() for n in ['Tail.01','Tail.02']}
tipq=a.pose.bones['Tail.09'].matrix.to_quaternion().copy()
rootskin_error=0;body_error=0;rootmatrix_error=0;orientation_angle=0;seam_error=0;minheight=1e9;collapse=0
tipcurve=[];endpoints={};collision_pairs=0
if compatible:
    w=reference['weights'];names=list(bpy.data.objects['char1'].vertex_groups.keys())
    beta=w[:,[i for i,n in enumerate(names) if n.startswith('Tail.')]].sum(1)
    attachment=(base[:,1]<=.14)&(base[:,1]>-.025)&(beta>1e-7)
    body=(base[:,2]>.60)|(base[:,1]<0)
    _,inv,cnt=np.unique(np.round(base,7),axis=0,return_inverse=True,return_counts=True)
    f=reference['faces'];restarea=np.linalg.norm(np.cross(base[f[:,1]]-base[f[:,0]],base[f[:,2]]-base[f[:,0]]),axis=1)
    tailfaces=f[np.all(((beta>.995)&(base[:,1]>.20))[f],axis=1)]
    bodyfaces=f[np.all((beta<1e-7)[f],axis=1)]
for frame in np.arange(1,171.001,.5):
    bpy.context.scene.frame_set(int(frame),subframe=frame%1)
    pos=vertices(bpy.data.objects['char1']);relative=pos-np.array(a.location)
    minheight=min(minheight,float(skin_vertices()[:,2].min()))
    assert np.isfinite(pos).all()
    for n,m in rootmat.items():rootmatrix_error=max(rootmatrix_error,float(np.max(abs(np.array(a.pose.bones[n].matrix)-np.array(m)))))
    orientation_angle=max(orientation_angle,float(tipq.rotation_difference(a.pose.bones['Tail.09'].matrix.to_quaternion()).angle))
    if 31<=frame<=141:tipcurve.append(calibration['plane']@(tip_position()-calibration['origin']))
    if frame in [1,171]:endpoints[frame]=skin_vertices()
    if compatible:
        rootskin_error=max(rootskin_error,float(np.linalg.norm(relative[attachment]-base[attachment],axis=1).max()))
        body_error=max(body_error,float(np.linalg.norm(relative[body]-base[body],axis=1).max()))
        if frame%10==1:
            mx=np.full((len(cnt),3),-np.inf);mn=np.full((len(cnt),3),np.inf)
            np.maximum.at(mx,inv,relative);np.minimum.at(mn,inv,relative)
            seam_error=max(seam_error,float(np.linalg.norm((mx-mn)[cnt>1],axis=1).max()))
            area=np.linalg.norm(np.cross(relative[f[:,1]]-relative[f[:,0]],relative[f[:,2]]-relative[f[:,0]]),axis=1)
            collapse=max(collapse,int(((area/np.maximum(restarea,1e-20)<.05)&(restarea>1e-8)).sum()))
            if 31<=frame<=141:
                points=[Vector(p) for p in pos]
                tailtree=BVHTree.FromPolygons(points,tailfaces.tolist());bodytree=BVHTree.FromPolygons(points,bodyfaces.tolist())
                collision_pairs=max(collision_pairs,len(tailtree.overlap(bodytree)))
curve=np.array(tipcurve);radii=np.linalg.norm(curve,axis=1);span=np.ptp(curve,axis=0)
winding=float((np.unwrap(np.arctan2(curve[:,1],curve[:,0]))[-1]-np.unwrap(np.arctan2(curve[:,1],curve[:,0]))[0])/(2*math.pi))
checks['first_two_tail_bones_fixed']=rootmatrix_error<1e-6
checks['hip_tail_attachment_skin_fixed']=compatible and rootskin_error<1e-6
checks['unrelated_body_fixed']=compatible and body_error<1e-6
checks['shared_surface_seams_closed']=compatible and seam_error<1e-6
checks['no_new_collapsed_triangles']=compatible and collapse==0
checks['distal_tail_does_not_cut_through_body']=compatible and collision_pairs==0
checks['bounded_orientation_no_actual_full_rotation']=orientation_angle<math.radians(45)
checks['tip_path_is_round']=float(np.max(abs(radii-RADIUS)))<.002 and min(span)/max(span)>.90
checks['tip_path_has_visible_diameter']=float(min(span))>.13
checks['three_circular_path_cycles']=abs(winding-3)<.03
checks['whole_action_clears_floor']=minheight>=-1e-5
checks['returns_to_original_shape']=float(np.max(abs(endpoints[171]-endpoints[1])))<3e-6
details.update({'root_matrix_error':rootmatrix_error,'attachment_max_motion_m':rootskin_error if compatible else None,
                'unrelated_body_max_motion_m':body_error if compatible else None,'max_orientation_change_degrees':math.degrees(orientation_angle),
                'tip_radius_range_m':[float(radii.min()),float(radii.max())],'tip_path_span_m':span.tolist(),'path_cycles':winding,
                'max_seam_gap_m':seam_error if compatible else None,'new_collapsed_faces':collapse if compatible else None,'min_height_m':minheight})
details['sampled_tail_body_intersections']=collision_pairs if compatible else None
reset();a.animation_data.action=bpy.data.actions['Review_Mouth_Tongue_Smooth']
for name in ['char1','Eye.L','Eye.R','Tongue','Mouth.Interior']:
    error=0
    if name=='char1' and not compatible:checks['preserved_mouth_'+name]=False;continue
    for frame in mouth:
        bpy.context.scene.frame_set(int(frame),subframe=frame%1)
        error=max(error,float(np.max(abs(vertices(bpy.data.objects[name])-mouth[frame][name]))))
    checks['preserved_mouth_'+name]=error<3e-6;details['mouth_'+name+'_max_error_m']=error
checks['source_19_file_preserved']=hashlib.sha256(SOURCE.read_bytes()).hexdigest()==source_hash
reset();a.animation_data.action=bpy.data.actions.get('Review_Fullbody_And_Connected_Tail') or bpy.data.actions.get('Review_Fullbody_And_Tail')
arm_error=0
for frame,poses in accepted_arms.items():
    bpy.context.scene.frame_set(frame)
    arm_error=max(arm_error,max(float(np.max(abs(np.array(a.matrix_world@a.pose.bones[n].matrix)-matrix))) for n,matrix in poses.items()))
checks['accepted_20_arm_motion_preserved']=arm_error<3e-6;details['accepted_arm_transform_error']=arm_error
checks['original_joint_review_action_retained']='Review_Joints_And_Approved_Tongue' in bpy.data.actions
checks={k:bool(v) for k,v in checks.items()}
report={'target':str(target),'source':str(SOURCE),'source_sha256':source_hash,'checks':checks,'details':details,'passed':all(checks.values()),'responsive_impact':'N/A: no app UI or web deployment changed.'}
(OUT/('validation-'+label+'.json')).write_text(json.dumps(report,indent=2));print(json.dumps(report));assert all(checks.values()),[k for k,v in checks.items() if not v]
