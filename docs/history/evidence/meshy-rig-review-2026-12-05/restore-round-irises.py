import bpy,numpy as np,math,json,hashlib
from pathlib import Path
O=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo/test-results/meshy-rig-review-2026-12-05');SRC=O/'gecko-manual-13-eyeball-spheres-review.blend';DST=O/'gecko-manual-14-round-iris-review.blend';sha=hashlib.sha256(SRC.read_bytes()).hexdigest();bpy.ops.wm.open_mainfile(filepath=str(SRC));s=bpy.context.scene;a=bpy.data.objects['Armature'];N=2048
report={'source':str(SRC),'source_sha256':sha,'output':str(DST),'method':'Reconstruct full circular pupil and iris on the sphere using angular coordinates about the measured pupil axis. Mirror an intact 90-degree original brown-iris fiber sector to fill all four quadrants; remove baked pupil highlights and use real material reflections.','eyes':{},'screen_changes':False,'responsive_regression':'N/A: Blender asset only.'}
fits=[np.load('/tmp/Eye.'+x+'-polar-analysis.npz') for x in ['L','R']];pupil=float(np.mean([d['pupil_angle'] for d in fits]));iris=float(np.mean([d['iris_angle'] for d in fits]));meanaxis=np.mean([fits[0]['axis']*np.array([1,1,1]),fits[1]['axis']*np.array([-1,1,1])],axis=0);meanaxis/=np.linalg.norm(meanaxis)
def sample_uv(tex,dirs):
 h,w=tex.shape[:2];uv=np.stack([(.5+np.arctan2(dirs[...,0],-dirs[...,1])/(2*np.pi))%1,.5+np.arcsin(np.clip(dirs[...,2],-1,1))/np.pi],axis=-1);x=uv[...,0]*w-.5;y=uv[...,1]*h-.5;x0=np.floor(x).astype(int);y0=np.floor(y).astype(int);fx=(x-x0)[...,None];fy=(y-y0)[...,None];return (1-fy)*((1-fx)*tex[y0%h,x0%w]+fx*tex[y0%h,(x0+1)%w])+fy*((1-fx)*tex[(y0+1)%h,x0%w]+fx*tex[(y0+1)%h,(x0+1)%w])
for name,sign,d in [('Eye.L',1,fits[0]),('Eye.R',-1,fits[1])]:
 m=bpy.data.objects[name];axis=meanaxis*np.array([sign,1,1]);right=np.cross(np.array([0.,0.,1.]),axis);right/=np.linalg.norm(right);up=np.cross(axis,right);rho=d['rho'];pr=d['pupil_rays'];outer=d['outer'];pol=d['polar'];start=float(d['sector_start']);A=pol.shape[0];R=pol.shape[1];white=np.array([.96,.965,.97],np.float32);black=np.array([.004,.003,.003],np.float32)
 # Reuse only the interior brown-fiber band. Source edges include clipped white fragments.
 K=512;refangles=(start+np.linspace(0,np.pi/2,K))%(2*np.pi);refa=refangles*A/(2*np.pi);ref0=np.floor(refa).astype(int);refw=(refa-ref0)[:,None,None];band=np.linspace(float(d['pupil_angle'])+.050,float(d['iris_angle'])-.120,K);refri=np.clip(band/rho[-1]*(R-1),0,R-1.001);refr0=np.floor(refri).astype(int);refrw=(refri-refr0)[None,:,None];patch=(1-refw)*((1-refrw)*pol[ref0[:,None]%A,refr0[None,:]]+refrw*pol[ref0[:,None]%A,refr0[None,:]+1])+refw*((1-refrw)*pol[(ref0[:,None]+1)%A,refr0[None,:]]+refrw*pol[(ref0[:,None]+1)%A,refr0[None,:]+1]);bad=(patch[:,:,0]-patch[:,:,2]<.075)|(patch.mean(2)<.035)|(patch.min(2)>.65)
 for row in range(K):
  good=np.flatnonzero(~bad[:,row]);missing=np.flatnonzero(bad[:,row])
  assert len(good)>20,(name,'insufficient intact iris fiber samples')
  for ch in range(3):patch[missing,row,ch]=np.interp(missing,good,patch[good,row,ch])
 def surface(directions):
  dot=np.clip(directions@axis,-1,1);ang=np.arccos(dot);theta=np.arctan2(directions@up,directions@right);fold=np.arccos(np.clip(np.abs(np.cos(theta-start)),0,1));t=np.clip((ang-pupil)/(iris-pupil),0,1);ai=fold/(np.pi/2)*(K-1);a0=np.floor(ai).astype(int);a0=np.minimum(a0,K-2);fa=ai-a0;ri=t*(K-1);r0=np.floor(ri).astype(int);r0=np.minimum(r0,K-2);fr=ri-r0;fai=fa[...,None];fri=fr[...,None];c=(1-fai)*((1-fri)*patch[a0,r0]+fri*patch[a0,r0+1])+fai*((1-fri)*patch[a0+1,r0]+fri*patch[a0+1,r0+1]);# reconstruct round dark limbal ring independently of clipped source edge
  ring=np.clip((t-.965)/.035,0,1);ring=ring*ring*(3-2*ring);c=c*(1-ring[...,None])+np.array([.048,.026,.017])*ring[...,None];pupalpha=np.clip((ang-pupil)/.0025+.5,0,1);pupalpha=pupalpha*pupalpha*(3-2*pupalpha);c=black*(1-pupalpha[...,None])+c*pupalpha[...,None];edge=np.clip((ang-iris)/.0025+.5,0,1);edge=edge*edge*(3-2*edge);c=c*(1-edge[...,None])+white*edge[...,None];return c.astype(np.float32)
 texture=np.ones((N,N,4),np.float32)
 # Evaluate the material in strips, avoiding a large temporary coordinate array.
 lon=((np.arange(N)+.5)/N-.5)*2*np.pi
 for y0 in range(0,N,128):
  ys=np.arange(y0,min(y0+128,N));lat=((ys+.5)/N-.5)*np.pi;cl=np.cos(lat);dirs=np.stack([cl[:,None]*np.sin(lon)[None,:],-cl[:,None]*np.cos(lon)[None,:],np.sin(lat)[:,None]*np.ones((1,N))],axis=-1);texture[y0:y0+len(ys),:,:3]=surface(dirs)
 im=bpy.data.images.new(name+'_Full_Round_Iris',width=N,height=N,alpha=True);im.colorspace_settings.name='sRGB';im.pixels.foreach_set(texture.ravel());im.filepath_raw=str(O/(name.lower().replace('.','-')+'-full-round-iris.png'));im.file_format='PNG';im.save();im.pack()
 material=m.data.materials[0].copy();material.name=name+'_Full_Round_Iris_Material';m.data.materials[0]=material;bs=next(n for n in material.node_tree.nodes if n.type=='BSDF_PRINCIPLED');node=next(n for n in material.node_tree.nodes if n.type=='TEX_IMAGE');node.image=im;bs.inputs['Roughness'].default_value=.12;bs.inputs['IOR'].default_value=1.45
 if 'Coat Weight' in bs.inputs:bs.inputs['Coat Weight'].default_value=.2;bs.inputs['Coat Roughness'].default_value=.06
 theta=np.arange(1440)*2*np.pi/1440;tan=np.cos(theta)[:,None]*right+np.sin(theta)[:,None]*up
 def rays(r):return np.cos(r)*axis+np.sin(r)*tan
 prev=d['pixels'];oldp=sample_uv(prev,rays(pupil*.92));oldi=sample_uv(prev,rays(iris*.94));newp=sample_uv(texture[:,:,:3],rays(pupil*.92));newi=sample_uv(texture[:,:,:3],rays(iris*.94));neww=sample_uv(texture[:,:,:3],rays(iris+.015));old_pupil_coverage=float(np.mean(oldp.max(1)<.07));old_iris_coverage=float(np.mean((oldi[:,0]-oldi[:,2])>.025));new_pupil_coverage=float(np.mean(newp.max(1)<.02));new_iris_coverage=float(np.mean((newi[:,0]-newi[:,2])>.025));assert new_pupil_coverage==1.0 and new_iris_coverage==1.0 and np.min(neww)>.9
 report['eyes'][name]={'gaze_axis':axis.tolist(),'pupil_angular_radius_degrees':math.degrees(pupil),'iris_angular_radius_degrees':math.degrees(iris),'intact_source_sector_start_degrees':math.degrees(start),'old_pupil_full_circle_coverage':old_pupil_coverage,'old_iris_full_circle_coverage':old_iris_coverage,'new_pupil_full_circle_coverage':new_pupil_coverage,'new_iris_full_circle_coverage':new_iris_coverage,'circumference_samples':len(theta),'sclera_outside_disc_min_rgb':float(np.min(neww)),'baked_pupil_highlights_removed':True,'geometry_unchanged':True,'reference_fiber_band_degrees':[math.degrees(band[0]),math.degrees(band[-1])],'invalid_clipped_color_samples_interpolated':int(bad.sum())}
for pb in a.pose.bones:pb.matrix_basis.identity()
bpy.context.view_layer.update();s.tool_settings.transform_pivot_point='INDIVIDUAL_ORIGINS';s.transform_orientation_slots[0].type='GLOBAL';a.hide_set(False);bpy.data.objects['char1'].hide_set(False)
if bpy.context.mode!='POSE':
 bpy.ops.object.select_all(action='DESELECT');a.select_set(True);bpy.context.view_layer.objects.active=a;bpy.ops.object.mode_set(mode='POSE')
bpy.ops.pose.select_all(action='DESELECT')
for name in ['Eye.L','Eye.R']:a.pose.bones[name].select=True
a.data.bones.active=a.data.bones['Eye.R'];bpy.ops.wm.save_as_mainfile(filepath=str(DST),compress=True);assert hashlib.sha256(SRC.read_bytes()).hexdigest()==sha;report['source_unchanged']=True;(O/'round-iris-restoration-validation.json').write_text(json.dumps(report,indent=2));print('ROUND_IRIS_READY',json.dumps(report))
