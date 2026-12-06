// Actual projected face origin and pointer behavior in the opt-in review UI.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const require=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const {chromium}=require('playwright');
const out=path.join(root,'test-results/gecko-face-gaze');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const results=[],errors=[],requests=[];const check=(v,m)=>{if(!v)throw Error(m)};
const state=p=>p.locator('.mascot-live-host').evaluate(e=>Object.fromEntries(['gazeOriginX','gazeOriginY','gazeRadius','gazeTargetX','gazeTargetY','gazeLookX','gazeLookY'].map(k=>[k,Number(e.dataset[k])])));
async function open(size){const p=await browser.newPage({viewport:{width:size[0],height:size[1]},reducedMotion:'no-preference'});p.on('pageerror',e=>errors.push(e.message));await p.route('**/api/**',r=>{requests.push(r.request().url());return r.abort()});await p.goto('http://127.0.0.1:8767/review/home.html?mascot=live#/capture');await p.waitForFunction(()=>document.querySelector('.mascot-live')?.dataset.mascotState==='ready');if(true)await p.waitForFunction(()=>Number(document.querySelector('.mascot-live-host')?.dataset.greetingCount)>0&&document.querySelector('.mascot-live-host')?.dataset.socialGreeting==='false'&&document.querySelector('.mascot-live-host')?.dataset.activeClip==='rest');return p;}
async function move(p,x,y,expected){await p.mouse.move(x,y);await p.waitForFunction(t=>{
 const d=document.querySelector('.mascot-live-host').dataset;
 return Math.abs(Number(d.gazeLookX)-t.x)<.015&&Math.abs(Number(d.gazeLookY)-t.y)<.015&&Math.abs(Number(d.gazeTargetX)-t.x)<.005&&Math.abs(Number(d.gazeTargetY)-t.y)<.005;
},{x:Math.tanh(expected.x),y:Math.tanh(expected.y)},{timeout:5000});}
try{
 for(const size of [[320,568],[320,740],[375,812],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390]]){
  const page=await open(size);
  if(!await page.locator('.mascot-live').isVisible()){results.push({kind:'compact-hidden',size});await page.close();continue;}
  await page.waitForFunction(()=>Number(document.querySelector('.mascot-live-host')?.dataset.gazeRadius)>0);
  const s=await state(page),x=s.gazeOriginX,y=s.gazeOriginY,r=s.gazeRadius;
  check(x>size[0]/2,'face origin unexpectedly at page center');
  for(const [name,dx,dy]of [['face-center',0,0],['left',-.5,0],['right',.5,0],['up',0,.5],['down',0,-.5]]){
   await move(page,x+dx*r,y-dy*r,{x:dx,y:dy});const after=await state(page);
   check(Math.abs(after.gazeOriginX-x)<.2&&Math.abs(after.gazeOriginY-y)<.2,'head gaze moved origin');results.push({kind:'face-relative-gaze',size,name,...after});
  }
  await move(page,x,y,{x:0,y:0});
  if([390,1440].includes(size[0]))await page.screenshot({path:path.join(out,`face-neutral-${size[0]}.png`),fullPage:true});
  await page.mouse.move(size[0]/2,size[1]/2);await page.waitForFunction(()=>Number(document.querySelector('.mascot-live-host').dataset.gazeLookX)<-.3);
  results.push({kind:'page-center-is-not-face-center',size,...await state(page)});
  if(size[0]===1440)await page.screenshot({path:path.join(out,'page-center-look-left.png'),fullPage:true});await page.close();
 }
 let page=await open([1024,900]);await page.waitForFunction(()=>Number(document.querySelector('.mascot-live-host')?.dataset.gazeRadius)>0);
 let s=await state(page);await move(page,s.gazeOriginX,s.gazeOriginY,{x:0,y:0});
 await page.setViewportSize({width:1440,height:900});await page.waitForFunction(()=>Number(document.querySelector('.mascot-live-host').dataset.gazeLookX)<-.3);results.push({kind:'resize-reprojects-without-pointer-move',...await state(page)});
 s=await state(page);await move(page,s.gazeOriginX,s.gazeOriginY,{x:0,y:0});
 await page.evaluate(()=>{document.body.style.minHeight='1800px';window.scrollTo(0,100)});
 await page.waitForFunction(()=>Number(document.querySelector('.mascot-live-host').dataset.gazeLookY)<-.3);results.push({kind:'scroll-reprojects-without-pointer-move',...await state(page)});
 await page.evaluate(()=>window.scrollTo(0,0));await page.close();
 page=await open([1024,900]);await page.waitForFunction(()=>Number(document.querySelector('.mascot-live-host')?.dataset.gazeRadius)>0);s=await state(page);
 await move(page,s.gazeOriginX-s.gazeRadius*.5,s.gazeOriginY,{x:-.5,y:0});
 await page.evaluate(()=>document.documentElement.dispatchEvent(new PointerEvent('pointerleave')));await page.waitForFunction(()=>Math.abs(Number(document.querySelector('.mascot-live-host').dataset.gazeLookX))<.015);results.push({kind:'pointer-leave-neutral'});
 s=await state(page);await move(page,s.gazeOriginX+s.gazeRadius*.5,s.gazeOriginY,{x:.5,y:0});
 await page.evaluate(()=>document.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'touch',clientX:20,clientY:20})));await page.waitForFunction(()=>Math.abs(Number(document.querySelector('.mascot-live-host').dataset.gazeLookX))<.015);results.push({kind:'touch-signal-does-not-follow'});
 await page.emulateMedia({reducedMotion:'reduce'});await page.mouse.move(10,10);await page.waitForTimeout(120);s=await state(page);check(Math.abs(s.gazeLookX)<.001&&Math.abs(s.gazeLookY)<.001,'reduced motion followed pointer');results.push({kind:'reduced-motion-neutral'});await page.close();
 const model=await browser.newPage({viewport:{width:1024,height:900},reducedMotion:'no-preference'});model.on('pageerror',e=>errors.push(e.message));await model.goto('http://127.0.0.1:8767/review/mascot-model.html?asset=gecko');await model.waitForFunction(()=>document.documentElement.dataset.modelReady==='true');
 await model.getByRole('button',{name:'시선 따라가기',exact:true}).click();
 const origin=await model.locator('#model-host').evaluate(e=>({x:Number(e.dataset.gazeOriginX),y:Number(e.dataset.gazeOriginY)}));
 await model.mouse.move(origin.x,origin.y);await model.waitForTimeout(450);check(Math.abs((await model.evaluate(()=>window.geckoReview.inspect())).look.x)<.015,'model face not neutral');results.push({kind:'model-review-face-center'});
 await model.locator('#model-host').focus();await model.keyboard.press('ArrowRight');await model.keyboard.press('ArrowUp');await model.waitForTimeout(450);const keyboard=await model.evaluate(()=>window.geckoReview.inspect());check(keyboard.look.x>.1&&keyboard.look.y>.1,'projection overwrote keyboard target');results.push({kind:'keyboard-manual-target-preserved'});await model.close();
 check(!errors.length&&!requests.length,JSON.stringify({errors,requests}));await writeFile(path.join(out,'validation.json'),JSON.stringify({results,errors,requests},null,2));console.log(`${results.length} face-relative gaze checks passed`);
}catch(error){await writeFile(path.join(out,'failure.json'),JSON.stringify({error:String(error),results,errors,requests},null,2));throw error}finally{await browser.close()}
