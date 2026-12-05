"""Shared reproducible joint poses and evaluation helpers for checkpoint 19."""
from pathlib import Path
import math
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT=Path(__file__).resolve().parents[3]
OUT=ROOT/'test-results/gecko-polish'
SOURCE=ROOT/'assets/mascot/checkpoints/gecko-18-smooth-tongue.blend'
DEST=OUT/'gecko-manual-19-joint-polish-review.blend'
POSES={
 'neutral':{},
 'head-turn':{'mixamorig:Head':(0,0,30)},
 'head-down':{'mixamorig:Head':(18,0,0)},
 'neck-bend':{'mixamorig:Neck':(18,0,0)},
 'waist-bend':{'mixamorig:Spine':(22,0,0)},
 'waist-twist':{'mixamorig:Spine':(0,0,25)},
 'left-hip':{'mixamorig:LeftUpLeg':(-35,0,0)},
 'right-hip':{'mixamorig:RightUpLeg':(-35,0,0)},
 'left-knee':{'mixamorig:LeftLeg':(60,0,0)},
 'right-knee':{'mixamorig:RightLeg':(60,0,0)},
 'eyes-side':{'Eye.L':(0,0,25),'Eye.R':(0,0,25)},
 'eyes-up':{'Eye.L':(-15,0,0),'Eye.R':(-15,0,0)},
}

def pose(name):
    if name.endswith('-back'):name=name[:-5]
    a=bpy.data.objects['Armature']
    if a.animation_data: a.animation_data.action=None
    for p in a.pose.bones: p.matrix_basis.identity()
    bpy.context.view_layer.update()
    for bone,angles in POSES[name].items():
        p=a.pose.bones[bone]
        world=a.matrix_world@p.matrix
        R=Matrix.Identity(4)
        for axis,angle in zip('XYZ',angles): R=Matrix.Rotation(math.radians(angle),4,axis)@R
        location=world.translation.copy()
        p.matrix=a.matrix_world.inverted()@Matrix.Translation(location)@R@Matrix.Translation(-location)@world
        bpy.context.view_layer.update()

def vertices(obj):
    bpy.context.view_layer.update()
    e=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    c=np.empty(len(e.data.vertices)*3,np.float32)
    e.data.vertices.foreach_get('co',c)
    c=c.reshape(-1,3).astype(float)
    return c@np.array(e.matrix_world)[:3,:3].T+np.array(e.matrix_world)[:3,3]

def setup_render():
    scene=bpy.context.scene
    bpy.data.objects['Armature'].hide_set(True)
    scene.world=bpy.data.worlds.new('Joint Review World');scene.world.color=(.25,.25,.25)
    d=bpy.data.cameras.new('Joint Review Camera');c=bpy.data.objects.new('Joint Review Camera',d)
    scene.collection.objects.link(c);d.type='ORTHO';scene.camera=c
    for loc,energy,size in (((-2,-3,3),300,3),((2,-2,1),150,2)):
        ld=bpy.data.lights.new('Joint Review Light','AREA');ld.energy=energy;ld.size=size
        l=bpy.data.objects.new('Joint Review Light',ld);scene.collection.objects.link(l);l.location=loc
        l.rotation_euler=(Vector((0,-.1,.6))-l.location).to_track_quat('-Z','Y').to_euler()
    scene.render.engine='CYCLES';scene.cycles.samples=20
    scene.render.resolution_x=1000;scene.render.resolution_y=850;scene.render.resolution_percentage=100
    return scene,c

def view(camera,location,focus,scale):
    camera.location=location;camera.rotation_euler=(Vector(focus)-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale=scale

VIEWS={
 'neutral':((0,-3,.9),(0,-.22,.87),.75),
 'head-turn':((.8,-2,.78),(0,-.25,.68),.6),
 'head-down':((.8,-2,.78),(0,-.25,.68),.6),
 'neck-bend':((.9,-2,.7),(0,-.22,.58),.55),
 'waist-bend':((.9,-2,.5),(0,-.17,.35),.7),
 'waist-twist':((.9,-2,.5),(0,-.17,.35),.7),
 'left-hip':((.9,-2,.35),(.08,-.16,.17),.5),
 'right-hip':((-.9,-2,.35),(-.08,-.16,.17),.5),
 'left-knee':((.9,-2,.3),(.13,-.16,.11),.4),
 'right-knee':((-.9,-2,.3),(-.13,-.16,.11),.4),
 'eyes-side':((0,-3,.92),(0,-.28,.89),.65),
 'eyes-up':((0,-3,.92),(0,-.28,.89),.65),
}
VIEWS.update({
 'neck-bend-back':((-.9,2,.78),(0,-.06,.60),.65),
 'waist-bend-back':((-.9,2,.48),(0,-.05,.32),.70),
 'left-knee-back':((.9,2,.36),(.13,-.10,.14),.46),
 'right-knee-back':((-.9,2,.36),(-.13,-.10,.14),.46),
})
