import bpy,math,json,numpy as np
from pathlib import Path
from mathutils import Vector,Matrix
O=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo/test-results/meshy-rig-review-2026-12-05')
bpy.ops.wm.open_mainfile(filepath=str(O/'gecko-manual-02-import-fixed.blend'))
s=bpy.context.scene;a=bpy.data.objects['Armature'];m=bpy.data.objects['char1']
a.data.pose_position='POSE'
for p in a.pose.bones:p.matrix_basis.identity()
bpy.context.view_layer.update()
def coords():
 e=m.evaluated_get(bpy.context.evaluated_depsgraph_get());return np.array([e.matrix_world@v.co for v in e.data.vertices])
r=coords()
s.render.engine='CYCLES';s.cycles.samples=12;s.cycles.device='CPU'
s.render.resolution_x=768;s.render.resolution_y=768;s.render.resolution_percentage=100
s.render.film_transparent=False;s.render.image_settings.file_format='PNG'
s.world=bpy.data.worlds.new('Review world');s.world.color=(.18,.18,.18)
target=Vector((0,-.08,.20))
def area(name,pos,power,size):
 d=bpy.data.lights.new(name,'AREA');d.energy=power;d.size=size;o=bpy.data.objects.new(name,d);s.collection.objects.link(o);o.location=pos;o.rotation_euler=(target-o.location).to_track_quat('-Z','Y').to_euler()
area('Back key',(-1,2,2),180,1.5);area('Back fill',(1,1,.7),65,1)
d=bpy.data.cameras.new('Rear closeup');c=bpy.data.objects.new('Rear closeup',d);s.collection.objects.link(c);c.location=(0,2.5,.65);c.rotation_euler=(target-c.location).to_track_quat('-Z','Y').to_euler();d.type='ORTHO';d.ortho_scale=.65;s.camera=c
clay=bpy.data.materials.new('Review clay');clay.diffuse_color=(.5,.5,.5,1);clay.use_nodes=True;bsdf=clay.node_tree.nodes.new('ShaderNodeBsdfPrincipled');bsdf.inputs['Base Color'].default_value=(.5,.5,.5,1);bsdf.inputs['Roughness'].default_value=.65;output=clay.node_tree.nodes.new('ShaderNodeOutputMaterial');clay.node_tree.links.new(bsdf.outputs['BSDF'],output.inputs['Surface'])
report={}
for state in ['rest','knee45']:
 if state=='knee45':
  p=a.pose.bones['mixamorig:LeftLeg'];p.matrix=Matrix.Translation(p.head)@Matrix.Rotation(math.radians(45),4,'X')@Matrix.Translation(-p.head)@p.matrix
  bpy.context.view_layer.update()
  q=coords();mask=(r[:,0]>.07)&(r[:,2]>.15)&(r[:,2]<.32)
  report['approx_upper_leg_displacement_max_m']=float(np.linalg.norm(q[mask]-r[mask],axis=1).max())
  gi=m.vertex_groups['mixamorig:LeftLeg'].index
  weights=np.array([next((g.weight for g in v.groups if g.group==gi),0) for v in m.data.vertices])
  report['approx_upper_leg_lowerleg_weight_max']=float(weights[mask].max())
 for material in ['textured','clay']:
  s.view_layers[0].material_override=clay if material=='clay' else None
  s.render.filepath=str(O/f'rear-{state}-{material}.png');bpy.ops.render.render(write_still=True)
(O/'knee-review.json').write_text(json.dumps(report,indent=2));print('REVIEW',json.dumps(report))
