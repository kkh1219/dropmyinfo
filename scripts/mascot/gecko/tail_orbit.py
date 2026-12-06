"""Bounded two-axis tail bending: fixed attachment, circular distal trajectory."""
from pathlib import Path
import math
import bpy
import numpy as np
from mathutils import Euler

ROOT=Path(__file__).resolve().parents[3]
OUT=ROOT/'test-results/gecko-tail-orbit'
SOURCE=ROOT/'assets/mascot/checkpoints/gecko-19-joint-polish.blend'
REJECTED=ROOT/'assets/mascot/checkpoints/gecko-20-fullbody.blend'
DEST=OUT/'gecko-manual-21-connected-tail-orbit.blend'
CONTROLS=(('Tail.03',1.0),('Tail.04',.55),('Tail.05',.25))
RADIUS=.075

def smooth(t):
    t=float(np.clip(t,0,1));return t**3*(10-15*t+6*t*t)

def set_controls(c):
    a=bpy.data.objects['Armature']
    for name,weight in CONTROLS:
        p=a.pose.bones[name];p.rotation_mode='QUATERNION'
        p.rotation_quaternion=Euler((weight*float(c[0]),0,weight*float(c[1])),'XYZ').to_quaternion()
    bpy.context.view_layer.update()

def tip_position():
    a=bpy.data.objects['Armature']
    return np.array(a.matrix_world@a.pose.bones['Tail.09'].tail)-np.array(a.location)

def calibrate():
    set_controls((0,0));origin=tip_position();h=.001;J=[]
    for axis in range(2):
        c=np.zeros(2);c[axis]=h;set_controls(c);J.append((tip_position()-origin)/h)
    J=np.array(J).T;U,_,_=np.linalg.svd(J,full_matrices=False);plane=U[:,:2].T
    set_controls((0,0))
    return {'origin':origin,'plane':plane,'jacobian':plane@J}

def controls_for(target,calibration):
    if np.linalg.norm(target)<1e-10:
        set_controls((0,0));return np.zeros(2),0.0
    c=np.linalg.solve(calibration['jacobian'],target)
    for _ in range(5):
        set_controls(c);actual=calibration['plane']@(tip_position()-calibration['origin']);residual=target-actual
        if np.linalg.norm(residual)<1e-6:break
        J=[];h=.001
        for axis in range(2):
            perturbed=c.copy();perturbed[axis]+=h;set_controls(perturbed)
            J.append((calibration['plane']@(tip_position()-calibration['origin'])-actual)/h)
        c+=np.linalg.solve(np.array(J).T,residual)
        assert np.max(abs(c))<math.radians(30),'Tail bend exceeds safe review range'
    set_controls(c)
    error=float(np.linalg.norm(target-calibration['plane']@(tip_position()-calibration['origin'])))
    return c,error

def orbit_at(frame,calibration):
    envelope=smooth((frame-21)/10)*(1-smooth((frame-141)/10))
    phase=6*math.pi*smooth((frame-31)/110)
    target=RADIUS*envelope*np.array([math.cos(phase),math.sin(phase)])
    c,error=controls_for(target,calibration)
    return c,error,phase,envelope
