import bpy,json,numpy as np
src='/Users/kimkyunghan/Downloads/Meshy_AI_gecko_quad_rigged_20261205_animate.glb'
ref={}
for strategy in ['BLENDER','TEMPERANCE','FORTUNE']:
 bpy.ops.wm.read_factory_settings(use_empty=True)
 bpy.ops.import_scene.gltf(filepath=src,bone_heuristic=strategy)
 a=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
 m=next(o for o in bpy.context.scene.objects if o.type=='MESH' and len(o.data.vertices)>1000)
 samples={}
 for pose,frame in [('REST',1),('POSE',1),('POSE',6),('POSE',12)]:
  a.data.pose_position=pose;bpy.context.scene.frame_set(frame);bpy.context.view_layer.update()
  e=m.evaluated_get(bpy.context.evaluated_depsgraph_get())
  samples[pose+str(frame)]=np.array([e.matrix_world@v.co for v in e.data.vertices])
 if not ref:ref=samples
 print('IMPORT_RESULT',json.dumps({'strategy':strategy,'bone_world_lengths':[round(b.length*a.scale.x,5) for b in a.data.bones],'mesh_max_delta':{k:float(np.max(np.linalg.norm(v-ref[k],axis=1))) for k,v in samples.items()}}))
