import bpy,json
from pathlib import Path
from mathutils import Vector
root=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root/'assets/mascot/source/mascot-original.glb'))
report=[]
for o in bpy.context.scene.objects:
 if o.type=='MESH':
  points=[o.matrix_world@Vector(c) for c in o.bound_box]
  report.append({'name':o.name,'vertices':len(o.data.vertices),'dimensions':list(o.dimensions),'location':list(o.location),'rotation':list(o.rotation_euler),'bounds':[[min(v[i] for v in points),max(v[i] for v in points)]for i in range(3)],'materials':[m.name for m in o.data.materials]})
(root/'test-results/mascot-2026-12-05/blender-inspection.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))
