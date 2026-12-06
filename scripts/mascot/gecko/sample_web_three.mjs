// Exercise the project's actual Three.js loader, mixer, morphs and CPU skinning.
// No browser UI or production feature is enabled. Images are decoded separately
// by the asset validator; the loader receives an inert image bitmap here.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const { GLTFLoader }=await import(path.join(root,'frontend/node_modules/three/examples/jsm/loaders/GLTFLoader.js'));
const THREE=await import(path.join(root,'frontend/node_modules/three/build/three.module.js'));
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:2048,height:2048,close(){}});
const out=path.join(root,'test-results/gecko-web-export');
const raw=fs.readFileSync(path.join(root,'assets/mascot/export/gecko-22-web.glb'));
const gltf=await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'');
const samples=JSON.parse(fs.readFileSync(path.join(out,'samples.json'),'utf8'));
const meshes=[];gltf.scene.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o)});
const clips=JSON.parse(fs.readFileSync(path.join(out,'clip-ranges.json'),'utf8'));
const results=[];const mixer=new THREE.AnimationMixer(gltf.scene);
const bindings=[];
for(const mesh of meshes){
  const indices=mesh.geometry.attributes.skinIndex;const weights=mesh.geometry.attributes.skinWeight;
  const data=new Float32Array(indices.count*samples.bones.length);
  const clean=s=>s.replace(/[^a-zA-Z0-9_]/g,'');
  for(let i=0;i<indices.count;i++)for(let k=0;k<4;k++){
    const bone=mesh.skeleton.bones[indices.getComponent(i,k)].name;
    const j=samples.bones.findIndex(n=>clean(n)===clean(bone));
    if(j<0)throw Error(bone);data[i*samples.bones.length+j]+=weights.getComponent(i,k);
  }
  const file=`binding-${bindings.length}.bin`;fs.writeFileSync(path.join(out,file),new Uint8Array(data.buffer));
  bindings.push({mesh:mesh.name,file});
}
for(const clip of gltf.animations){
  const range=clips[clip.name];
  const frames=samples.frames.filter(f=>f>=range[0]&&f<=range[1]);
  const action=mixer.clipAction(clip);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
  for(const f of frames){
    action.time=(f-range[0])/30;mixer.update(0);gltf.scene.updateMatrixWorld(true);
    for(const mesh of meshes){
      mesh.skeleton.update();
      const data=new Float32Array(mesh.geometry.attributes.position.count*3);const v=new THREE.Vector3();
      for(let i=0;i<data.length/3;i++){
        mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
        // glTF Y-up => Blender Z-up.
        data.set([v.x,-v.z,v.y],i*3);
      }
      const file=`three-${results.length}.bin`;fs.writeFileSync(path.join(out,file),new Uint8Array(data.buffer));
      results.push({clip:clip.name,frame:f,mesh:mesh.name,file,count:data.length/3});
    }
  }
  action.stop();mixer.stopAllAction();
}
// Dense tail-root and loop checks in the actual web runtime.
const rig=gltf.scene.getObjectByName('Armature');const body=meshes.find(m=>m.name==='char1');
const tail=[];const v=new THREE.Vector3();
gltf.scene.updateMatrixWorld(true);
const origin=samples.tail_calibration.origin;
const endBone=body.skeleton.bones.find(b=>b.name==='Tail09');
const endLocal=endBone.worldToLocal(new THREE.Vector3(origin[0],origin[2],-origin[1]));
for(const name of ['Tail_Circular_Sway','Tail_Orbit_Loop']){
  const clip=gltf.animations.find(a=>a.name===name);const action=mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
  const captures=[];let selected;
  for(let i=0;i<=Math.round(clip.duration*60);i++){
    action.time=i/60;mixer.update(0);gltf.scene.updateMatrixWorld(true);body.skeleton.update();
    const root=rig.getWorldPosition(new THREE.Vector3());
    if(!selected){
      selected=[];const idx=body.geometry.attributes.skinIndex;const w=body.geometry.attributes.skinWeight;
      for(let j=0;j<idx.count;j++){
        body.getVertexPosition(j,v).applyMatrix4(body.matrixWorld).sub(root);
        let beta=0;
        for(let k=0;k<4;k++)if(body.skeleton.bones[idx.getComponent(j,k)].name.startsWith('Tail'))beta+=w.getComponent(j,k);
        if(-v.z>-.025&&-v.z<=.14&&v.y<.60&&beta>1e-7)selected.push(j);
      }
    }
    const skin=selected.map(j=>{body.getVertexPosition(j,v).applyMatrix4(body.matrixWorld).sub(root);return v.toArray()});
    const first=body.skeleton.bones.find(b=>b.name==='Tail01');const second=body.skeleton.bones.find(b=>b.name==='Tail02');
    const tip=body.skeleton.bones.find(b=>b.name==='Tail09');
    captures.push({t:i/60,root:root.toArray(),skin,first:first.getWorldPosition(new THREE.Vector3()).sub(root).toArray(),
      second:second.getWorldPosition(new THREE.Vector3()).sub(root).toArray(),tip:tip.localToWorld(endLocal.clone()).sub(root).toArray(),
      quaternion:tip.getWorldQuaternion(new THREE.Quaternion()).toArray()});
  }
  tail.push({clip:name,attachment_vertices:selected.length,captures});action.stop();mixer.stopAllAction();
}
// Mouth and tail channels must coexist without halving/resetting either motion.
const mouth=mixer.clipAction(gltf.animations.find(a=>a.name==='Mouth_Tongue'));const orbit=mixer.clipAction(gltf.animations.find(a=>a.name==='Tail_Orbit_Loop'));
mouth.play();mouth.time=.3;mixer.update(0);gltf.scene.updateMatrixWorld(true);
const tongue=meshes.find(m=>m.name==='Tongue');tongue.skeleton.update();
const before=[];for(let i=0;i<tongue.geometry.attributes.position.count;i++){tongue.getVertexPosition(i,v).applyMatrix4(tongue.matrixWorld);before.push(v.clone())}
orbit.play();orbit.time=1;mixer.update(0);gltf.scene.updateMatrixWorld(true);tongue.skeleton.update();
let mixedError=0;for(let i=0;i<before.length;i++){tongue.getVertexPosition(i,v).applyMatrix4(tongue.matrixWorld);mixedError=Math.max(mixedError,v.distanceTo(before[i]))}
fs.writeFileSync(path.join(out,'three-tail.json'),JSON.stringify({tail,simultaneous_mouth_tail_max_deviation_m:mixedError}));
fs.writeFileSync(path.join(out,'three-samples.json'),JSON.stringify({three:THREE.REVISION,bindings,clips:gltf.animations.map(a=>({name:a.name,duration:a.duration,tracks:a.tracks.length})),meshes:meshes.map(m=>({name:m.name,vertices:m.geometry.attributes.position.count,morphs:m.morphTargetDictionary})),samples:results},null,2));
console.log(JSON.stringify({three:THREE.REVISION,clips:gltf.animations.length,samples:results.length,meshes:meshes.map(o=>o.name)}));
