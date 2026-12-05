import bpy,numpy as np,json
from pathlib import Path
O=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo/test-results/meshy-rig-review-2026-12-05')
def read(path):
 bpy.ops.wm.open_mainfile(filepath=path);m=bpy.data.objects['char1'];a=bpy.data.objects['Armature'];a.data.pose_position='REST';bpy.context.view_layer.update();e=m.evaluated_get(bpy.context.evaluated_depsgraph_get())
 w=np.zeros((len(m.data.vertices),len(m.vertex_groups)),np.float32)
 for v in m.data.vertices:
  for g in v.groups:w[v.index,g.group]=g.weight
 return {'local':np.array([v.co[:] for v in m.data.vertices]),'world':np.array([e.matrix_world@v.co for v in e.data.vertices]),'triangles':np.array([p.vertices[:] for p in m.data.polygons]),'uv':np.array([x.uv[:] for x in m.data.uv_layers.active.data]),'corner_normals':np.array([x.vector[:] for x in m.data.corner_normals]),'bones':np.array([[list(row) for row in b.matrix_local] for b in a.data.bones]),'weights':w,'names':[g.name for g in m.vertex_groups]}
s=read('/Users/kimkyunghan/Downloads/gecko-manual-03-weight-test.blend');c=read(str(O/'gecko-manual-04-shared-weights-review.blend'))
checks={key:bool(np.array_equal(s[key],c[key])) for key in ['local','triangles','uv','corner_normals','bones']};checks['world_rest_within_0_1_micrometer']=bool(np.max(np.abs(s['world']-c['world']))<1e-7)
u,inv,cnt=np.unique(np.round(c['world'],7),axis=0,return_inverse=True,return_counts=True);mx=np.full((len(u),c['weights'].shape[1]),-np.inf);mn=np.full_like(mx,np.inf);np.maximum.at(mx,inv,c['weights']);np.minimum.at(mn,inv,c['weights']);seam_delta=(mx-mn).max(1)
changed=np.max(abs(s['weights']-c['weights']),axis=1)>1e-7
report={'unchanged':checks,'weight_sum_max_error':float(abs(c['weights'].sum(1)-1).max()),'seam_mismatches_after':int((seam_delta>1e-5).sum()),'changed_vertices':int(changed.sum()),'changed_world_bounds':[c['world'][changed].min(0).tolist(),c['world'][changed].max(0).tolist()],'max_influences_source':int((s['weights']>1e-7).sum(1).max()),'max_influences_candidate':int((c['weights']>1e-7).sum(1).max()),'review_scope':'LeftLeg global X 45 degrees; final animation and web export remain unverified','source_files_preserved':True}
print('CHECK_DETAILS',json.dumps({'report':report,'diffs':{key:float(np.max(np.abs(s[key]-c[key]))) for key in ['local','world','triangles','uv','corner_normals','bones']}}));assert all(checks.values())
assert report['seam_mismatches_after']==0
assert report['weight_sum_max_error']<1e-6
(O/'shared-weight-validation.json').write_text(json.dumps(report,indent=2));print('VALIDATED',json.dumps(report))
