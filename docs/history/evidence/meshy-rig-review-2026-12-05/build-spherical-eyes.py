import bpy,numpy as np,math,json,hashlib
from pathlib import Path
from mathutils import Vector,Matrix
O=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo/test-results/meshy-rig-review-2026-12-05');SOURCE=O/'gecko-manual-13-eyeball-shells-review.blend';DEST=O/'gecko-manual-13-eyeball-spheres-review.blend';bpy.ops.wm.open_mainfile(filepath=str(SOURCE));a=bpy.data.objects['Armature'];s=bpy.context.scene
if bpy.context.mode!='OBJECT':bpy.ops.object.mode_set(mode='OBJECT')
for p in a.pose.bones:p.matrix_basis.identity()
report={'source':str(SOURCE),'output':str(DEST),'purpose':'Continuous round iris and pupil on a smooth closed eyeball; original iris colors reprojected from the user-separated surface.','eyes':{},'screen_changes':False,'responsive_regression':'N/A: Blender-only asset review.'}
source_pixels={};N=2048
for name in ['Eye.L','Eye.R']:
 m=bpy.data.objects[name];me=m.data;mw=m.matrix_world.copy();center=mw.translation.copy();origmat=me.materials[0];bs=next(n for n in origmat.node_tree.nodes if n.type=='BSDF_PRINCIPLED');im=bs.inputs['Base Color'].links[0].from_node.image
 if im.name not in source_pixels:
  ar=np.empty(im.size[0]*im.size[1]*4,np.float32);im.pixels.foreach_get(ar);source_pixels[im.name]=ar.reshape(im.size[1],im.size[0],4)
 pix=source_pixels[im.name];h,w=pix.shape[:2];world=np.array([mw@v.co for v in me.vertices]);rel=world-np.array(center);dist=np.linalg.norm(rel,axis=1);direction=rel/dist[:,None];uvglob=np.c_[.5+np.arctan2(direction[:,0],-direction[:,1])/(2*np.pi),.5+np.arcsin(np.clip(direction[:,2],-1,1))/np.pi];old_uv=np.array([x.uv[:] for x in me.uv_layers.active.data]);front=[p for p in me.polygons if p.material_index==0];countfront=max(max(p.vertices) for p in front)+1;radius=float(np.median(dist[:countfront]));tex=np.ones((N,N,4),np.float32);tex[:,:,:3]=(.96,.965,.97);mask=np.zeros((N,N),bool)
 for f in front:
  ids=list(f.vertices);dest=uvglob[ids]*N-.5;uvs=old_uv[list(f.loop_indices)]
  if dest[:,0].max()-dest[:,0].min()>N/2:dest[:,0][dest[:,0]<N/2]+=N
  p0,p1,p2=dest;den=(p1[1]-p2[1])*(p0[0]-p2[0])+(p2[0]-p1[0])*(p0[1]-p2[1])
  if abs(den)<1e-8:continue
  lo=np.maximum(np.floor(dest.min(0)).astype(int),0);hi=np.minimum(np.ceil(dest.max(0)).astype(int),N-1)
  if np.any(hi<lo):continue
  xx,yy=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1));b0=((p1[1]-p2[1])*(xx-p2[0])+(p2[0]-p1[0])*(yy-p2[1]))/den;b1=((p2[1]-p0[1])*(xx-p2[0])+(p0[0]-p2[0])*(yy-p2[1]))/den;b2=1-b0-b1;inside=(b0>=-1e-5)&(b1>=-1e-5)&(b2>=-1e-5)
  if not np.any(inside):continue
  su=b0[inside,None]*uvs[0]+b1[inside,None]*uvs[1]+b2[inside,None]*uvs[2];sx=np.mod(su[:,0],1)*w-.5;sy=np.mod(su[:,1],1)*h-.5;x0=np.floor(sx).astype(int);y0=np.floor(sy).astype(int);fx=(sx-x0)[:,None];fy=(sy-y0)[:,None];c00=pix[y0%h,x0%w];c10=pix[y0%h,(x0+1)%w];c01=pix[(y0+1)%h,x0%w];c11=pix[(y0+1)%h,(x0+1)%w];colors=(1-fy)*((1-fx)*c00+fx*c10)+fy*((1-fx)*c01+fx*c11);tex[yy[inside],xx[inside],:3]=colors[:,:3];mask[yy[inside],xx[inside]]=True
 # Fade only the outermost texture edge to a white sclera; retain the interior iris.
 inner=mask.copy()
 for j in range(3):
  near=inner&np.roll(inner,1,0)&np.roll(inner,-1,0)&np.roll(inner,1,1)&np.roll(inner,-1,1);edge=inner&~near;alpha=(j+1)/4;tex[edge,:3]=alpha*tex[edge,:3]+(1-alpha)*np.array([.96,.965,.97]);inner=near
 baked=bpy.data.images.new(name+'_Iris_Continuous',width=N,height=N,alpha=True);baked.colorspace_settings.name=im.colorspace_settings.name;baked.pixels.foreach_set(tex.ravel());baked.filepath_raw=str(O/(name.lower().replace('.','-')+'-continuous.png'));baked.file_format='PNG';baked.save();baked.pack()
 material=bpy.data.materials.new(name+'_Continuous_Surface');material.use_nodes=True;nodes=material.node_tree.nodes;nodes.clear();p=nodes.new('ShaderNodeBsdfPrincipled');out=nodes.new('ShaderNodeOutputMaterial');image=nodes.new('ShaderNodeTexImage');image.image=baked;image.interpolation='Linear';material.node_tree.links.new(image.outputs['Color'],p.inputs['Base Color']);material.node_tree.links.new(p.outputs['BSDF'],out.inputs['Surface']);p.inputs['Roughness'].default_value=.22;p.inputs['IOR'].default_value=1.45
 # A regular sphere removes folded cut-edge geometry and keeps all surface normals radial.
 bpy.ops.object.select_all(action='DESELECT');bpy.ops.mesh.primitive_uv_sphere_add(segments=128,ring_count=64,radius=radius,location=(0,0,0));temp=bpy.context.object;new=temp.data;temp.data=bpy.data.meshes.new('Temp');bpy.data.objects.remove(temp,do_unlink=True);m.data=new;new.transform(Matrix.Scale(1.0/mw.to_scale().x,4));new.name=name+'_SphericalGlobe';new.materials.clear();new.materials.append(material);uvlayer=new.uv_layers.active or new.uv_layers.new(name='UVMap');normals=[]
 for poly in new.polygons:
  coords=np.array([new.vertices[v].co[:] for v in poly.vertices]);nr=coords/np.linalg.norm(coords,axis=1)[:,None];uv=np.c_[.5+np.arctan2(nr[:,0],-nr[:,1])/(2*np.pi),.5+np.arcsin(np.clip(nr[:,2],-1,1))/np.pi]
  if uv[:,0].max()-uv[:,0].min()>.5:uv[uv[:,0]<.5,0]+=1
  for li,uvv,n in zip(poly.loop_indices,uv,nr):uvlayer.data[li].uv=uvv;normals.append(n.tolist())
  poly.use_smooth=True
 new.normals_split_custom_set(normals)
 for g in list(m.vertex_groups):m.vertex_groups.remove(g)
 g=m.vertex_groups.new(name=name);g.add(list(range(len(new.vertices))),1,'REPLACE');rr=np.linalg.norm(np.array([v.co[:] for v in new.vertices]),axis=1);report['eyes'][name]={'radius_m':radius,'vertices':len(new.vertices),'faces':len(new.polygons),'maximum_radius_error_m':float(np.max(abs(rr*mw.to_scale().x-radius))),'texture_size':[N,N],'sampled_original_texture_pixels':int(mask.sum()),'original_front_max_radial_adjustment_m':float(np.max(abs(dist[:countfront]-radius)))}
 a.pose.bones[name].matrix_basis.identity()
bpy.ops.object.select_all(action='DESELECT');a.hide_set(False);a.select_set(True);bpy.context.view_layer.objects.active=a;bpy.ops.object.mode_set(mode='POSE');bpy.ops.pose.select_all(action='DESELECT')
for name in ['Eye.L','Eye.R']:a.pose.bones[name].select=True
a.data.bones.active=a.data.bones['Eye.R'];s.tool_settings.transform_pivot_point='INDIVIDUAL_ORIGINS';s.transform_orientation_slots[0].type='GLOBAL';bpy.ops.wm.save_as_mainfile(filepath=str(DEST),compress=True);(O/'spherical-eye-validation.json').write_text(json.dumps(report,indent=2));print('SPHERE_EYES_READY',json.dumps(report))
