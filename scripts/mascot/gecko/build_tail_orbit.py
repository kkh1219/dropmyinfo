"""Restore the connected 19th surface; replace axial spinning with bounded sway."""
import sys,json,hashlib
from pathlib import Path
import bpy,numpy as np
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).resolve().parent))
from tail_orbit import OUT,SOURCE,DEST,CONTROLS,RADIUS,smooth,calibrate,orbit_at,set_controls
from fullbody_common import CASES,reset,apply_case

def curves(action):
    return [c for layer in action.layers for strip in layer.strips for bag in strip.channelbags for c in bag.fcurves]

def copy_curves(source,destination,offset,a):
    rows=[(c.data_path,c.array_index,[(k.co.copy(),k.handle_left.copy(),k.handle_right.copy(),k.interpolation) for k in c.keyframe_points]) for c in curves(source)]
    a.animation_data.action=destination
    for path,index,points in rows:
        for co,_,_,_ in points:
            a.path_resolve(path)[index]=co.y;a.keyframe_insert(path,index=index,frame=co.x+offset,group=path.split('"')[1] if path.startswith('pose.') else 'Hover')
    for c in curves(destination):
        points=next((p for path,index,p in rows if path==c.data_path and index==c.array_index),None)
        if points is None:continue
        lookup={round(co.x+offset,5):(left,right,interp) for co,left,right,interp in points}
        for k in c.keyframe_points:
            row=lookup.get(round(k.co.x,5))
            if row:
                left,right,interp=row;k.handle_left_type=k.handle_right_type='FREE';k.interpolation=interp
                k.handle_left=(left.x+offset,left.y);k.handle_right=(right.x+offset,right.y)
        c.update()

OUT.mkdir(parents=True,exist_ok=True);source_hash=hashlib.sha256(SOURCE.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
for action in bpy.data.actions:action.use_fake_user=True
a=reset();calibration=calibrate();orbit=bpy.data.actions.new('Tail_Circular_Sway');orbit.use_fake_user=True
a.animation_data.action=orbit;max_error=0;max_bend=0
for frame in np.arange(1,171.001,.5):
    f=float(frame);a.location.z=.30*smooth((f-1)/20)*(1-smooth((f-151)/20))
    c,error,_,_=orbit_at(f,calibration);max_error=max(max_error,error);max_bend=max(max_bend,float(np.max(abs(c))))
    a.keyframe_insert('location',index=2,frame=f,group='Hover')
    for name,_ in CONTROLS:a.pose.bones[name].keyframe_insert('rotation_quaternion',frame=f,group=name)
for c in curves(orbit):
    for k in c.keyframe_points:k.interpolation='BEZIER';k.handle_left_type=k.handle_right_type='AUTO_CLAMPED'

# Preserve the accepted arm/body gestures in an optional full review action.
names=list(CASES)[1:];controlled=sorted({bone for changes in CASES.values() for bone in changes}|{n for n,_ in CONTROLS})
snapshots={};rootposes={}
for name in ['neutral',*names]:
    apply_case(name)
    if name=='combined':a.location.z=.022
    snapshots[name]={bone:a.pose.bones[bone].matrix_basis.copy() for bone in controlled};rootposes[name]=a.location.copy()
review=bpy.data.actions.new('Review_Fullbody_And_Connected_Tail');review.use_fake_user=True;a.animation_data.action=review
markers={}
for i,name in enumerate(names):
    for frame,state in [(1+30*i,'neutral'),(16+30*i,name),(31+30*i,'neutral')]:
        for bone in controlled:
            p=a.pose.bones[bone];p.rotation_mode='QUATERNION';p.matrix_basis=snapshots[state][bone]
            for path in ['location','rotation_quaternion','scale']:p.keyframe_insert(path,frame=frame,group=bone)
        a.location=rootposes[state];a.keyframe_insert('location',frame=frame,group='Hover')
    markers[name]=16+30*i
for c in curves(review):
    for k in c.keyframe_points:k.interpolation='BEZIER';k.handle_left_type=k.handle_right_type='AUTO_CLAMPED'
copy_curves(orbit,review,210,a);mouth=bpy.data.actions['Review_Mouth_Tongue_Smooth'];copy_curves(mouth,review,391,a)
# Default playback focuses on the requested correction immediately.
reset();a.animation_data.action=orbit
scene=bpy.context.scene;scene.frame_start,scene.frame_end,scene.render.fps=1,171,30
scene.timeline_markers.clear()
for name,frame in [('Takeoff',1),('Root fixed - circular sway',31),('Sway ends',141),('Landing',151)]:scene.timeline_markers.new(name,frame=frame)
scene.frame_set(1);bpy.context.view_layer.update()
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            rv=area.spaces.active.region_3d;rv.view_location=(.03,.10,.75);rv.view_distance=2.8
            rv.view_rotation=Vector((3,.7,.4)).to_track_quat('Z','Y');rv.view_perspective='ORTHO'
bpy.ops.wm.save_as_mainfile(filepath=str(DEST),compress=True)
assert hashlib.sha256(SOURCE.read_bytes()).hexdigest()==source_hash
report={'source':str(SOURCE),'source_sha256':source_hash,'output':str(DEST),'default_action':orbit.name,'review_action':review.name,
        'gesture_peaks':markers,'frames':[1,171],'fps':30,'orbit_frames':[31,141],'landing_frames':[151,171],'path_cycles':3,
        'tip_orbit_radius_m':RADIUS,'max_target_error_m':max_error,'max_local_bend_radians':max_bend,
        'fixed_bones':['Tail.01','Tail.02'],'moving_bones':[n for n,_ in CONTROLS],'axial_spin':False,'separated_tail':False,
        'mesh_uv_weights_rest_bones_edited':False,'calibration':{k:v.tolist() for k,v in calibration.items()},
        'full_review_frames':[1,439],'full_review_mouth_peak':401,'full_review_mouth_return':406,'full_review_mouth_closed':420,
        'web_integration':False}
(OUT/'build.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))
