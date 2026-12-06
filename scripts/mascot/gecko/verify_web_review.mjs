// Browser regression of the isolated existing review page. No service/DB/AI calls.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const require=createRequire(process.env.PLAYWRIGHT_MODULE||'/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const {chromium}=require('playwright');
const out=path.join(root,'test-results/gecko-web-interaction');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const base='http://127.0.0.1:8767/review/mascot-model.html?asset=gecko';
const results=[],errors=[],network=[];
const inspect=p=>p.evaluate(()=>window.geckoReview.inspect());
const check=(v,message)=>{if(!v)throw Error(message)};
const sizes=[[320,740],[375,812],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[320,568]];
async function pageFor(size=[1024,768],state='normal',motion='reduce',touch=false){
 const page=await browser.newPage({viewport:{width:size[0],height:size[1]},reducedMotion:motion,hasTouch:touch,isMobile:touch});
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',route=>{network.push(route.request().url());return route.abort()});
 await page.goto(base+'&state='+state);
 await page.waitForFunction(s=>document.documentElement.dataset.modelReady===(s==='normal'||s==='long'?'true':s),state,{timeout:45000});
 return page;
}
async function metrics(page){
 return page.evaluate(()=>{
  const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
  const controls=[...document.querySelectorAll('button,a,input,select')].filter(visible);
  const stage=document.getElementById('model-host').getBoundingClientRect();
  return {viewport:[innerWidth,innerHeight],overflow:document.documentElement.scrollWidth>innerWidth+1,
   small:controls.filter(e=>{const r=e.getBoundingClientRect();return r.height<43.9||(e.tagName==='BUTTON'&&r.width<43.9)}).map(e=>e.textContent),
   smallInputs:controls.filter(e=>['INPUT','SELECT'].includes(e.tagName)&&parseFloat(getComputedStyle(e).fontSize)<16).length,
   canvas:document.querySelector('canvas')?.getBoundingClientRect().toJSON(),stage:stage.toJSON(),
   lastControlReachable:controls.every(e=>e.getBoundingClientRect().bottom+scrollY<=document.documentElement.scrollHeight+1)};
 });
}
try{
 for(const size of process.argv.includes('--behavior-only')?[]:sizes)for(const state of ['normal','empty','loading','error','long']){
  const page=await pageFor(size,state);const m=await metrics(page);
  check(!m.overflow&&!m.small.length&&!m.smallInputs&&m.lastControlReachable,JSON.stringify({size,state,...m}));
  check(m.viewport.join()===size.join(),'Viewport differs');
  if(state==='normal'||state==='long')check((await inspect(page)).boneCount===39,'Latest rig not connected');
  if(state==='normal'&&[390,1440].includes(size[0]))await page.screenshot({path:path.join(out,`viewer-${size[0]}.png`),fullPage:true});
  results.push({kind:'RWD-001',size,state,...m});await page.close();
 }
 const page=await pageFor([1024,768],'normal','no-preference');
 const initial=await inspect(page);check(initial.clipNames.length===8&&!initial.shooting&&!initial.tail&&!initial.gaze,'Initial state is not still');
 await page.evaluate(()=>{window.reviewEvents=[];for(const type of ['click','keydown'])document.addEventListener(type,e=>window.reviewEvents.push({type,id:e.target.id,key:e.key,scrollY}),true)});
 await page.waitForTimeout(180);check((await inspect(page)).frames===initial.frames,'Idle rendering continues');
 await page.getByRole('button',{name:'시선 따라가기',exact:true}).click();
 let rect=await page.locator('#model-host').boundingBox();
 await page.mouse.move(rect.x+rect.width*.88,rect.y+rect.height*.2);await page.waitForTimeout(450);
 const right=await inspect(page);await page.mouse.move(rect.x+rect.width*.12,rect.y+rect.height*.8);await page.waitForTimeout(450);
 const left=await inspect(page);check(Math.abs(right.look.x-left.look.x)>.8,'Pointer gaze did not follow');
 check(JSON.stringify(right.leftEye)!==JSON.stringify(left.leftEye)&&JSON.stringify(right.head)!==JSON.stringify(left.head),'Eyes/head did not turn');
 await page.screenshot({path:path.join(out,'gaze-left.png'),fullPage:true});
 await page.getByRole('button',{name:'꼬리 반복',exact:true}).click();
 await page.getByRole('button',{name:'혀 조준',exact:true}).click();
 rect=await page.locator('#model-host').boundingBox();
 await page.mouse.click(rect.x+rect.width*.8,rect.y+rect.height*.45);
 await page.waitForTimeout(260);const shot=await inspect(page);
 check(shot.shooting&&shot.tail&&shot.mouthTime>.1,'Tail and aimed tongue did not play together');
 check(JSON.stringify(shot.tongueRoot)!==JSON.stringify(initial.tongueRoot),'Tongue did not aim');
 const marker=await page.locator('#gecko-target').getAttribute('style');
 await page.locator('#model-host').focus();await page.keyboard.press('ArrowRight');
 check(await page.locator('#gecko-target').getAttribute('style')===marker,'Keyboard moved the flying target');
 rect=await page.locator('#model-host').boundingBox();
 const time=shot.mouthTime;await page.mouse.click(rect.x+rect.width*.7,rect.y+rect.height*.5);await page.waitForTimeout(80);
 check((await inspect(page)).mouthTime>time,'Repeated shot restarted midway');
 check(await page.locator('#gecko-target').getAttribute('style')===marker,'A flying tongue target marker moved');
 await page.screenshot({path:path.join(out,'aimed-tongue.png'),fullPage:true});
 await page.mouse.move(1,1);
 await page.waitForFunction(()=>!window.geckoReview.inspect().shooting,{timeout:5000});await page.waitForTimeout(500);
 check((await inspect(page)).tail,'Tongue completion stopped tail '+JSON.stringify(await page.evaluate(()=>({state:window.geckoReview.inspect(),events:window.reviewEvents,ready:document.documentElement.dataset.modelReady}))));
 check(Math.abs((await inspect(page)).look.x)<.03,'Leaving during a shot did not return gaze to center');
 await page.emulateMedia({reducedMotion:'reduce'});await page.waitForTimeout(100);const still=await inspect(page);
 await page.waitForTimeout(200);check((await inspect(page)).frames===still.frames,'Reduced motion did not stop frames');
 await page.getByRole('button',{name:'입·혀 자세',exact:true}).click();
 check(!(await inspect(page)).shooting,'Reduced motion started animation');
 await page.getByRole('button',{name:'모두 정지',exact:true}).click();
 await page.getByRole('button',{name:'팔 인사',exact:true}).click();
 await page.getByRole('button',{name:'입·혀 자세',exact:true}).click();check((await inspect(page)).mouthTime>.2,'Static gesture blocked mouth pose');
 await page.getByRole('button',{name:'모두 정지',exact:true}).click();
 await page.locator('#model-host').focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowUp');
 check((await inspect(page)).look.x>0,'Keyboard target did not move');await page.keyboard.press('Enter');
 check((await inspect(page)).mouthTime>.2,'Keyboard tongue pose not shown');
 await page.keyboard.press('Escape');check(!(await inspect(page)).gaze,'Escape did not reset');
 // Sample the actual baked mouth at start/emergence/peak/return/closed.
 const poses=[];
 for(const seconds of [0,.1466666667,.3,.4666666667,.9333333333,1.5666666667]){
  poses.push(await page.evaluate(t=>window.geckoReview.sample('Mouth_Tongue',t),seconds));
 }
 check(JSON.stringify(poses[0].jaw)!==JSON.stringify(poses[2].jaw),'Baked mouth did not open');
 results.push({kind:'behavior',passed:true,right,left,shot,poses});await page.close();
 const touch=await pageFor([390,844],'normal','no-preference',true);
 await touch.getByRole('button',{name:'혀 조준',exact:true}).tap();const tr=await touch.locator('#model-host').boundingBox();
 await touch.touchscreen.tap(tr.x+tr.width*.7,tr.y+tr.height*.4);check((await inspect(touch)).shooting,'Touch did not trigger tongue');
 results.push({kind:'touch',passed:true});await touch.close();
 const failed=await browser.newPage({viewport:{width:390,height:844}});
 await failed.route('**/*.glb*',route=>route.request().resourceType()==='fetch'?route.abort():route.continue());await failed.goto(base);
 await failed.waitForFunction(()=>document.documentElement.dataset.modelReady==='error');
 check(await failed.getByRole('button',{name:'다시 불러오기',exact:true}).isVisible(),'Real load failure has no retry');
 await failed.unroute('**/*.glb*');await failed.getByRole('button',{name:'다시 불러오기',exact:true}).click();
 await failed.waitForFunction(()=>document.documentElement.dataset.modelReady==='true');
 await failed.evaluate(()=>document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
 await failed.waitForFunction(()=>document.documentElement.dataset.modelReady==='error');
 check(await failed.getByRole('button',{name:'모두 정지',exact:true}).isDisabled(),'Context loss left controls enabled');
 results.push({kind:'actual-load-failure-retry-and-context-loss',passed:true});await failed.close();
 check(!errors.length&&!network.length,JSON.stringify({errors,network}));
 await writeFile(path.join(out,process.argv.includes('--behavior-only')?'behavior-validation.json':'browser-validation.json'),JSON.stringify({results,errors,network},null,2));
 console.log(JSON.stringify({checks:results.length,rwd:results.filter(r=>r.kind==='RWD-001').length,errors,network}));
}catch(error){await writeFile(path.join(out,'browser-failure.json'),JSON.stringify({error:String(error),results,errors,network},null,2));throw error}
finally{await browser.close()}
