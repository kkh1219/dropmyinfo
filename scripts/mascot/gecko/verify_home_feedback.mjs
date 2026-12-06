// Isolated review fixtures only. No service, DB or AI calls.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const require=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const {chromium}=require('playwright');
const out=path.join(root,'test-results/gecko-home-feedback');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const base='http://127.0.0.1:8767/review/home.html?mascot=live';
const results=[],errors=[],requests=[];
const check=(value,message)=>{if(!value)throw Error(message)};
async function open(params='',size=[1024,768],motion='reduce'){
 const page=await browser.newPage({viewport:{width:size[0],height:size[1]},reducedMotion:motion});
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',r=>{requests.push(r.request().url());return r.abort()});
 await page.goto(base+params+'#/capture');
 await page.getByRole('textbox',{name:'링크 또는 메모'}).waitFor();
 return page;
}
const model=page=>page.locator('.mascot-live');
const ready=page=>page.waitForFunction(()=>document.querySelector('.mascot-live')?.dataset.mascotState==='ready',{},{timeout:45000});
const mood=(page,state)=>page.waitForFunction(s=>document.querySelector('.mascot-live')?.dataset.mood===s,state);
const clip=(page,name)=>page.waitForFunction(s=>document.querySelector('.mascot-live-host')?.dataset.activeClip===s,name);
async function save(page){await page.getByRole('textbox',{name:'링크 또는 메모'}).fill('보존할 검증용 메모');await page.getByRole('button',{name:'자료 저장',exact:true}).click();}
try {
 for(const size of [[320,568],[375,812],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[320,740]])for(const state of ['normal','empty','loading','error','long']){
  const params=state==='long'?'&state=long':'&mascotState='+state;
  const page=await open(params,size);
  if(state==='normal'||state==='long')await ready(page);
  else await page.waitForFunction(s=>document.querySelector('.mascot-live')?.dataset.mascotState===s,state);
  const metrics=await page.evaluate(()=>{
   const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
   const controls=[...document.querySelectorAll('button,a,input,textarea')].filter(visible);
   const box=e=>e.getBoundingClientRect();
   const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
   const search=box(document.querySelector('.canvas-search-bar'));
   const note=document.querySelector('.mascot-review-note');
   const character=document.querySelector('.mascot-live');
   return {width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth+1,
    small:controls.filter(e=>e.tagName==='BUTTON'&&(box(e).height<43.9||box(e).width<43.9)).map(e=>e.getAttribute('aria-label')||e.textContent),
    smallInputs:controls.filter(e=>['INPUT','TEXTAREA'].includes(e.tagName)&&e.type!=='checkbox'&&parseFloat(getComputedStyle(e).fontSize)<16).length,
    overlap:visible(note)&&(overlaps(box(note),search)||overlaps(box(character),search)),
    modelVisible:!!visible(character),canvases:character.querySelectorAll('canvas').length};
  });
  check(!metrics.overflow&&!metrics.small.length&&!metrics.smallInputs&&!metrics.overlap,JSON.stringify({size,state,metrics}));
  if(state==='normal'&&[390,1440].includes(size[0]))await page.screenshot({path:path.join(out,`home-${size[0]}.png`),fullPage:true});
  results.push({kind:'RWD-001',size,state,...metrics});await page.close();
 }
 let page=await open('&save=loading',[390,844],'no-preference');await ready(page);await save(page);await mood(page,'saving');await clip(page,'Tail_Orbit_Loop');
 check(await page.getByRole('textbox',{name:'링크 또는 메모'}).inputValue()==='보존할 검증용 메모','pending draft lost');
 check(await page.getByRole('button',{name:'자료 저장',exact:true}).isDisabled(),'pending save must disable duplicate');
 check((await page.locator('[data-feedback-status]').textContent()).includes('기다리고'),'pending must not announce success');
 await page.screenshot({path:path.join(out,'saving.png'),fullPage:true});results.push({kind:'pending-save',mood:'saving',clip:'Tail_Orbit_Loop'});await page.close();
 page=await open('&save=error',[390,844],'no-preference');await ready(page);await save(page);await mood(page,'error');await clip(page,'rest');
 check(await page.getByRole('textbox',{name:'링크 또는 메모'}).inputValue()==='보존할 검증용 메모','failed draft lost');
 results.push({kind:'failed-save',draftPreserved:true});await page.close();
 page=await open('',[1024,768],'no-preference');await ready(page);await save(page);await mood(page,'saved');await clip(page,'Mouth_Tongue');
 check(await page.getByRole('textbox',{name:'링크 또는 메모'}).inputValue()==='','confirmed draft not cleared');
 await page.screenshot({path:path.join(out,'saved.png'),fullPage:true});results.push({kind:'confirmed-save',clip:'Mouth_Tongue'});
 await page.getByRole('searchbox',{name:'내 저장 자료 검색'}).fill('검증용 검색');await page.getByRole('button',{name:'내 자료 찾기',exact:true}).click();await page.locator('.home-results').waitFor();
 check(!await model(page).isVisible(),'mascot obscures results');results.push({kind:'search-priority',modelHidden:true});await page.close();
 page=await open('&controls=1&noticeState=cycle',[1440,900],'no-preference');await ready(page);
 const control=page.getByRole('button',{name:'검증용 AI 알림 전송'});
 for(const [state,active]of [['processing','Tail_Orbit_Loop'],['saved','Wave_Left'],['waiting','rest'],['error','rest']]){
  await control.click();await mood(page,state);await clip(page,active);results.push({kind:'job-event',state,clip:active});
 }
 await page.getByRole('button',{name:'캐릭터 동작 멈추기'}).click();await clip(page,'rest');results.push({kind:'stop-control'});await page.close();
 page=await open('',[390,844],'reduce');await ready(page);await save(page);await mood(page,'saved');await clip(page,'rest');results.push({kind:'reduced-motion',automaticAnimation:false});await page.close();
 page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 page.on('pageerror',e=>errors.push(e.message));await page.route('**/*.glb*',r=>r.request().resourceType()==='fetch'?r.abort():r.continue());await page.goto(base+'#/capture');await page.waitForFunction(()=>document.querySelector('.mascot-live')?.dataset.mascotState==='error');
 check(await page.getByRole('textbox',{name:'링크 또는 메모'}).isVisible(),'model error broke input');
 await page.unroute('**/*.glb*');await page.getByRole('button',{name:'다시 불러오기'}).tap();await ready(page);check(await page.locator('.mascot-live canvas').count()===1,'retry leaked canvas');
 results.push({kind:'actual-model-failure-and-touch-retry',canvases:1});
 await page.locator('.mascot-live canvas').evaluate(canvas=>canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true})));await page.waitForFunction(()=>document.querySelector('.mascot-live')?.dataset.mascotState==='error');results.push({kind:'context-loss',inputAvailable:await page.getByRole('textbox',{name:'링크 또는 메모'}).isVisible()});
 await page.close();

 // Exercise actual long input and search empty/loading/error/long content at every size.
 for(const size of [[320,568],[375,812],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[320,740]])for(const state of ['empty','loading','error','long']){
  page=await open('&state='+state,size);await ready(page);
  await page.getByRole('textbox',{name:'링크 또는 메모'}).fill('긴메모'.repeat(600));
  await page.getByRole('searchbox',{name:'내 저장 자료 검색'}).fill('긴 검색 질문');await page.getByRole('button',{name:'내 자료 찾기',exact:true}).click();
  await page.locator(state==='error'?'.home-error':state==='loading'?'.home-search-status':'.home-results').waitFor();
  check(!await model(page).isVisible(),'model must yield to search '+state);
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'search/long input overflow '+size+' '+state);
  results.push({kind:'RWD-001-home-content',size,state,modelHidden:true});await page.close();
 }
 page=await open('&save=loading',[1024,768],'no-preference');await ready(page);await save(page);await clip(page,'Tail_Orbit_Loop');
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
 const before=await page.locator('.mascot-live-host').getAttribute('data-render-count');await page.waitForTimeout(200);
 check(before===await page.locator('.mascot-live-host').getAttribute('data-render-count'),'hidden tab keeps rendering');
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
 await page.waitForFunction(n=>Number(document.querySelector('.mascot-live-host')?.dataset.renderCount)>Number(n),before);
 results.push({kind:'hidden-tab-pause-resume',renderingStopped:true});await page.close();
 page=await open('',[1024,768],'no-preference');await ready(page);await save(page);await mood(page,'saved');await clip(page,'Mouth_Tongue');
 await page.getByRole('button',{name:'캐릭터 동작 멈추기'}).press('Space');await clip(page,'rest');
 await page.getByRole('button',{name:'캐릭터 동작 켜기'}).press('Space');await clip(page,'rest');
 results.push({kind:'keyboard-pause-resume-no-duplicate-celebration'});
 await page.evaluate(()=>location.hash='#/settings');await page.waitForFunction(()=>!document.querySelector('.mascot-live'));
 await page.evaluate(()=>location.hash='#/capture');await ready(page);
 check(await page.locator('.mascot-live canvas').count()===1,'navigation leaked canvas');results.push({kind:'route-unmount-remount',canvases:1});
 await page.emulateMedia({reducedMotion:'reduce'});await clip(page,'rest');results.push({kind:'runtime-reduced-motion-change'});await page.close();
 check(!errors.length,JSON.stringify(errors));check(!requests.length,JSON.stringify(requests));
 await writeFile(path.join(out,'validation.json'),JSON.stringify({results,pageErrors:errors,serviceRequests:requests},null,2));console.log(`${results.length} checks passed; ${errors.length} page errors; ${requests.length} service requests`);
} finally {await browser.close();}
