import bpy,json,numpy as np
from pathlib import Path
O=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo/test-results/meshy-rig-review-2026-12-05')
def read(path):
 bpy.ops.wm.open_mainfile(filepath=path)
 m=bpy.data.objects['char1'];a=bpy.data.objects['Armature']
 names=[g.name for g in m.vertex_groups];w=np.zeros((len(m.data.vertices),len(names)))
 local=np.array([v.co[:] for v in m.data.vertices])
 for v in m.data.vertices:
  for g in v.groups:w[v.index,g.group]=g.weight
 a.data.pose_position='REST';bpy.context.view_layer.update()
 e=m.evaluated_get(bpy.context.evaluated_depsgraph_get());world=np.array([e.matrix_world@v.co for v in e.data.vertices])
 brush=bpy.context.scene.tool_settings.weight_paint.brush
 opts={'auto_normalize':bpy.context.scene.tool_settings.use_auto_normalize,'brush':brush.name if brush else None,'frontface':brush.use_frontface if brush else None,'strength':brush.strength if brush else None,'locks':{g.name:g.lock_weight for g in m.vertex_groups}}
 return names,w,local,world,opts
n0,w0,l0,r0,o0=read('/Users/kimkyunghan/Downloads/gecko-manual-02-fixed.blend')
n1,w1,l1,r1,o1=read('/Users/kimkyunghan/Downloads/gecko-manual-03-weight-test.blend')
assert n0==n1 and l0.shape==l1.shape
D=w1-w0;edited=np.max(np.abs(D),axis=1)>1e-7
report={'vertices':len(l0),'max_original_geometry_change':float(np.max(np.abs(l1-l0))),'edited_vertices':int(edited.sum()),'weight_sums_before':[float(w0.sum(1).min()),float(w0.sum(1).max())],'weight_sums_after':[float(w1.sum(1).min()),float(w1.sum(1).max())],'current_settings':o1,'changed_groups':[]}
if edited.any():report['edited_rest_world_bounds']=[r1[edited].min(0).tolist(),r1[edited].max(0).tolist()]
for i,n in enumerate(n0):
 mask=np.abs(D[:,i])>1e-7
 if mask.any():report['changed_groups'].append({'name':n,'vertices':int(mask.sum()),'max_change':float(np.max(np.abs(D[:,i]))),'change_range':[float(D[:,i].min()),float(D[:,i].max())]})
report['files']={'baseline':'/Users/kimkyunghan/Downloads/gecko-manual-02-fixed.blend','current':'/Users/kimkyunghan/Downloads/gecko-manual-03-weight-test.blend'}
(O/'manual-knee-weight-review.json').write_text(json.dumps(report,indent=2));print('WEIGHT_COMPARE',json.dumps(report))
np.savez_compressed(O/'manual-knee-weight-compare.npz',w0=w0,w1=w1,rest=r1,names=n0)
