"""Small dependency-free GLB/accessor helpers for export evidence and validation."""
import json, struct
from pathlib import Path
import numpy as np

TYPES = {'SCALAR':1, 'VEC2':2, 'VEC3':3, 'VEC4':4, 'MAT4':16}
DTYPES = {5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}

def read(path):
    raw = Path(path).read_bytes()
    assert raw[:4] == b'glTF' and struct.unpack_from('<I',raw,4)[0] == 2
    offset=12; doc=None; binary=b''
    while offset<len(raw):
        length,kind=struct.unpack_from('<II',raw,offset);offset+=8
        data=raw[offset:offset+length];offset+=length
        if kind==0x4e4f534a: doc=json.loads(data)
        elif kind==0x004e4942: binary=data
    return doc, bytearray(binary)

def accessor(doc,binary,index):
    a=doc['accessors'][index];components=TYPES[a['type']];dtype=np.dtype(DTYPES[a['componentType']])
    if 'bufferView' in a:
        v=doc['bufferViews'][a['bufferView']];start=v.get('byteOffset',0)+a.get('byteOffset',0)
        data=np.ndarray((a['count'],components),dtype=dtype,buffer=binary,offset=start,
                        strides=(v.get('byteStride',components*dtype.itemsize),dtype.itemsize)).copy()
    else: data=np.zeros((a['count'],components),dtype=dtype)
    if 'sparse' in a:
        s=a['sparse'];i=s['indices'];v=s['values']
        ib=doc['bufferViews'][i['bufferView']];vb=doc['bufferViews'][v['bufferView']]
        ids=np.frombuffer(binary,dtype=DTYPES[i['componentType']],count=s['count'],offset=ib.get('byteOffset',0)+i.get('byteOffset',0))
        values=np.frombuffer(binary,dtype=dtype,count=s['count']*components,offset=vb.get('byteOffset',0)+v.get('byteOffset',0)).reshape(-1,components)
        data[ids]=values
    if a.get('normalized') and a['componentType']!=5126:
        maximum=np.iinfo(dtype).max;data=np.maximum(data.astype(float)/maximum,-1)
    return data

def append(doc,binary,array,kind):
    array=np.ascontiguousarray(array,dtype='<f4')
    while len(binary)%4:binary.append(0)
    vi=len(doc['bufferViews']);doc['bufferViews'].append({'buffer':0,'byteOffset':len(binary),'byteLength':array.nbytes})
    binary.extend(array.tobytes());index=len(doc['accessors'])
    a={'bufferView':vi,'componentType':5126,'count':int(array.size/TYPES[kind]),'type':kind}
    if kind=='SCALAR':a.update(min=[float(array.min())],max=[float(array.max())])
    doc['accessors'].append(a);return index

def write(path,doc,binary):
    doc['buffers']=[{'byteLength':len(binary)}]
    js=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode()
    js+=b' '*((-len(js))%4);binary+=b'\0'*((-len(binary))%4)
    Path(path).write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(js)+8+len(binary))+
                           struct.pack('<II',len(js),0x4e4f534a)+js+
                           struct.pack('<II',len(binary),0x004e4942)+binary)

def split_clips(raw_path,dest,clips,fps=30):
    doc,binary=read(raw_path);sources=doc['animations'];result=[]
    for name,(first,last) in clips.items():
        start,end=(first-1)/fps,(last-1)/fps
        anim={'name':name,'channels':[],'samplers':[]}
        for source in sources:
            for channel in source['channels']:
                sampler=source['samplers'][channel['sampler']]
                assert sampler.get('interpolation','LINEAR') in ['LINEAR','STEP']
                times=accessor(doc,binary,sampler['input']).ravel()
                output=accessor(doc,binary,sampler['output'])
                multiplicity=len(output)//len(times)
                values=output.reshape(len(times),multiplicity,-1)
                mask=(times>=start-1e-5)&(times<=end+1e-5)
                if not mask.any():continue
                ts=np.clip(times[mask]-start,0,end-start)
                selected=values[mask]
                # Exporter retains constants as two endpoint samples. Replicate
                # constants across this clip when its interval was optimized out.
                if ts[0]>.00001 or ts[-1]<end-start-.00001:
                    raise AssertionError((name,channel['target'],times[[0,-1]],ts[[0,-1]]))
                if np.max(abs(selected-selected[0]))<1e-9:
                    ts=np.array([0,end-start]);selected=selected[[0,-1]]
                if name!='Fullbody_Review' and np.max(abs(selected-selected[0]))<1e-6:
                    # Reusable gestures affect only their moving controls. This
                    # avoids a tail clip resetting gaze, jaw, or tongue states.
                    continue
                ai=append(doc,binary,ts,'SCALAR')
                ao=append(doc,binary,selected.reshape(-1,output.shape[1]),doc['accessors'][sampler['output']]['type'])
                ci=len(anim['samplers']);anim['samplers'].append({'input':ai,'output':ao,'interpolation':sampler.get('interpolation','LINEAR')})
                anim['channels'].append({'sampler':ci,'target':channel['target']})
        result.append(anim)
    doc['animations']=result
    # Remove unreferenced master animation accessors/buffer payload by repacking
    # every referenced bufferView (meshes, skins, images, sparse targets, clips).
    used_accessors=set()
    for mesh in doc['meshes']:
        for p in mesh['primitives']:
            used_accessors.update(p['attributes'].values())
            if 'indices' in p:used_accessors.add(p['indices'])
            for target in p.get('targets',[]):used_accessors.update(target.values())
    for skin in doc.get('skins',[]):
        if 'inverseBindMatrices' in skin:used_accessors.add(skin['inverseBindMatrices'])
    for anim in result:
        for s in anim['samplers']:used_accessors.update([s['input'],s['output']])
    used_views={im['bufferView'] for im in doc.get('images',[]) if 'bufferView' in im}
    for ai in used_accessors:
        a=doc['accessors'][ai]
        if 'bufferView' in a:used_views.add(a['bufferView'])
        if 'sparse' in a:used_views.update(a['sparse'][k]['bufferView'] for k in ['indices','values'])
    new_binary=bytearray();mapping={}
    for vi in sorted(used_views):
        v=doc['bufferViews'][vi];start=v.get('byteOffset',0);size=v['byteLength']
        while len(new_binary)%4:new_binary.append(0)
        mapping[vi]=len(mapping);v['byteOffset']=len(new_binary);new_binary.extend(binary[start:start+size])
    amapping={old:new for new,old in enumerate(sorted(used_accessors))}
    for mesh in doc['meshes']:
        for p in mesh['primitives']:
            p['attributes']={k:amapping[v] for k,v in p['attributes'].items()}
            if 'indices' in p:p['indices']=amapping[p['indices']]
            for target in p.get('targets',[]):
                for k,v in list(target.items()):target[k]=amapping[v]
    for skin in doc.get('skins',[]):
        if 'inverseBindMatrices' in skin:skin['inverseBindMatrices']=amapping[skin['inverseBindMatrices']]
    for anim in result:
        for s in anim['samplers']:
            for k in ['input','output']:s[k]=amapping[s[k]]
    for im in doc.get('images',[]):
        if 'bufferView' in im:im['bufferView']=mapping[im['bufferView']]
    new_accessors=[]
    for ai in sorted(used_accessors):
        a=doc['accessors'][ai]
        if 'bufferView' in a:a['bufferView']=mapping[a['bufferView']]
        if 'sparse' in a:
            for k in ['indices','values']:a['sparse'][k]['bufferView']=mapping[a['sparse'][k]['bufferView']]
        new_accessors.append(a)
    doc['accessors']=new_accessors;doc['bufferViews']=[doc['bufferViews'][vi] for vi in sorted(used_views)]
    write(dest,doc,new_binary)
    return {'clips':[{'name':a['name'],'channels':len(a['channels'])} for a in result],
            'bytes':Path(dest).stat().st_size,'raw_bytes':Path(raw_path).stat().st_size}
