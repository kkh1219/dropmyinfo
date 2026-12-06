// Measure continuity on the shipped GLB, including cached/held authored tracks.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const out=path.join(root,'test-results/gecko-motion-polish');await mkdir(out,{recursive:true});
const {chromium}=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json')('playwright');
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const errors=[],requests=[];
try {
 const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',r=>{requests.push(r.request().url());return r.abort()});
 await page.goto('http://127.0.0.1:8767/review/mascot-model.html?asset=gecko');
 await page.waitForFunction(()=>document.documentElement.dataset.modelReady==='true');
 const rows=await page.evaluate(async()=>{
  const {GeckoRig}=await import('/src/features/mascot/gecko-rig.ts');
  const {GLTFLoader}=await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
  const url=performance.getEntriesByType('resource').find(e=>e.initiatorType==='fetch'&&e.name.includes('.glb')).name;
  const gltf=await new GLTFLoader().loadAsync(url), rig=new GeckoRig(gltf.scene,gltf), rows=[];
  const names=['mixamorigHead','EyeL','EyeR'];
  const pose=()=>names.map(n=>rig.bones.get(n).quaternion.clone());
  const error=(a,b)=>Math.max(...a.map((q,i)=>q.clone().normalize().angleTo(b[i].clone().normalize())));
  const check=(v,m)=>{if(!v)throw Error(m)};
  for(const name of ['Wave_Left','Wave_Right','Body_Combined']) {
   rig.stop(true);rig.gaze=true;rig.setTarget({x:1,y:.5});rig.update(1);
   const before=pose();rig.play(name);const jump=error(before,pose());check(jump<.0001,name+' entry jump '+jump);
   let previous=pose(),maxStep=0;
   for(let i=0;i<18;i++){rig.update(1/60);const now=pose();maxStep=Math.max(maxStep,error(previous,now));previous=now;}
   check(maxStep<.15,name+' transition step '+maxStep);
   rows.push({kind:'gaze-to-clip',clip:name,entryJumpRad:jump,maxStepRad:maxStep});
  }
  rig.stop(true);rig.gaze=true;rig.setTarget({x:-1,y:.4});rig.update(1);
  const before=pose();rig.stop();rig.setTail(true);rig.gaze=true;rig.setTarget({x:-1,y:.4});rig.update(0);
  check(error(before,pose())<.0001,'stop-tail-start changes displayed gaze');
  rig.update(1/60);check(error(before,pose())<.015,'stop-tail-start first frame snaps');
  rows.push({kind:'mood-stop-tail-restart',firstFrameAngleRad:error(before,pose())});
  rig.stop(true);rig.gaze=true;rig.setTarget({x:1,y:-.4});rig.play('Wave_Left');
  const duration=rig.clips.get('Wave_Left').duration;rig.update(duration-.01);const end=pose();rig.update(.02);
  check(!rig.activeClip,'wave did not finish');check(error(end,pose())<.02,'wave end snaps');
  rows.push({kind:'clip-to-gaze',firstFrameAngleRad:error(end,pose())});
  // Interrupt a transition with a different gesture, then stop. No cached blend may leak into held keys.
  rig.play('Wave_Right');rig.update(.08);const interrupted=pose();rig.play('Fullbody_Review');
  check(error(interrupted,pose())<.0001,'interrupted handoff jumps');rig.update(.5);
  const held=pose();rig.update(0);check(error(held,pose())<.0001,'cached pose accumulates blended offsets');
  rows.push({kind:'interrupted-handoff-and-cached-redraw',redrawAngleRad:error(held,pose())});
  rig.stop(true);const neutral=pose();rig.reduced=true;rig.play('Wave_Right');rig.stop();rig.update(0);
  check(error(neutral,pose())<.0001&&!rig.running,'reduced motion did not settle immediately');
  rows.push({kind:'reduced-motion-immediate',running:rig.running});rig.dispose();return rows;
 });
 if(errors.length||requests.length)throw Error(JSON.stringify({errors,requests}));
 await writeFile(path.join(out,'face-handoff.json'),JSON.stringify({rows,errors,requests},null,2));
 console.log(`${rows.length} real-model face handoff checks passed`);
} finally {await browser.close()}
