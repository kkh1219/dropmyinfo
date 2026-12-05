"""Add one-click joint review while retaining the exact approved mouth action."""
import json,sys
from pathlib import Path
import bpy,numpy as np
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).resolve().parent))
from polish_common import OUT,DEST,POSES,pose
bpy.ops.wm.open_mainfile(filepath=str(DEST))
a=bpy.data.objects['Armature'];mouth=a.animation_data.action;mouth.use_fake_user=True
names=list(POSES)[1:]
controlled=sorted({name for p in POSES.values() for name in p})
snapshots={}
for name in ['neutral',*names]:
    pose(name);snapshots[name]={b:a.pose.bones[b].matrix_basis.copy() for b in controlled}
review=bpy.data.actions.new('Review_Joints_And_Approved_Tongue')
a.animation_data.action=review
markers=[]
for i,name in enumerate(names):
    for frame,state in [(1+30*i,'neutral'),(16+30*i,name),(31+30*i,'neutral')]:
        for b in controlled:
            p=a.pose.bones[b];p.rotation_mode='QUATERNION';p.matrix_basis=snapshots[state][b]
            p.keyframe_insert('rotation_quaternion',frame=frame,group=b)
            p.keyframe_insert('location',frame=frame,group=b)
            p.keyframe_insert('scale',frame=frame,group=b)
    markers.append((16+30*i,name))
# Append the exact existing mouth/tongue curves, translating time only.
offset=30*len(names)+10
curves=[]
for layer in mouth.layers:
    for strip in layer.strips:
        for bag in strip.channelbags:
            for curve in bag.fcurves:
                rows=[(k.co.copy(),k.handle_left.copy(),k.handle_right.copy(),k.interpolation) for k in curve.keyframe_points]
                curves.append((curve.data_path,curve.array_index,rows))
for path,index,rows in curves:
    for co,_,_,_ in rows:
        if 'Jaw' in path:a.pose.bones['Jaw'].rotation_euler.x=co.y;a.pose.bones['Jaw'].keyframe_insert('rotation_euler',index=index,frame=co.x+offset,group='Jaw')
        else:a.pose.bones['Tongue.Stretch'].scale.y=co.y;a.pose.bones['Tongue.Stretch'].keyframe_insert('scale',index=index,frame=co.x+offset,group='Tongue.Stretch')
for layer in review.layers:
    for strip in layer.strips:
        for bag in strip.channelbags:
            for curve in bag.fcurves:
                original=next((rows for path,index,rows in curves if path==curve.data_path and index==curve.array_index),None)
                for i,k in enumerate(curve.keyframe_points):
                    if original:
                        co,left,right,interpolation=original[i]
                        k.handle_left_type=k.handle_right_type='FREE';k.interpolation=interpolation
                        k.handle_left=(left.x+offset,left.y);k.handle_right=(right.x+offset,right.y)
                    else:k.interpolation='BEZIER';k.handle_left_type=k.handle_right_type='AUTO_CLAMPED'
                curve.update()
scene=bpy.context.scene
scene.timeline_markers.clear()
for frame,name in markers:scene.timeline_markers.new(name,frame=frame)
scene.timeline_markers.new('Approved mouth + tongue',frame=offset+1)
scene.frame_start,scene.frame_end,scene.render.fps=1,offset+48,30
scene.frame_set(1);bpy.context.view_layer.update()
a.hide_set(False)
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            rv=area.spaces.active.region_3d;rv.view_rotation=Vector((.3,-2,.15)).to_track_quat('Z','Y')
bpy.ops.wm.save_as_mainfile(filepath=str(DEST),compress=True)
(OUT/'review-timeline.json').write_text(json.dumps({'joint_peaks':dict((name,frame) for frame,name in markers),'mouth_start':offset+1,'mouth_peak':offset+10,'mouth_returned':offset+15,'mouth_closed':offset+29,'last_frame':scene.frame_end,'fps':30,'original_action':mouth.name,'review_action':review.name},indent=2))
print('JOINT_REVIEW_SAVED',scene.frame_end)
