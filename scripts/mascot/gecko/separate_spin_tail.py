"""Keep original outer triangles; close a rotating tail and its hidden socket."""
import bpy
import numpy as np
from mathutils import Matrix

def separate_tail(a):
    original=bpy.data.objects['char1'];mesh=original.data;matrix=original.matrix_world.copy()
    local=np.array([v.co[:] for v in mesh.vertices]);world=local@np.array(matrix)[:3,:3].T+np.array(matrix.translation)
    names=list(original.vertex_groups.keys());w=np.zeros((len(local),len(names)))
    for v in mesh.vertices:
        for g in v.groups:w[v.index,g.group]=g.weight
    uv=np.array([v.uv[:] for v in mesh.uv_layers.active.data]);norm=np.array([c.vector[:] for c in mesh.corner_normals])
    tailgroups=[i for i,n in enumerate(names) if n.startswith('Tail.')]
    materials=list(mesh.materials)
    # This plane is within the thick attachment, behind the torso.
    plane_world=.02;plane=(plane_world-float(matrix.translation.y))/float(matrix.to_scale().y)
    parts={name:{'co':[],'source':[],'weight':[],'faces':[],'uv':[],'normal':[],'mat':[],'cache':{},'cut':{},'source_loop':[]} for name in ['body','tail']}
    candidates=np.where((world[:,1]>.10)&(world[:,1]<.18)&(world[:,2]>.24)&(world[:,2]<.35))[0]
    sample=int(candidates[np.argmin(np.linalg.norm(world[candidates]-np.array([.10,.14,.30]),axis=1))])
    sample_loop=next(l.index for l in mesh.loops if l.vertex_index==sample);capuv=uv[sample_loop]

    def vertex(part,point):
        key,co,weights,source,_,_,_=point
        if key not in part['cache']:
            idx=len(part['co']);part['cache'][key]=idx;part['co'].append(co);part['source'].append(source);part['weight'].append(weights)
            if key[0]=='edge':part['cut'][tuple(np.round(co,6))]=idx
        return part['cache'][key]

    def face(part,points,material):
        if len(points)<3:return
        indices=[vertex(part,p) for p in points]
        # Triangulate clipped quads without moving their plane.
        for i in range(1,len(indices)-1):
            order=[0,i,i+1];part['faces'].append([indices[j] for j in order])
            part['uv'].extend([points[j][4] for j in order]);part['normal'].extend([points[j][5] for j in order]);part['mat'].append(material)
            part['source_loop'].extend([points[j][6] for j in order])

    def clip(points,positive):
        result=[]
        for current,nxt in zip(points,points[1:]+points[:1]):
            inside=(current[1][1]>=plane) if positive else (current[1][1]<=plane)
            nextinside=(nxt[1][1]>=plane) if positive else (nxt[1][1]<=plane)
            if inside:result.append(current)
            if inside!=nextinside:
                t=(plane-current[1][1])/(nxt[1][1]-current[1][1])
                co=current[1]*(1-t)+nxt[1]*t;co[1]=plane
                normal=current[5]*(1-t)+nxt[5]*t;normal/=np.linalg.norm(normal)
                result.append((('edge',*sorted([current[0][1],nxt[0][1]])),co,current[2]*(1-t)+nxt[2]*t,-1,current[4]*(1-t)+nxt[4]*t,normal,-1))
        return result

    split=0
    for polygon in mesh.polygons:
        points=[(('vertex',int(vi)),local[vi],w[vi],int(vi),uv[li],norm[li],int(li)) for vi,li in zip(polygon.vertices,polygon.loop_indices)]
        ids=list(polygon.vertices)
        if world[ids,2].max()>=.60 or world[ids,1].max()<=plane_world:
            face(parts['body'],points,polygon.material_index)
        elif world[ids,1].min()>=plane_world:
            face(parts['tail'],points,polygon.material_index)
        else:
            split+=1;face(parts['body'],clip(points,False),polygon.material_index);face(parts['tail'],clip(points,True),polygon.material_index)
    objects={};cap_counts={}
    for name,part in parts.items():
        coords=np.array(part['co']);weights=np.array(part['weight']);source=np.array(part['source'],np.int32)
        if name=='body':weights[:,tailgroups]=0
        else:
            bodygroups=[i for i in range(len(names)) if i not in tailgroups];weights[:,bodygroups]=0
        sums=weights.sum(1)
        assert sums.min()>1e-6,(name,'unbound cut vertex')
        weights/=sums[:,None]
        ring=list(part['cut'].values());center=coords[ring].mean(0)
        angles=np.arctan2(coords[ring,2]-center[2],coords[ring,0]-center[0]);ring=[ring[i] for i in np.argsort(angles)]
        # The two capped ends overlap inside the thick attachment.
        center[1]=plane+(.6 if name=='body' else -.2)
        ci=len(coords);coords=np.vstack([coords,center]);source=np.r_[source,-1]
        cw=np.zeros(len(names));cw[names.index('mixamorig:Hips' if name=='body' else 'Tail.01')]=1
        weights=np.vstack([weights,cw])
        for i,x in enumerate(ring):
            y=ring[(i+1)%len(ring)];faceids=[x,y,ci] if name=='tail' else [y,x,ci]
            part['faces'].append(faceids);part['uv'].extend([capuv]*3)
            part['normal'].extend([[0,-1 if name=='tail' else 1,0]]*3);part['mat'].append(0)
            part['source_loop'].extend([-1]*3)
        cap_counts[name]=len(ring)
        data=bpy.data.meshes.new('Gecko_Closed_'+name);data.from_pydata(coords.tolist(),[],part['faces']);data.update()
        for material in materials:data.materials.append(material)
        layer=data.uv_layers.new(name='UVMap');layer.data.foreach_set('uv',np.array(part['uv'],np.float32).ravel())
        data.polygons.foreach_set('material_index',np.array(part['mat'],np.int32));data.polygons.foreach_set('use_smooth',np.ones(len(data.polygons),bool))
        data.normals_split_custom_set(np.array(part['normal']).tolist())
        attr=data.attributes.new('source_vertex','INT','POINT');attr.data.foreach_set('value',source)
        attr=data.attributes.new('source_loop','INT','CORNER');attr.data.foreach_set('value',np.array(part['source_loop'],np.int32))
        if name=='body':
            obj=original;obj.data=data
            for groupname in names:
                if not obj.vertex_groups.get(groupname):obj.vertex_groups.new(name=groupname)
        else:
            obj=bpy.data.objects.new('Tail.Surface',data);bpy.context.scene.collection.objects.link(obj)
            obj.parent=a;obj.matrix_world=matrix
            for groupname in names:obj.vertex_groups.new(name=groupname)
            modifier=obj.modifiers.new('Tail skin','ARMATURE');modifier.object=a;modifier.use_deform_preserve_volume=False
        # Existing group assignments are per mesh vertex; rebuild both mappings.
        for group in obj.vertex_groups:
            for vi in np.flatnonzero(weights[:,group.index]>1e-8):group.add([int(vi)],float(weights[vi,group.index]),'REPLACE')
        objects[name]=obj
    return {'split_triangles':split,'new_inner_cap_triangles':cap_counts,'body_vertices':len(objects['body'].data.vertices),'tail_vertices':len(objects['tail'].data.vertices),'cut_world_y_m':plane_world,'tail_object':'Tail.Surface','original_outer_surface_coordinates_retained':True,'socket_is_intentionally_overlapping':True}
