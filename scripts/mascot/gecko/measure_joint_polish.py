"""Measure local deformation roughness and eyelid boundary angular kinks."""
import json,sys,hashlib
from pathlib import Path
import bpy,numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parent))
from polish_common import OUT,SOURCE,DEST,POSES,pose,vertices
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
target=Path(args[0]) if args else SOURCE
label=args[1] if len(args)>1 else 'before'
bpy.ops.wm.open_mainfile(filepath=str(target));pose('neutral')
o=bpy.data.objects['char1'];r=vertices(o)
# Distinguish upper/lower lip duplicates while joining texture seams virtually.
w=np.zeros((len(r),len(o.vertex_groups)))
for v in o.data.vertices:
    for g in v.groups:w[v.index,g.group]=g.weight
jaw=w[:,o.vertex_groups['Jaw'].index]
u4,inv,count=np.unique(np.c_[np.round(r,7),(jaw>.001).astype(int)],axis=0,return_inverse=True,return_counts=True)
u=u4[:,:3];n=len(u)
raw_edges=np.array([e.vertices[:] for e in o.data.edges]);edges=np.unique(np.sort(inv[raw_edges],axis=1),axis=0);edges=edges[edges[:,0]!=edges[:,1]]
src=np.r_[edges[:,0],edges[:,1]];dst=np.r_[edges[:,1],edges[:,0]];degree=np.bincount(src,minlength=n)
def mean(value):return np.c_[*[np.bincount(src,weights=value[dst,k],minlength=n)/np.maximum(degree,1) for k in range(3)]]
def reduce(value):
    result=np.zeros((n,3));np.add.at(result,inv,value);return result/count[:,None]
regions={
 'head-turn':(np.array([0,-.26,.67]),np.array([.31,.28,.16])),
 'head-down':(np.array([0,-.26,.67]),np.array([.31,.28,.16])),
 'neck-bend':(np.array([0,-.15,.60]),np.array([.18,.20,.14])),
 'waist-bend':(np.array([0,-.15,.30]),np.array([.24,.22,.20])),
 'waist-twist':(np.array([0,-.15,.30]),np.array([.24,.22,.20])),
 'left-hip':(np.array([.12,-.14,.18]),np.array([.13,.16,.15])),
 'right-hip':(np.array([-.12,-.14,.18]),np.array([.13,.16,.15])),
 'left-knee':(np.array([.15,-.13,.12]),np.array([.12,.14,.12])),
 'right-knee':(np.array([-.15,-.13,.12]),np.array([.12,.14,.12])),
}
result={}
for name,(center,radius) in regions.items():
    pose(name);d=reduce(vertices(o)-r);lap=d-mean(d);mask=np.linalg.norm((u-center)/radius,axis=1)<1
    score=np.linalg.norm(lap[mask],axis=1)
    result[name]={'rms_m':float(np.sqrt(np.mean(score**2))),'p99_m':float(np.percentile(score,99)),'max_m':float(score.max())}
pose('neutral')
# Boundary components of the welded physical surface; lip slit excluded by z.
f=inv[np.array([p.vertices[:] for p in o.data.polygons])]
# Use position-only welding to find the two original eye socket loops.
uu,ii,cc=np.unique(np.round(r,7),axis=0,return_inverse=True,return_counts=True)
f=ii[np.array([p.vertices[:] for p in o.data.polygons])];all_e=np.sort(np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),axis=1)
ee,ec=np.unique(all_e,axis=0,return_counts=True);be=ee[ec==1]
eyes={}
for side in ['L','R']:
    sign=1 if side=='L' else -1
    selected=be[(uu[be].mean(1)[:,2]>.79)&(uu[be].mean(1)[:,0]*sign>0)]
    adj={}
    for x,y in selected:adj.setdefault(int(x),set()).add(int(y));adj.setdefault(int(y),set()).add(int(x))
    start=min(adj);order=[start];prev=-1;current=start
    while True:
        nxt=next((v for v in adj[current] if v!=prev),start)
        if nxt==start:break
        order.append(nxt);prev,current=current,nxt
        if len(order)>len(adj)+1:raise RuntimeError('Boundary is not a simple ring')
    rr=uu[order];lap=rr-(np.roll(rr,1,0)+np.roll(rr,-1,0))/2
    eye=bpy.data.objects['Eye.'+side];eye_r=float(np.linalg.norm(vertices(eye)-np.array(eye.matrix_world.translation),axis=1).mean())
    eyes[side]={'vertices':len(order),'degree_range':[min(map(len,adj.values())),max(map(len,adj.values()))],
        'max_kink_m':float(np.linalg.norm(lap,axis=1).max()),'rms_kink_m':float(np.sqrt(np.mean(lap**2))),
        'radius_m':eye_r,'rim_radius_range':list(map(float,[np.linalg.norm(rr-np.array(eye.matrix_world.translation),axis=1).min(),np.linalg.norm(rr-np.array(eye.matrix_world.translation),axis=1).max()]))}
    np.save(OUT/('eye-loop-'+side+'-'+label+'.npy'),rr)
rep={'target':str(target),'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'deformation':result,'eyelids':eyes}
(OUT/('measure-'+label+'.json')).write_text(json.dumps(rep,indent=2));print(json.dumps(rep))
