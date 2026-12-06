// Compare the web-only rest layer with untouched authored animation tracks.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const require=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const {chromium}=require('playwright');const out=path.join(root,'test-results/gecko-idle-pose');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const errors=[],requests=[];
try{
 const page=await browser.newPage({viewport:{width:1100,height:1000},reducedMotion:'reduce'});page.on('pageerror',e=>errors.push(e.message));await page.route('**/api/**',r=>{requests.push(r.request().url());return r.abort()});
 await page.goto('http://127.0.0.1:8767/review/mascot-model.html?asset=gecko');await page.waitForFunction(()=>document.documentElement.dataset.modelReady==='true');
 const results=await page.evaluate(async()=>{
  const {GeckoRig}=await import('/src/features/mascot/gecko-rig.ts');
  const {GLTFLoader}=await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
  const url=performance.getEntriesByType('resource').find(e=>e.initiatorType==='fetch'&&e.name.includes('.glb')).name;
  const gltf=await new GLTFLoader().loadAsync(url);const bones=[];gltf.scene.traverse(o=>{if(o.isBone)bones.push(o)});
  const qmap=()=>Object.fromEntries(bones.map(b=>[b.name,b.quaternion.toArray()]));
  const distance=(a,b)=>2*Math.acos(Math.min(1,Math.abs(a.reduce((s,v,i)=>s+v*b[i],0))/(Math.hypot(...a)*Math.hypot(...b))));
  const check=(v,m)=>{if(!v)throw Error(m)};
  const neutral=qmap(), rig=new GeckoRig(gltf.scene,gltf);rig.stop(true);rig.update(0);
  const rest=qmap(),wrists=rig.inspect().wrists;
  check(Math.abs(wrists.Left[0]-wrists.Right[0])<.11,'hands not gathered');
  check(wrists.Left[2]>.33&&wrists.Right[2]>.33,'hands inside torso');
  for(const name of Object.keys(neutral).filter(n=>!/(Left|Right)(Arm|ForeArm|Hand)$/.test(n)))check(distance(neutral[name],rest[name])<.00001,'non-arm bone changed '+name);
  const rows=[{kind:'gathered-rest',wrists,unrelatedBonesUnchanged:true}];
  const Mixer=rig.mixer.constructor;
  for(const clip of gltf.animations){
   rig.stop(true);rig.reduced=false;
   for(const b of bones)b.quaternion.fromArray(neutral[b.name]);
   const mixer=new Mixer(gltf.scene), action=mixer.clipAction(clip).play();
   const time=clip.name==='Tail_Circular_Sway'?2:clip.name==='Mouth_Tongue'?.3:.5;
   action.time=time;mixer.update(0);gltf.scene.updateMatrixWorld(true);const expected=qmap();mixer.stopAllAction();mixer.uncacheRoot(gltf.scene);
   rig.stop(true);rig.play(clip.name);rig.update(time);const actual=qmap();
   const max=Math.max(...Object.keys(expected).map(name=>distance(expected[name],actual[name])));
   check(max<.00002,clip.name+' original animation changed '+JSON.stringify({max,different:Object.keys(expected).map(name=>({name,error:distance(expected[name],actual[name]),expected:expected[name],actual:actual[name]})).filter(x=>x.error>.00002),state:rig.inspect()}));rows.push({kind:'authored-clip-preserved',clip:clip.name,time,maxAngleError:max});
  }
  rig.stop(true);rig.play('Wave_Left');rig.update(.5);const before=qmap();rig.stop();rig.update(0);let previous=qmap();
  check(Math.max(...Object.keys(before).filter(n=>/Arm|Hand/.test(n)).map(n=>distance(before[n],previous[n])))<.00002,'stop jumps before transition');
  let maxStep=0;for(let i=0;i<30;i++){rig.update(1/60);const now=qmap();maxStep=Math.max(maxStep,...Object.keys(now).filter(n=>/Arm|Hand/.test(n)).map(n=>distance(previous[n],now[n])));previous=now;}
  check(maxStep<.24,'return transition jumps '+maxStep);check(!rig.running,'settled pose keeps requesting frames');
  check(Math.max(...Object.keys(rest).map(n=>distance(rest[n],previous[n])))<.00002,'did not return to gathered rest');rows.push({kind:'smooth-return',seconds:.38,maxStepRad:maxStep});
  rig.setReduced(true);rig.play('Wave_Left');rig.stop();rig.update(0);check(!rig.running,'reduced pose transition requests frames');rows.push({kind:'reduced-motion',instantReturn:true});rig.dispose();return rows;
 });
 for(const [view,label]of [['front','앞쪽'],['side','옆쪽'],['back','뒤쪽']]){
  await page.getByRole('button',{name:label,exact:true}).click();await page.screenshot({path:path.join(out,`idle-${view}.png`),fullPage:true});
 }
 await page.close();
 const home=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});home.on('pageerror',e=>errors.push(e.message));await home.goto('http://127.0.0.1:8767/review/home.html?mascot=live#/capture');await home.waitForFunction(()=>document.querySelector('.mascot-live')?.dataset.mascotState==='ready');await home.screenshot({path:path.join(out,'idle-home.png'),fullPage:true});await home.close();
 if(errors.length||requests.length)throw Error(JSON.stringify({errors,requests}));
 await writeFile(path.join(out,'validation.json'),JSON.stringify({results,errors,requests},null,2));console.log(`${results.length} idle pose and animation preservation checks passed`);
}finally{await browser.close()}
