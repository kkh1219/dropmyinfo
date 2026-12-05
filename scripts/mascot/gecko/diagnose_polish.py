"""Quantify shared-surface weights and boundary defects before editing."""
from pathlib import Path
import json,sys
import bpy,numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parent))
from polish_common import OUT,SOURCE,pose,vertices
bpy.ops.wm.open_mainfile(filepath=str(SOURCE));pose('neutral')
o=bpy.data.objects['char1'];r=vertices(o);names=list(o.vertex_groups.keys())
w=np.zeros((len(r),len(names)))
for v in o.data.vertices:
    for g in v.groups:w[v.index,g.group]=g.weight
u,inv,count=np.unique(np.round(r,7),axis=0,return_inverse=True,return_counts=True)
mx=np.full((len(u),len(names)),-np.inf);mn=np.full_like(mx,np.inf)
np.maximum.at(mx,inv,w);np.minimum.at(mn,inv,w)
bad=np.where((mx-mn).max(1)>1e-5)[0]
f=np.array([p.vertices[:] for p in o.data.polygons]);uf=inv[f]
e=np.sort(np.concatenate((uf[:,[0,1]],uf[:,[1,2]],uf[:,[2,0]])),axis=1)
ue,ec=np.unique(e,axis=0,return_counts=True);boundary=ue[ec==1]
np.savez_compressed(OUT/'diagnostic.npz',u=u,inverse=inv,count=count,faces=uf,weights=w,boundary=boundary)
boundary_stats=[]
adj={}
for x,y in boundary:
    adj.setdefault(int(x),set()).add(int(y));adj.setdefault(int(y),set()).add(int(x))
seen=set()
for start in adj:
    if start in seen:continue
    ids=set([start]);todo=[start];seen.add(start)
    while todo:
        for v in adj[todo.pop()]:
            if v not in seen:seen.add(v);ids.add(v);todo.append(v)
    rows=u[list(ids)]
    boundary_stats.append({'vertices':len(ids),'bounds':[rows.min(0).tolist(),rows.max(0).tolist()],'center':rows.mean(0).tolist()})
rep={'shared_weight_mismatches':len(bad),'bad_weight_positions':u[bad].tolist(),'boundary_components':boundary_stats}
(OUT/'diagnostic.json').write_text(json.dumps(rep,indent=2));print(json.dumps(rep))
