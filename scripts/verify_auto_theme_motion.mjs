// Built production UI + actual mascot GLB; all API data are synthetic.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json')('playwright');
const out='test-results/auto-theme-motion';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const context=await browser.newContext({timezoneId:'Asia/Seoul',reducedMotion:'reduce'});
const page=await context.newPage(),rows=[],errors=[],writes=[];let state='normal',screen='theme',release;
page.on('pageerror',e=>errors.push(e.message));
await context.addInitScript(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(['dropmyinfo:theme:v1','dropmyinfo:mascot-motion:v1'].includes(k)&&sessionStorage.getItem('qa-deny')==='1')throw new DOMException('QA denied','QuotaExceededError');return original.call(this,k,v);};});
await page.route('**/api/v1/**',async route=>{
 const p=new URL(route.request().url()).pathname.replace('/api/v1','');
 if(route.request().method()!=='GET')writes.push(p);
 if(p==='/events')return route.fulfill({status:200,contentType:'text/event-stream',body:': fixture\n\n'});
 let data={items:[],groups:[]};
 if(p==='/app-state'){
  if(state==='loading'&&screen!=='capture')await new Promise(resolve=>{release=resolve;});
  data={authenticated:true,owner_configured:true,csrf_token:'fixture',session_id:'fixture',features:{home_mascot:true}};
 }else if(p==='/settings')data={version:1,allow_ai:false,paused:false,file_limit_mib:200,backup_hour:3,backup_retention:7};
 else if(p==='/health')data={database:'정상',embedding:{ready:true},ai:{state:'READY'}};
 else if(p==='/sessions')data={items:state==='empty'?[]:[{id:'s',label:state==='long'?'아주긴접속기기이름'.repeat(50):'시연 기기',expires_at:'2026-12-31T00:00:00Z'}]};
 else if(p==='/ai/status')data={state:'READY',connected:true,daily_requests_used:0,options:{daily_request_limit:null}};
 else if(p==='/mascot-state')data={event_cursor:0,jobs:[]};
 return route.fulfill({status:200,json:data});
});
await page.route('**/*.glb',async route=>{
 if(state==='loading'&&screen==='capture')await new Promise(resolve=>{release=resolve;});
 if(state==='error'&&screen==='capture')return route.abort();
 return route.continue();
});
const go=async route=>{screen=route;await page.goto('http://127.0.0.1:18783/#/'+route);};
async function metrics(size){
 const result=await page.evaluate(()=>{
  const visible=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
  const controls=[...document.querySelectorAll('button,summary,input:not([type=file]):not([type=checkbox]),textarea,select')].filter(visible);
  return {overflow:document.documentElement.scrollWidth>innerWidth+1,small:controls.filter(e=>{const r=e.getBoundingClientRect();return r.width<43.5||r.height<43.5;}).map(e=>e.getAttribute('aria-label')||e.textContent.slice(0,35)),smallInput:controls.filter(e=>['INPUT','TEXTAREA','SELECT'].includes(e.tagName)).some(e=>parseFloat(getComputedStyle(e).fontSize)<16)};
 });
 if(result.overflow||result.small.length||result.smallInput)throw Error(JSON.stringify({size,state,screen,...result}));
 rows.push({size,state,screen,...result});
}
try{
 await page.clock.setFixedTime(new Date('2026-12-09T12:00:00+09:00'));
 await go('theme');await page.getByRole('radio',{name:'자동',exact:true}).waitFor();
 if(await page.getByRole('radio').count()!==5)throw Error('Five choices required');
 const names=['봄','여름','가을','겨울'],seasons=['spring','summer','autumn','winter'];
 for(let i=0;i<4;i++)for(const dark of [false,true]){
  await page.getByRole('radio',{name:names[i],exact:true}).click();const toggle=page.getByRole('switch',{name:'다크모드',exact:true});
  if(await toggle.getAttribute('aria-checked')!==String(dark))await toggle.click();
  await page.waitForFunction(id=>document.body.dataset.theme===id,seasons[i]+'-'+(dark?'night':'day'));
 }
 await page.getByRole('radio',{name:'자동',exact:true}).click();
 if(!await page.getByRole('switch',{name:'다크모드',exact:true}).isDisabled())throw Error('Auto must control dark mode');
 for(let month=1;month<=12;month++)for(const hour of ['06:59','07:00','18:59','19:00']){
  await page.clock.setFixedTime(new Date(`2026-${String(month).padStart(2,'0')}-15T${hour}:00+09:00`));
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const season=month<=2||month===12?'winter':month<=5?'spring':month<=8?'summer':'autumn';
  const id=season+'-'+(hour==='06:59'||hour==='19:00'?'night':'day');
  await page.waitForFunction(id=>document.body.dataset.theme===id,id);rows.push({kind:'automatic-time',month,hour,id});
 }
 await page.clock.setFixedTime(new Date('2026-12-09T12:00:00+09:00'));
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await page.reload();await page.getByRole('radio',{name:'자동',exact:true}).waitFor();
 if(await page.getByRole('radio',{name:'자동',exact:true}).getAttribute('aria-checked')!=='true')throw Error('Auto not persisted');
 await go('settings');const motion=page.getByRole('switch',{name:'캐릭터 동작',exact:true});await motion.click();
 await go('capture');await page.waitForFunction(()=>document.querySelector('.mascot-live')?.dataset.mascotState==='ready',null,{timeout:30000});
 if(await page.getByRole('button',{name:/캐릭터 동작 (멈추기|켜기)/}).count())throw Error('Home motion control remains');
 await page.waitForFunction(()=>document.querySelector('.mascot-live-host')?.dataset.theme==='winter-day');
 await page.clock.setFixedTime(new Date('2026-12-09T19:00:00+09:00'));
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await page.waitForFunction(()=>document.body.dataset.theme==='winter-night'&&document.querySelector('.mascot-live-host')?.dataset.theme==='winter-night');
 await page.mouse.move(100,100);
 if(await page.locator('.mascot-live-host').getAttribute('data-active-clip')!=='rest')throw Error('Paused mascot not resting');
 await go('settings');if(await motion.getAttribute('aria-checked')!=='false')throw Error('Motion setting lost');
 await motion.click();await go('capture');await page.waitForFunction(()=>document.querySelector('.mascot-live')?.dataset.mascotState==='ready');
 rows.push({kind:'actual-model',autoThemeSynchronized:true,pauseAndReentry:true,homeControlRemoved:true});
 for(const route of ['theme','settings','capture'])for(const next of ['normal','empty','loading','error','long']){
  state=next;await page.evaluate(()=>sessionStorage.setItem('qa-deny','0'));await page.goto('about:blank');await go(route);
  if(state==='loading')await page.getByText(route==='capture'?'캐릭터를 준비하고 있어요.':'자료함에 연결하고 있습니다.',{exact:true}).waitFor({state:route==='capture'?'attached':'visible'});
  else if(route==='theme')await page.getByRole('radio',{name:'자동',exact:true}).waitFor();
  else if(route==='settings')await page.getByRole('switch',{name:'캐릭터 동작',exact:true}).waitFor();
  else await page.waitForFunction(s=>document.querySelector('.mascot-live')?.dataset.mascotState===(s==='error'?'error':'ready'),state,{timeout:30000});
  if(state==='error'&&route!=='capture'){
   await page.evaluate(()=>sessionStorage.setItem('qa-deny','1'));
   await (route==='theme'?page.getByRole('radio',{name:'자동',exact:true}):motion).click();await page.getByRole('alert').waitFor();
  }
  if(state==='long'&&route==='theme')await page.locator('.theme-selection>span').evaluate(e=>e.textContent='아주긴테마설명'.repeat(60));
  for(const size of [[320,568],[375,667],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[667,375]]){
   await page.setViewportSize({width:size[0],height:size[1]});await metrics(size);
   if(size[0]===320&&state==='normal'&&route!=='capture'){if(route==='settings')await motion.scrollIntoViewIfNeeded();await page.screenshot({path:out+'/'+route+'-320.png',fullPage:true});if(route==='theme'){await page.locator('.theme-mode-row').scrollIntoViewIfNeeded();await page.screenshot({path:out+'/automatic-mode-320.png'});}}
  }
  if(release){release();release=null;}
 }
 state='normal';await page.evaluate(()=>sessionStorage.setItem('qa-deny','0'));await go('theme');
 await page.getByRole('radio',{name:'봄',exact:true}).click();await page.getByRole('radio',{name:'봄',exact:true}).focus();await page.keyboard.press('Home');
 if(await page.getByRole('radio',{name:'자동',exact:true}).getAttribute('aria-checked')!=='true')throw Error('Keyboard auto selection failed');
 if(errors.length||writes.length)throw Error(JSON.stringify({errors,writes}));
 await writeFile(out+'/validation.json',JSON.stringify({rows,errors,apiWrites:writes,aiRequests:0},null,2));console.log(rows.length+' automatic-theme, actual-model and responsive checks passed');
}catch(error){await page.screenshot({path:out+'/failure.png',fullPage:true});await writeFile(out+'/failure.json',JSON.stringify({error:String(error),rows,errors},null,2));throw error;}
finally{if(release)release();await browser.close();}
