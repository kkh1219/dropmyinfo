import bpy,numpy as np,hashlib,json
from pathlib import Path
O=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo/test-results/meshy-rig-review-2026-12-05')
def signature(file):
 bpy.ops.wm.open_mainfile(filepath=str(O/file));out={}
 for obj in bpy.context.scene.objects:
  if obj.type=='MESH':
   h=hashlib.sha256();me=obj.data
   for xs in [np.array([v.co[:] for v in me.vertices],np.float32),np.array([l.vertex_index for l in me.loops],np.int32),np.array([p.loop_total for p in me.polygons],np.int32),np.array([l.uv[:] for l in me.uv_layers.active.data],np.float32),np.array([n.vector[:] for n in me.corner_normals],np.float32),np.array([list(row) for row in obj.matrix_world],np.float32)]:h.update(xs.tobytes())
   for v in me.vertices:
    for g in v.groups:h.update(np.array([g.group,g.weight],np.float64).tobytes())
   out[obj.name]=h.hexdigest()
  elif obj.type=='ARMATURE':
   h=hashlib.sha256()
   for b in obj.data.bones:h.update(b.name.encode());h.update((b.parent.name if b.parent else '').encode());h.update(np.array([list(row) for row in b.matrix_local],np.float32).tobytes())
   out[obj.name]=h.hexdigest()
 return out
src=signature('gecko-manual-13-eyeball-spheres-review.blend');dst=signature('gecko-manual-14-round-iris-review.blend');assert src==dst,(src,dst);r=json.loads((O/'round-iris-restoration-validation.json').read_text());r['geometry_uv_normals_weights_transform_and_bone_rest_signatures_match_source13']=True;r['geometry_signatures']=dst;(O/'round-iris-restoration-validation.json').write_text(json.dumps(r,indent=2));print('GEOMETRY_RIG_PRESERVED',json.dumps(dst))
