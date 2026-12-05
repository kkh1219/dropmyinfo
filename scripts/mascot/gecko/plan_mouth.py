import numpy as np,heapq,json
from pathlib import Path
O=Path(__file__).resolve().parents[3]/'test-results/gecko-mouth-review';O.mkdir(parents=True,exist_ok=True)
D=np.load(str(O/'gecko-mouth14.npz'));r=D['positions'];f=D['faces'];col=D['colors'];u,first,inv=np.unique(np.round(r,6),axis=0,return_index=True,return_inverse=True);u=r[first];uf=inv[f];cols=col[first];region=(abs(u[:,0])<.302)&(u[:,2]>.692)&(u[:,2]<.805)&(u[:,1]<-.245)
xk=np.array([0,.04,.08,.12,.16,.20,.22,.26,.285,.30]);zk=np.array([.732,.730,.727,.724,.725,.731,.737,.752,.769,.781]);yg=np.array([-.491,-.477,-.451,-.422,-.389,-.356,-.340,-.305,-.282,-.267])
def guide(x):return np.interp(abs(x),xk,zk),np.interp(abs(x),xk,yg)
z,y=guide(u[:,0]);region&=(abs(u[:,2]-z)<.018)&(abs(u[:,1]-y)<.035)
edges={}
for fi,face in enumerate(uf):
 for a,b in zip(face,np.roll(face,-1)):
  key=tuple(sorted((int(a),int(b))));edges.setdefault(key,[]).append(fi)
adj={}
for (a,b),faces in edges.items():
 if region[a] and region[b]:adj.setdefault(a,[]).append(b);adj.setdefault(b,[]).append(a)
vr=np.array(list(adj));start=vr[np.argmin(np.linalg.norm((u[vr]-np.array([-.285,-.282,.769]))*np.array([1,1,1.4]),axis=1))];end=vr[np.argmin(np.linalg.norm((u[vr]-np.array([.285,-.282,.769]))*np.array([1,1,1.4]),axis=1))]
cost=1+((u[:,2]-z)/.006)**2+((u[:,1]-y)/.025)**2+.2*((cols[:,2]/np.maximum(cols[:,0],.01)-.68)/.25)**2
# Favor the existing concave lip groove without moving any surface points.
normal=np.zeros_like(u);lap=np.zeros_like(u);counts=np.zeros(len(u))
for (a,b) in edges:
 if region[a]:lap[a]+=u[b]-u[a];counts[a]+=1
 if region[b]:lap[b]+=u[a]-u[b];counts[b]+=1
fn=np.cross(u[uf[:,1]]-u[uf[:,0]],u[uf[:,2]]-u[uf[:,0]])
for i in range(3):np.add.at(normal,uf[:,i],fn)
normal/=np.maximum(np.linalg.norm(normal,axis=1)[:,None],1e-12);lap/=np.maximum(counts[:,None],1);concavity=np.sum(lap*normal,axis=1);cost/=1+np.clip(concavity/.0006,0,5)
queue=[(0.,int(start))];dist={int(start):0.};prev={}
while queue:
 dd,node=heapq.heappop(queue)
 if dd!=dist[node]:continue
 if node==end:break
 for nb in adj[node]:
  w=np.linalg.norm(u[node]-u[nb])*(cost[node]+cost[nb])*.5;nd=dd+w
  if nd<dist.get(nb,float('inf')):dist[nb]=nd;prev[nb]=node;heapq.heappush(queue,(nd,nb))
assert int(end) in dist,'no curved lip path';path=[int(end)]
while path[-1]!=start:path.append(prev[path[-1]])
path=path[::-1];p=u[path];assert len(path)>60 and np.ptp(p[:,0])>.54
np.savez_compressed(str(O/'gecko-mouth-path.npz'),unique=u,first=first,inverse=inv,faces=uf,path=np.array(path),normals=normal)
report={'path_vertices':len(path),'endpoints':p[[0,-1]].tolist(),'bounds':[p.min(0).tolist(),p.max(0).tolist()],'guide_z_error_max_m':float(np.max(abs(p[:,2]-guide(p[:,0])[0]))),'length_m':float(np.linalg.norm(np.diff(p,axis=0),axis=1).sum()),'linearity_z_range_m':float(np.ptp(p[:,2]))};(O/'mouth-cut-plan.json').write_text(json.dumps(report,indent=2));print('MOUTH_PATH',json.dumps(report))
