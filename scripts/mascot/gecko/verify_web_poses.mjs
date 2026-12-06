// Exercise every authored clip through its real UI, both animated and static.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const require=createRequire(process.env.PLAYWRIGHT_MODULE||'/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const {chromium}=require('playwright');
const out=path.join(root,'test-results/gecko-web-poses');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const rows=[],errors=[];const inspect=p=>p.evaluate(()=>window.geckoReview.inspect());
const qdistance=(a,b)=>2*Math.acos(Math.min(1,Math.abs(a.reduce((s,x,i)=>s+x*b[i],0))/(Math.hypot(...a)*Math.hypot(...b))));
const clipButtons={Wave_Left:'팔 인사',Wave_Right:'반대팔 인사',Arms_Forward:'양팔 앞으로',Body_Combined:'몸 기울이기',Tail_Circular_Sway:'떠오르기·꼬리',Fullbody_Review:'전체 동작',Mouth_Tongue:'혀',Tail_Orbit_Loop:'꼬리 반복'};
const pose=(state,name)=>name==='Mouth_Tongue'?state.jaw:name==='Fullbody_Review'?state.poses.mixamorigLeftArm:name==='Wave_Left'?state.poses.mixamorigLeftArm:name==='Wave_Right'?state.poses.mixamorigRightArm:name==='Arms_Forward'?state.poses.mixamorigLeftArm:name==='Body_Combined'?state.poses.mixamorigSpine:state.poses.Tail03;
try{
 for(const mode of process.argv.includes('--animated-only')?['no-preference']:['reduce','no-preference']){
  const page=await browser.newPage({viewport:{width:1024,height:900},reducedMotion:mode});page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:8767/review/mascot-model.html?asset=gecko');await page.waitForFunction(()=>document.documentElement.dataset.modelReady==='true');
  await page.evaluate(()=>{window.poseClicks=[];document.addEventListener('click',e=>window.poseClicks.push({text:e.target.textContent,id:e.target.id,clip:e.target.dataset.geckoClip,view:e.target.dataset.geckoView}),true)});
  for(const [name,label] of Object.entries(clipButtons)){
   await page.getByRole('button',{name:'모두 정지',exact:true}).click();const rest=await inspect(page);
   await page.getByRole('button',{name:name==='Mouth_Tongue'?(mode==='reduce'?'입·혀 자세':'혀 내밀기'):label,exact:true}).click();
   if(mode==='no-preference')try{await page.waitForFunction(({name,time})=>{
     const s=window.geckoReview.inspect();
     return (name==='Mouth_Tongue'?s.mouthTime:name==='Tail_Orbit_Loop'?s.tailTime:s.clipTime)>=time;
   },{name,time:name==='Tail_Circular_Sway'?1.25:.3},{timeout:8000});}catch(error){throw Error('No progress: '+JSON.stringify(await page.evaluate(name=>({name,pose:window.geckoReview.inspect(),hidden:document.hidden,status:document.getElementById('model-status').textContent,clicks:window.poseClicks}),name)))}
   const peak=await inspect(page);const angle=qdistance(pose(rest,name),pose(peak,name));
   if(angle<.003)throw Error(`${mode}: ${name} did not change (${angle}): `+JSON.stringify({rest,peak}));
   if(name!=='Mouth_Tongue'&&name!=='Tail_Orbit_Loop'){
    if(peak.activeClip!==name)throw Error('Wrong clip selected');
    if(await page.locator(`[data-gecko-clip="${name}"]`).getAttribute('aria-pressed')!=='true')throw Error('No active pose feedback');
   }
   if(mode==='reduce'){
    const r=await page.locator('#model-host').boundingBox();await page.mouse.move(r.x+10,r.y+10);await page.mouse.move(1,1);
    const held=await inspect(page);
    if(qdistance(peak.head,held.head)>.0002||qdistance(peak.leftEye,held.leftEye)>.0002)throw Error('Static head/eye pose was erased: '+JSON.stringify({name,peak,held}));
    if(['Wave_Right','Arms_Forward','Body_Combined','Fullbody_Review'].includes(name))await page.screenshot({path:path.join(out,`${name}.png`),fullPage:true});
   }
   rows.push({mode,name,angle,peak});
  }
  if(mode==='no-preference'){
    await page.evaluate(()=>window.geckoReview.sample('Fullbody_Review',.5));
    await page.getByRole('button',{name:'팔 인사',exact:true}).click();
    await page.waitForFunction(()=>window.geckoReview.inspect().clipTime>.2);
    if((await inspect(page)).reduced)throw Error('Pose sampler left playback disabled');
  }
  await page.close();
 }
 if(errors.length)throw Error(errors.join('\n'));
 await writeFile(path.join(out,'pose-validation.json'),JSON.stringify({rows,errors},null,2));console.log(JSON.stringify({checks:rows.length,errors}));
}catch(error){await writeFile(path.join(out,'failure.json'),JSON.stringify({error:String(error),rows,errors},null,2));throw error}
finally{await browser.close()}
