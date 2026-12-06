"""One-click gestures, a smooth three-revolution hover, and the approved tongue."""
import sys,json,math
from pathlib import Path
import bpy,numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parent))
from fullbody_common import OUT,DEST,CASES,apply_case,reset

def curves(action):
    return [c for layer in action.layers for strip in layer.strips for bag in strip.channelbags for c in bag.fcurves]

def smooth(t):
    t=float(np.clip(t,0,1));return t**3*(10-15*t+6*t*t)

def copy_curves(source,destination,offset):
    rows=[(c.data_path,c.array_index,[(k.co.copy(),k.handle_left.copy(),k.handle_right.copy(),k.interpolation) for k in c.keyframe_points]) for c in curves(source)]
    a.animation_data.action=destination
    for path,index,points in rows:
        for co,_,_,_ in points:
            a.path_resolve(path)[index]=co.y
            a.keyframe_insert(path,index=index,frame=co.x+offset,group=path.split('"')[1] if path.startswith('pose.') else 'Hover')
    for c in curves(destination):
        points=next((p for path,index,p in rows if path==c.data_path and index==c.array_index),None)
        if points is None:continue
        lookup={round(co.x+offset,5):(left,right,interpolation) for co,left,right,interpolation in points}
        for k in c.keyframe_points:
            row=lookup.get(round(k.co.x,5))
            if row:
                left,right,interpolation=row
                k.handle_left_type=k.handle_right_type='FREE';k.interpolation=interpolation
                k.handle_left=(left.x+offset,left.y);k.handle_right=(right.x+offset,right.y)
        c.update()

bpy.ops.wm.open_mainfile(filepath=str(DEST));a=reset()
mouth=bpy.data.actions['Review_Mouth_Tongue_Smooth']
flight=bpy.data.actions.new('Tail_Propeller_Flight');flight.use_fake_user=True;a.animation_data.action=flight
for frame in np.arange(1,171.001,.5):
    f=float(frame)
    a.location.z=.30*smooth((f-1)/20)*(1-smooth((f-151)/20))
    a.pose.bones['Tail.Spin'].rotation_euler.y=6*math.pi*smooth((f-31)/110)
    a.keyframe_insert('location',index=2,frame=f,group='Hover')
    a.pose.bones['Tail.Spin'].keyframe_insert('rotation_euler',index=1,frame=f,group='Tail.Spin')
for c in curves(flight):
    for k in c.keyframe_points:
        k.interpolation='BEZIER';k.handle_left_type=k.handle_right_type='AUTO_CLAMPED'

names=list(CASES)[1:];controlled=sorted({bone for changes in CASES.values() for bone in changes})
snapshots={};rootposes={}
for name in ['neutral',*names]:
    apply_case(name)
    snapshots[name]={bone:a.pose.bones[bone].matrix_basis.copy() for bone in controlled}
    rootposes[name]=a.location.copy()
review=bpy.data.actions.new('Review_Fullbody_And_Tail');review.use_fake_user=True
a.animation_data.action=review;markers={}
for i,name in enumerate(names):
    for frame,state in [(1+30*i,'neutral'),(16+30*i,name),(31+30*i,'neutral')]:
        for bone in controlled:
            p=a.pose.bones[bone];p.rotation_mode='QUATERNION';p.matrix_basis=snapshots[state][bone]
            for path in ['location','rotation_quaternion','scale']:p.keyframe_insert(path,frame=frame,group=bone)
        a.location=rootposes[state];a.keyframe_insert('location',frame=frame,group='Hover')
    markers[name]=16+30*i
for c in curves(review):
    for k in c.keyframe_points:
        k.interpolation='BEZIER';k.handle_left_type=k.handle_right_type='AUTO_CLAMPED'
flight_offset=len(names)*30
copy_curves(flight,review,flight_offset)
mouth_offset=flight_offset+181
copy_curves(mouth,review,mouth_offset)
scene=bpy.context.scene;scene.timeline_markers.clear()
for name,frame in markers.items():scene.timeline_markers.new(name,frame=frame)
for name,frame in [('Takeoff',flight_offset+1),('Tail propeller 3 turns',flight_offset+31),('Landing',flight_offset+151),('Approved mouth + tongue',mouth_offset+1)]:scene.timeline_markers.new(name,frame=frame)
scene.frame_start,scene.frame_end,scene.render.fps=1,mouth_offset+48,30
a.animation_data.action=review;scene.frame_set(1);bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(DEST),compress=True)
(OUT/'timeline.json').write_text(json.dumps({'review_action':review.name,'flight_action':flight.name,'gesture_peaks':markers,'flight_offset':flight_offset,'flight_first':flight_offset+1,'flight_hover':flight_offset+21,'spin_start':flight_offset+31,'spin_end':flight_offset+141,'landing':flight_offset+151,'grounded':flight_offset+171,'mouth_start':mouth_offset+1,'mouth_peak':mouth_offset+10,'mouth_return':mouth_offset+15,'mouth_closed':mouth_offset+29,'last_frame':scene.frame_end,'fps':30,'revolutions':3},indent=2))
