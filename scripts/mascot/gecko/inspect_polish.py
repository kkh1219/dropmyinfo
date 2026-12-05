"""Inspect the preserved checkpoint before the joint/eyelid cleanup."""
import json
from pathlib import Path
import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'test-results/gecko-polish'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT/'assets/mascot/checkpoints/gecko-18-smooth-tongue.blend'))
a=bpy.data.objects['Armature']
a.animation_data.action=None
for p in a.pose.bones:
    p.matrix_basis.identity()
bpy.context.view_layer.update()
report={'objects':[], 'bones':{}}
for o in bpy.data.objects:
    if o.type!='MESH': continue
    report['objects'].append({'name':o.name,'vertices':len(o.data.vertices),'faces':len(o.data.polygons),'matrix':list(map(list,o.matrix_world)),
        'shape_keys':list(o.data.shape_keys.key_blocks.keys()) if o.data.shape_keys else [],
        'modifiers':[{'name':m.name,'type':m.type,'preserve_volume':getattr(m,'use_deform_preserve_volume',None)} for m in o.modifiers]})
for b in a.data.bones:
    report['bones'][b.name]={'head':list(a.matrix_world@b.head_local),'tail':list(a.matrix_world@b.tail_local)}
o=bpy.data.objects['char1']; n=len(o.data.vertices)
r=np.array([o.matrix_world@v.co for v in o.data.vertices]); f=np.array([p.vertices[:] for p in o.data.polygons])
w=np.zeros((n,len(o.vertex_groups)))
for v in o.data.vertices:
    for g in v.groups: w[v.index,g.group]=g.weight
edges=np.array([e.vertices[:] for e in o.data.edges]); unique,inv,counts=np.unique(np.round(r,6),axis=0,return_inverse=True,return_counts=True)
report['body']={'bounds':[r.min(0).tolist(),r.max(0).tolist()], 'duplicate_groups':int((counts>1).sum()),'groups':list(o.vertex_groups.keys()),'custom_normals':o.data.has_custom_normals}
np.savez_compressed(OUT/'body-before.npz',positions=r,faces=f,edges=edges,weights=w,duplicates=inv)
(OUT/'inspection.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report,indent=2))
