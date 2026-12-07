// Production UI with a real disposable corpus. AI generation is never invoked.
import {createRequire} from 'node:module';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const {chromium}=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json')('playwright');
const origin='http://127.0.0.1:18769',out='test-results/ai-quality';
await mkdir(out,{recursive:true});
const corpus=JSON.parse(await readFile(out+'/corpus.json','utf8'));
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
const r=await context.request.post(origin+'/api/v1/session/login',{headers:{Origin:origin},data:{password:'isolated-flow-password'}});
if(!r.ok())throw Error('Disposable owner login failed');
const auth=await r.json(),headers={Origin:origin,'X-CSRF-Token':auth.csrf_token};
const api=async(p,method='GET',data)=>{let r=await context.request.fetch(origin+'/api/v1'+p,{method,headers,data});if(!r.ok())throw Error('API '+p+' '+r.status());return r.json();};
const page=await context.newPage(),rows=[],errors=[],gates=new Set();
page.on('pageerror',e=>errors.push(e.message));
const sizes=[[320,568],[375,667],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[667,375]];
const sheet=corpus.documents['표.xlsx'];
let current=await api('/documents/'+sheet.id);
const longTitle='아주긴측정결과와수식이함께있는원문자료'.repeat(10).slice(0,195);
await api('/documents/'+sheet.id,'PATCH',{expected_version:current.version,title:longTitle});
let empty=await api('/captures','POST',{kind:'text',content:'날짜가 없는 원문. 일정 후보도 없습니다.',title:'빈 일정 확인',idempotency_key:'quality-empty-reader',ai_allowed:false});
let long=await api('/captures','POST',{kind:'text',content:'검증 발표 일정 2027-03-20 '+'아주긴행사이름'.repeat(30),title:'긴 일정 원문',idempotency_key:'quality-long-calendar',ai_allowed:false});
async function metrics(screen,state,size){
 const v=await page.evaluate(()=>{
  const visible=e=>{let r=e.getBoundingClientRect();return !!r.width&&!!r.height&&getComputedStyle(e).visibility!=='hidden';};
  const major=[...document.querySelectorAll('button.btn,a.btn,button.canvas-icon,.calendar-event,.calendar-agenda-item,.calendar-hidden-toggle,input:not([type="checkbox"]):not([type="file"]),select,textarea')].filter(visible).filter(e=>!e.disabled);
  return {overflow:document.documentElement.scrollWidth>innerWidth+1||[...document.querySelectorAll('main.content')].some(e=>e.scrollWidth>e.clientWidth+1),small:major.filter(e=>{let r=e.getBoundingClientRect();return r.height<43.5||r.width<43.5;}).map(e=>({text:e.getAttribute('aria-label')||e.textContent?.slice(0,40),height:e.getBoundingClientRect().height,width:e.getBoundingClientRect().width})),fonts:[...document.querySelectorAll('input:not([type="checkbox"]):not([type="file"]),select,textarea')].filter(visible).map(e=>parseFloat(getComputedStyle(e).fontSize))};
 });
 if(v.overflow||v.small.length||v.fonts.some(x=>x<16))throw Error(JSON.stringify({screen,state,size,...v}));
 rows.push({kind:'RWD-001',screen,state,size,...v});
 if(['normal','long'].includes(state)&&[320,844].includes(size[0]))await page.screenshot({path:out+'/'+screen+'-'+state+'-'+size[0]+'.png'});
}
try{
 for(const size of sizes){
  await page.setViewportSize({width:size[0],height:size[1]});
  for(const screen of ['reader','calendar']){
   for(const state of ['normal','empty','long','loading','error']){
    let release;
    const pattern=screen==='reader'?new RegExp('/api/v1/documents/'+sheet.id+'$'):/\/api\/v1\/calendar\?/;
    if(state==='loading')await page.route(pattern,async route=>{await new Promise(resolve=>{release=resolve;gates.add(resolve);});await route.continue().catch(e=>{if(!/already handled|Target.*closed|Invalid InterceptionId/.test(String(e)))throw e;});});
    if(state==='error')await page.route(pattern,route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({code:'QA_FAILURE',message:'검증 '+screen+' 조회 장애'})}));
    const id=state==='empty'?empty.id:screen==='reader'&&state==='normal'?corpus.documents['한글.hwpx'].id:sheet.id;
    await page.goto('about:blank');
    await page.goto(origin+'/#/'+(screen==='reader'?'reader/'+id:'calendar'));
    if(screen==='calendar'&&!['loading','error'].includes(state)){
     await page.getByRole('heading',{name:'자료 속 일정',exact:true}).waitFor();
     await page.getByLabel('일정 월',{exact:true}).fill(state==='empty'?'2040-01':'2027-03');
     if(state==='empty')await page.getByText('이달에 확인할 일정이 없습니다.',{exact:true}).waitFor();
     else await page.getByText('긴 일정 원문',{exact:false}).last().waitFor({state:'attached'});
    }else if(state==='error')await page.getByText('검증 '+screen+' 조회 장애',{exact:true}).waitFor();
    else if(state==='loading'){
      await page.getByText(screen==='calendar'?'일정을 불러오고 있습니다.':'자료를 불러오고 있습니다.',{exact:false}).first().waitFor();
    }else await page.getByRole('link',{name:'원본 다운로드',exact:true}).waitFor();
    await metrics(screen,state,size);
    if(release){release();if(screen==='reader')await page.getByRole('link',{name:'원본 다운로드',exact:true}).waitFor();else await page.getByText('일정을 불러오고 있습니다.',{exact:true}).waitFor({state:'hidden'});await page.unroute(pattern);}
    if(state==='error')await page.unroute(pattern);
   }
  }
 }
 await page.setViewportSize({width:1440,height:900});
 for(const [name,d] of Object.entries(corpus.documents)){
  await page.goto(origin+'/#/reader/'+d.id);await page.getByRole('link',{name:'원본 다운로드',exact:true}).waitFor();
  rows.push({kind:'real-reader-corpus',file:name,source_download_available:true});
 }
 await page.keyboard.press('Tab');
 if(await page.evaluate(()=>document.activeElement===document.body))throw Error('Keyboard focus missing');
 rows.push({kind:'keyboard-focus-accessible'});
 if(errors.length)throw Error(JSON.stringify(errors));
 await writeFile(out+'/rwd.json',JSON.stringify({rows,errors,actual_ai_requests:0},null,2)+'\n');
 console.log(rows.length+' real document reader/calendar checks passed');
}catch(e){await writeFile(out+'/rwd-failure.json',JSON.stringify({error:String(e),rows,errors},null,2)+'\n');await page.screenshot({path:out+'/rwd-failure.png'});throw e;}
finally{for(const release of gates)release();await page.unrouteAll({behavior:'ignoreErrors'});await browser.close();}
