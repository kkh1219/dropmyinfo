import bpy,json,math
from pathlib import Path
from mathutils import Vector
R=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo');O=R/'test-results/meshy-rig-review-2026-12-05'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath='/Users/kimkyunghan/Downloads/Meshy_AI_gecko_quad_rigged_20261205_animate.glb')
r={'objects':[],'actions':[]}
for ob in bpy.context.scene.objects:
 ad=ob.animation_data
 item={'name':ob.name,'type':ob.type,'location':list(ob.location),'rotation':list(ob.rotation_euler),'scale':list(ob.scale),'action':ad.action.name if ad and ad.action else None,'nla':[(t.name,[(s.name,s.action.name if s.action else None)for s in t.strips])for t in ad.nla_tracks]if ad else []}
 if ob.type=='ARMATURE':item['bones']=[{'name':b.name,'head':list(b.head_local),'tail':list(b.tail_local)}for b in ob.data.bones]
 if ob.type=='MESH':item['vertices']=len(ob.data.vertices);item['triangles']=sum(len(p.vertices)-2 for p in ob.data.polygons)
 r['objects'].append(item)
for a in bpy.data.actions:r['actions'].append({'name':a.name,'range':list(a.frame_range),'slots':[(s.identifier,s.target_id_type)for s in a.slots]})
(O/'blender-inspection.json').write_text(json.dumps(r,indent=2));print(json.dumps(r))
bpy.ops.wm.save_as_mainfile(filepath=str(O/'inspection.blend'),compress=True)
