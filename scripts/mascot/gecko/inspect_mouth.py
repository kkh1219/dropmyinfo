import bpy,numpy as np,json,hashlib
from pathlib import Path
O=Path(__file__).resolve().parents[3]/'test-results/gecko-mouth-review';O.mkdir(parents=True,exist_ok=True);P=Path(__file__).resolve().parents[3]/'assets/mascot/checkpoints/gecko-14-round-iris.blend';bpy.ops.wm.open_mainfile(filepath=str(P));a=bpy.data.objects['Armature'];m=bpy.data.objects['char1'];a.data.pose_position='REST';bpy.context.view_layer.update();r=np.array([m.matrix_world@v.co for v in m.data.vertices]);f=np.array([p.vertices[:] for p in m.data.polygons]);uv=np.array([l.uv[:] for l in m.data.uv_layers.active.data]);lv=np.array([l.vertex_index for l in m.data.loops]);mat=m.data.materials[0];bs=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED');im=bs.inputs['Base Color'].links[0].from_node.image.copy();im.scale(1024,1024);pix=np.array(im.pixels[:]).reshape(1024,1024,4);col=np.zeros((len(r),3));col[lv]=pix[np.clip((uv[:,1]*1023).astype(int),0,1023),np.clip((uv[:,0]*1023).astype(int),0,1023),:3];np.savez_compressed(str(O/'gecko-mouth14.npz'),positions=r,faces=f,colors=col)
rep={'source':str(P),'sha256':hashlib.sha256(P.read_bytes()).hexdigest(),'bone_names':list(a.data.bones.keys()),'active_action':a.animation_data.action.name if a.animation_data and a.animation_data.action else None,'profiles':{}}
for x in [0,.08,.16,.22,.26]:
 rows=[]
 for z in np.arange(.58,.851,.006):
  ids=np.where((abs(r[:,0]-x)<.006)&(abs(r[:,2]-z)<.004)&(r[:,1]<-.18))[0]
  if len(ids):
   i=ids[np.argmin(r[ids,1])];rows.append([round(float(r[i,2]),4),round(float(r[i,1]),4),*[round(float(v),3) for v in col[i]],int(i)])
 rep['profiles'][str(x)]=rows
(O/'mouth-structure-inspection.json').write_text(json.dumps(rep,indent=2));print('MOUTH_STRUCTURE',json.dumps(rep))
