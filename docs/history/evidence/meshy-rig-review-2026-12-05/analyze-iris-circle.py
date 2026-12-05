import bpy,numpy as np,json,math
from collections import deque
from pathlib import Path
O=Path('/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo/test-results/meshy-rig-review-2026-12-05');bpy.ops.wm.open_mainfile(filepath=str(O/'gecko-manual-13-eyeball-spheres-review.blend'));rng=np.random.default_rng(4234);report={}
def uvdirs(u,v):
 lon=(u-.5)*2*np.pi;lat=(v-.5)*np.pi;c=np.cos(lat);return np.stack([np.sin(lon)*c,-np.cos(lon)*c,np.sin(lat)],axis=-1)
def sample(im,d):
 h,w=im.shape[:2];u=(.5+np.arctan2(d[...,0],-d[...,1])/(2*np.pi))%1;v=.5+np.arcsin(np.clip(d[...,2],-1,1))/np.pi;x=u*w-.5;y=v*h-.5;x0=np.floor(x).astype(int);y0=np.floor(y).astype(int);fx=(x-x0)[...,None];fy=(y-y0)[...,None];return (1-fy)*((1-fx)*im[y0%h,x0%w]+fx*im[y0%h,(x0+1)%w])+fy*((1-fx)*im[(y0+1)%h,x0%w]+fx*im[(y0+1)%h,(x0+1)%w])
for name,sign in [('Eye.L',1),('Eye.R',-1)]:
 m=bpy.data.objects[name];im=next(n.image for n in m.data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE');h,w=im.size[1],im.size[0];arr=np.empty(h*w*4,np.float32);im.pixels.foreach_get(arr);arr=arr.reshape(h,w,4)[:,:,:3];dark=(arr.max(2)<.19);yy,xx=np.indices((h,w));dark&=(xx>w*.35)&(xx<w*.65)&(yy>h*.25)&(yy<h*.75);ux=.5+math.atan2(.16*sign,.98)/(2*math.pi);vy=.49;dist=(xx-ux*w)**2+(yy-vy*h)**2;seed=np.unravel_index(np.argmin(np.where(dark,dist,np.inf)),dark.shape);comp=np.zeros((h,w),bool);q=deque([seed]);comp[seed]=True
 while q:
  y,x=q.popleft()
  for dy,dx in [(-1,0),(1,0),(0,-1),(0,1)]:
   ny=y+dy;nx=x+dx
   if 0<=ny<h and 0<=nx<w and dark[ny,nx] and not comp[ny,nx]:comp[ny,nx]=True;q.append((ny,nx))
 points=set()
 for y in np.flatnonzero(comp.any(1)):
  xs=np.flatnonzero(comp[y]);points.add((y,int(xs[0])));points.add((y,int(xs[-1])))
 for x in np.flatnonzero(comp.any(0)):
  ys=np.flatnonzero(comp[:,x]);points.add((int(ys[0]),x));points.add((int(ys[-1]),x))
 coords=np.array(list(points));d=uvdirs((coords[:,1]+.5)/w,(coords[:,0]+.5)/h);init=d.mean(0);init/=np.linalg.norm(init);best=None
 for k in range(2800):
  ps=d[rng.choice(len(d),3,replace=False)];axis=np.cross(ps[1]-ps[0],ps[2]-ps[0]);ln=np.linalg.norm(axis)
  if ln<1e-6:continue
  axis/=ln
  if axis@init<0:axis=-axis
  offset=float(np.mean(ps@axis));theta=math.acos(np.clip(offset,-1,1))
  if not .28<theta<.85 or axis@init<.9:continue
  err=np.abs(d@axis-offset);inl=err<.0045;score=int(inl.sum())
  if best is None or score>best[0]:best=(score,axis,offset,inl)
 assert best is not None
 _,axis,offset,inl=best
 for it in range(3):
  pts=d[inl];mean=pts.mean(0);_,_,vt=np.linalg.svd(pts-mean,full_matrices=False);axis=vt[-1]
  if axis@init<0:axis=-axis
  offset=float(mean@axis);inl=np.abs(d@axis-offset)<.006
 pupil=float(math.acos(offset));up=np.array([0.,0.,1.]);right=np.cross(up,axis);right/=np.linalg.norm(right);up=np.cross(axis,right);angles=np.arange(720)*2*np.pi/720;rho=np.linspace(0,1.35,800);tan=np.cos(angles)[:,None]*right+np.sin(angles)[:,None]*up;dirs=np.cos(rho)[None,:,None]*axis+np.sin(rho)[None,:,None]*tan[:,None,:];pol=sample(arr,dirs);white=(pol.min(2)>.75)&((pol.max(2)-pol.min(2))<.19);possible=white&(rho[None,:]>pupil+.08);has=possible.any(1);outer=np.where(has,rho[np.argmax(possible,axis=1)],np.nan)
 # Pupil-to-iris transition along each ray, used to retain original fiber proportions.
 brown=(pol[:,:,0]-pol[:,:,2]>.035)&(pol.mean(2)>.07);pcand=brown&(rho[None,:]>pupil*.65)&(rho[None,:]<pupil*1.45);pr=np.where(pcand.any(1),rho[np.argmax(pcand,axis=1)],pupil)
 valid=np.isfinite(outer)&(outer>pupil+.12)&(outer<1.3);cut=np.nanquantile(outer[valid],.55);bestsector=None
 for start in range(720):
  ids=(start+np.arange(181))%720;v=valid[ids];rs=outer[ids];score=float(np.sum(v&(rs>=cut)))-float(np.nanstd(rs)*150)
  if bestsector is None or score>bestsector[0]:bestsector=(score,start,ids)
 ids=bestsector[2];iris=float(np.nanmedian(outer[ids]));start=bestsector[1]*2*np.pi/720;report[name]={'axis':axis.tolist(),'pupil_angle_degrees':math.degrees(pupil),'iris_angle_degrees':math.degrees(iris),'source_pupil_boundary_inlier_fraction':float(inl.mean()),'pupil_pixels':int(comp.sum()),'reference_sector_start_degrees':math.degrees(start),'reference_sector_end_degrees':math.degrees(start)+90,'iris_radius_source_range_degrees':np.degrees(np.nanquantile(outer,[.1,.5,.9])).tolist(),'pupil_radius_source_range_degrees':np.degrees(np.quantile(pr,[.1,.5,.9])).tolist()};np.savez_compressed('/tmp/'+name+'-polar-analysis.npz',pixels=arr,axis=axis,right=right,up=up,rho=rho,angles=angles,polar=pol,outer=outer,pupil_rays=pr,pupil_angle=pupil,iris_angle=iris,sector_start=start)
(O/'iris-circle-analysis.json').write_text(json.dumps(report,indent=2));print('IRIS_ANALYSIS',json.dumps(report))
