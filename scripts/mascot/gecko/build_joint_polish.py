"""Local weight-field cleanup and a continuous rounded eye socket boundary."""
import hashlib,json,sys
from pathlib import Path
import bpy,numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree
sys.path.insert(0,str(Path(__file__).resolve().parent))
from polish_common import OUT,SOURCE,DEST,pose,vertices
OUT.mkdir(parents=True,exist_ok=True)
sha=hashlib.sha256(SOURCE.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
a=bpy.data.objects['Armature'];action=a.animation_data.action
pose('neutral');o=bpy.data.objects['char1'];r=vertices(o);names=list(o.vertex_groups.keys())
w=np.zeros((len(r),len(names)))
for v in o.data.vertices:
    for g in v.groups:w[v.index,g.group]=g.weight
jidx=names.index('Jaw');jaw=w[:,jidx]
u4,inv,count=np.unique(np.c_[np.round(r,7),(jaw>.001).astype(int)],axis=0,return_inverse=True,return_counts=True)
u=u4[:,:3];n=len(u);uw=np.zeros((n,len(names)));np.add.at(uw,inv,w);uw/=count[:,None]
edges=np.unique(np.sort(inv[np.array([e.vertices[:] for e in o.data.edges])],axis=1),axis=0);edges=edges[edges[:,0]!=edges[:,1]]
src=np.r_[edges[:,0],edges[:,1]];dst=np.r_[edges[:,1],edges[:,0]];degree=np.bincount(src,minlength=n)
def smooth(v):v=np.clip(v,0,1);return v*v*(3-2*v)
regions=[((0,-.17,.59),(.19,.22,.18)),((0,-.15,.32),(.24,.23,.23)),
         ((.13,-.14,.14),(.15,.17,.18)),((-.13,-.14,.14),(.15,.17,.18))]
alpha=np.zeros(n)
for center,radius in regions:
    rho=np.linalg.norm((u-np.array(center))/np.array(radius),axis=1)
    alpha=np.maximum(alpha,smooth((1-rho)/.35))
# Keep the actual tail skin and arms outside the edited fields.
tail=[i for i,name in enumerate(names) if name.startswith('Tail.')]
alpha*=1-smooth(uw[:,tail].sum(1)/.02)
alpha[(abs(u[:,0])>.23)&(u[:,2]>.32)]=0
alpha[u[:,2]>.67]=0
candidate=uw.copy()
# Jaw weights and their sharp lip boundary are deliberately not blurred.
frozen=[jidx,*tail];free=[i for i in range(len(names)) if i not in frozen]
available=1-uw[:,frozen].sum(1)
field=np.divide(uw[:,free],available[:,None],out=np.zeros((n,len(free))),where=available[:,None]>1e-8)
for iteration in range(190):
    mean=np.c_[*[np.bincount(src,weights=field[dst,k],minlength=n)/np.maximum(degree,1) for k in range(len(free))]]
    field+=.45*alpha[:,None]*(mean-field)
candidate[:,free]=field*available[:,None]
# All the face above the neck follows Head rigidly; blend only in the neck.
head=smooth((u[:,2]-.545)/.11)
face=np.zeros_like(candidate[:,free]);face[:,free.index(names.index('mixamorig:Head'))]=available
candidate[:,free]=(1-head[:,None])*candidate[:,free]+head[:,None]*face
candidate[:,frozen]=uw[:,frozen]
cw=candidate[inv]
changed=np.max(abs(cw-w),axis=1)>1e-7
for gi,group in enumerate(o.vertex_groups):
    for vi in np.flatnonzero(changed):
        val=float(cw[vi,gi])
        if val>1e-8:group.add([int(vi)],val,'REPLACE')
        else:group.remove([int(vi)])

# Find the two original eyelid holes on a position-welded copy of the graph.
pu,pi,pc=np.unique(np.round(r,7),axis=0,return_inverse=True,return_counts=True)
f=pi[np.array([p.vertices[:] for p in o.data.polygons])]
ee,ec=np.unique(np.sort(np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),axis=1),axis=0,return_counts=True)
boundary=ee[ec==1];offset=np.zeros_like(pu);eyereport={}
loopverts=np.array([l.vertex_index for l in o.data.loops])
uv=np.array([v.uv[:] for v in o.data.uv_layers.active.data]);newuv=uv.copy()
triangles=np.array([p.vertices[:] for p in o.data.polygons])
triangle_loops=np.array([p.loop_indices[:] for p in o.data.polygons])
surface=BVHTree.FromPolygons([Vector(p) for p in r],triangles.tolist())
for side in ['L','R']:
    sign=1 if side=='L' else -1
    e=boundary[(pu[boundary].mean(1)[:,2]>.79)&(pu[boundary].mean(1)[:,0]*sign>0)]
    adj={}
    for x,y in e:adj.setdefault(int(x),set()).add(int(y));adj.setdefault(int(y),set()).add(int(x))
    assert all(len(v)==2 for v in adj.values())
    start=min(adj);order=[start];prev=-1;current=start
    while True:
        nxt=next(v for v in adj[current] if v!=prev)
        if nxt==start:break
        order.append(nxt);prev,current=current,nxt
    loop=pu[order];length=np.linalg.norm(np.roll(loop,-1,0)-loop,axis=1)
    t=np.r_[0,np.cumsum(length[:-1])]/length.sum()*2*np.pi
    basis=np.c_[np.ones(len(t)),*[f(k*t) for k in range(1,6) for f in (np.cos,np.sin)]]
    fitted=basis@np.linalg.lstsq(basis,loop,rcond=None)[0]
    eye=bpy.data.objects['Eye.'+side];center=np.array(eye.matrix_world.translation)
    radius=float(np.linalg.norm(vertices(eye)-center,axis=1).mean())
    radial=fitted-center;rad=np.linalg.norm(radial,axis=1)
    # The clean edge slightly intersects the complete globe, preventing a slit.
    fitted=center+radial*(np.minimum(rad,radius-.0012)/rad)[:,None]
    delta=fitted-loop
    kd=KDTree(len(loop))
    for i,p in enumerate(loop):kd.insert(Vector(p),i)
    kd.balance()
    # Reproject only the innermost cut strip onto the adjacent clean eyelid UV.
    # This removes white fragments left from the old attached eye without painting
    # or changing any texture image, iris, pupil, or the surrounding skin UV.
    loopcenter=loop.mean(0);_,_,axes=np.linalg.svd(loop-loopcenter,full_matrices=False)
    outward=loop-loopcenter;outward-=np.outer(outward@axes[-1],axes[-1])
    outward/=np.linalg.norm(outward,axis=1)[:,None]
    samples=loop+outward*.0055
    sampleuv=[]
    for pt in samples:
        hit,_,fi,_=surface.find_nearest(Vector(pt));face=triangles[fi];pts=r[face]
        v0,v1,v2=pts[1]-pts[0],pts[2]-pts[0],np.array(hit)-pts[0]
        d00,d01,d11,d20,d21=np.dot(v0,v0),np.dot(v0,v1),np.dot(v1,v1),np.dot(v2,v0),np.dot(v2,v1)
        denom=d00*d11-d01*d01
        b=(d11*d20-d01*d21)/denom;c=(d00*d21-d01*d20)/denom
        sampleuv.append(np.array([1-b-c,b,c])@uv[triangle_loops[fi]])
    sampleuv=np.array(sampleuv)
    vertex_samples={}
    for vi,p in enumerate(pu):
        _,idx,distance=kd.find(Vector(p))
        if distance>=.021:continue
        neighbors=(idx+np.arange(-3,4))%len(loop)
        dist=np.linalg.norm(loop[neighbors]-p,axis=1)
        ww=np.exp(-(dist/.012)**2);ww/=ww.sum()
        offset[vi]+=smooth((.021-distance)/.015)*(ww[:,None]*delta[neighbors]).sum(0)
        # Sink old folded cut-strip triangles under the globe as well as the
        # boundary itself, so no leftover sliver can project over the iris.
        if distance<.016:
            relative=p+offset[vi]-center;rr=np.linalg.norm(relative)
            if rr>radius-.0012:
                tucked=center+relative*((radius-.0012)/rr)
                blend=smooth((.016-distance)/.009)
                offset[vi]+=blend*(tucked-p-offset[vi])
        if distance<.0075:vertex_samples[vi]=(idx,smooth((.0075-distance)/.005))
    offset[order]=delta
    for li,vi in enumerate(loopverts):
        entry=vertex_samples.get(pi[vi])
        if entry is None:continue
        idx,blend=entry
        # Never interpolate across distant UV chart islands.
        if np.linalg.norm(sampleuv[idx]-uv[li])<.08:newuv[li]=(1-blend)*uv[li]+blend*sampleuv[idx]
    eyereport[side]={'boundary_vertices':len(order),'maximum_edge_adjustment_m':float(np.linalg.norm(delta,axis=1).max()),'eye_radius_m':radius}
newr=r+offset[pi]
local=(newr-np.array(o.matrix_world.translation))@np.linalg.inv(np.array(o.matrix_world)[:3,:3]).T
affected=np.linalg.norm(offset[pi],axis=1)>1e-9
local[~affected]=np.array([v.co[:] for v in o.data.vertices])[~affected]
o.data.vertices.foreach_set('co',local.astype(np.float32).ravel());o.data.update()
o.data.uv_layers.active.data.foreach_set('uv',newuv.astype(np.float32).ravel())
# Recompute normals only in the edited eye band; preserve every other custom normal.
oldnorm=np.array([c.vector[:] for c in o.data.corner_normals])
# Face area weighted welded normals prevent UV seams from becoming shading seams.
tri=np.array([p.vertices[:] for p in o.data.polygons]);normal=np.cross(newr[tri[:,1]]-newr[tri[:,0]],newr[tri[:,2]]-newr[tri[:,0]])
sum_normal=np.zeros_like(pu)
for k in range(3):np.add.at(sum_normal,pi[tri[:,k]],normal)
sum_normal/=np.maximum(np.linalg.norm(sum_normal,axis=1)[:,None],1e-20)
oldnorm[affected[loopverts]]=sum_normal[pi[loopverts[affected[loopverts]]]]
o.data.normals_split_custom_set(oldnorm)

# Original mouth/tongue action, bones, eye meshes and textures are retained.
a.animation_data.action=action
bpy.context.scene.frame_set(1);bpy.context.view_layer.update()
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            rv=area.spaces.active.region_3d;rv.view_location=(0,-.1,.59);rv.view_distance=2.3
            rv.view_rotation=Vector((.3,-2,.15)).to_track_quat('Z','Y');rv.view_perspective='ORTHO'
bpy.ops.wm.save_as_mainfile(filepath=str(DEST),compress=True)
assert hashlib.sha256(SOURCE.read_bytes()).hexdigest()==sha
report={'source':str(SOURCE),'source_sha256':sha,'output':str(DEST),'changed_weight_vertices':int(changed.sum()),
        'changed_geometry_vertices':int(affected.sum()),'geometry_max_adjustment_m':float(np.linalg.norm(newr-r,axis=1).max()),
        'reprojected_inner_eyelid_uv_corners':int((np.linalg.norm(newuv-uv,axis=1)>1e-8).sum()),
        'eyes':eyereport,'original_jaw_weights_preserved':bool(np.max(abs(cw[:,jidx]-w[:,jidx]))<1e-7),
        'original_tail_weights_preserved':bool(np.max(abs(cw[:,tail]-w[:,tail]))<1e-7),
        'weight_sum_max_error':float(np.max(abs(cw.sum(1)-1))),'web_integration':False}
(OUT/'build.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))
