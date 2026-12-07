// Real disposable API and production UI; never targets the operating library.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const origin='http://127.0.0.1:18769',out='test-results/retrieval-quality';
await mkdir(out,{recursive:true});
const {chromium}=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json')('playwright');
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const context=await browser.newContext({reducedMotion:'reduce',viewport:{width:390,height:844}});
const auth=await context.request.post(origin+'/api/v1/session/login',{headers:{Origin:origin},data:{password:'isolated-flow-password'}});
if(!auth.ok())throw Error('Disposable review login failed');
const headers={Origin:origin,'X-CSRF-Token':(await auth.json()).csrf_token};
const capture=async(title,content,key)=>{
 const r=await context.request.post(origin+'/api/v1/captures',{headers,data:{kind:'text',title,content,idempotency_key:key,ai_allowed:false}});
 if(!r.ok())throw Error('Disposable capture failed');return r.json();
};
const recipe=await capture('콘치즈 레시피','콘치즈 레시피','retrieval-recipe');
const long=await capture('긴 자료 제목과 분류 확인 '.repeat(16).slice(0,195),'레시피 내용과 주의사항 '.repeat(1500),'retrieval-long');
const page=await context.newPage(),rows=[],errors=[],analyses=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('request',r=>{if(r.url().endsWith('/analyze')&&r.method()==='POST')analyses.push(r.url());});
let release;
async function metrics(screen,state,size){
 const m=await page.evaluate(()=>{
  const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
  const controls=[...document.querySelectorAll('button,a.btn,input:not([type=checkbox]):not([type=file]),select,textarea,label.setting-row')].filter(visible).filter(e=>!e.disabled);
  return {overflow:document.documentElement.scrollWidth>innerWidth+1||[...document.querySelectorAll('main.content')].some(e=>e.scrollWidth>e.clientWidth+1),small:controls.filter(e=>{let r=e.getBoundingClientRect();return r.width<43.9||r.height<43.9;}).map(e=>({label:e.getAttribute('aria-label')||e.textContent?.trim().slice(0,35),width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height})),fonts:controls.filter(e=>e.matches('input,textarea,select')).map(e=>parseFloat(getComputedStyle(e).fontSize))};
 });
 if(m.overflow||m.small.length||m.fonts.some(x=>x<16))throw Error(JSON.stringify({screen,state,size,...m}));
 rows.push({kind:'RWD-001',screen,state,size,...m});
 if(['normal','long'].includes(state)&&[320,844,1920].includes(size[0]))await page.screenshot({path:out+'/'+screen+'-'+state+'-'+size[0]+'.png'});
}
try{
 await page.goto(origin+'/#/library');
 await page.getByRole('button',{name:'콘치즈 레시피 AI 분석 열기',exact:true}).click();
 await page.locator('#document-analysis').waitFor();
 if(!page.url().endsWith('?analysis=1'))throw Error('Analysis entry route missing');
 await page.waitForFunction(()=>document.activeElement?.id==='document-analysis');
 if(analyses.length)throw Error('Opening analysis triggered inference');
 const permission=page.getByRole('checkbox',{name:'외부 AI 사용 허용'});
 if(!await permission.isChecked())await permission.click();
 await page.waitForFunction(()=>document.querySelector('#document-analysis input[type=checkbox]')?.checked);
 await page.getByText('이 자료의 외부 AI 사용이 꺼져 있습니다.',{exact:true}).waitFor({state:'hidden'});
 if(analyses.length)throw Error('Granting document permission triggered inference');
 rows.push({kind:'old-document-explicit-analysis-entry-and-policy-without-auto-request'});
 for(const size of [[320,568],[375,667],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[667,375]]){
  await page.setViewportSize({width:size[0],height:size[1]});
  for(const screen of ['find','library','reader']){
   for(const state of ['normal','empty','long','loading','error']){
    const selected=state==='long'?long:recipe;
    const pattern=screen==='reader'?new RegExp('/api/v1/documents/'+selected.id+'$'):/\/api\/v1\/(search|documents)(\?|$)/;
    if(state==='loading')await page.route(pattern,async route=>{await new Promise(resolve=>{release=resolve;});await route.continue().catch(()=>{});});
    if(state==='error')await page.route(pattern,route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({code:'QA_ONLY',message:'검증용 조회 오류'})}));
    if(state==='empty'||(state==='long'&&screen!=='reader'))await page.route(pattern,route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(screen==='reader'?{...selected,blocks:[],summary:'',analysis:null}:state==='empty'?{items:[],total:0,next_cursor:null}:{items:[long],total:1,next_cursor:null})}));
    const path=screen==='reader'?'reader/'+selected.id+'?analysis=1':screen==='find'?'find?q='+encodeURIComponent('레시피'):screen;
    await page.goto('about:blank');await page.goto(origin+'/#/'+path);
    if(state==='error')await page.getByText('검증용 조회 오류',{exact:true}).first().waitFor();
    else if(state==='loading')await page.getByText(screen==='reader'?'자료를 불러오고 있습니다.':'찾고 있습니다.',{exact:true}).waitFor();
    else if(screen==='reader')await page.locator('#document-analysis').waitFor();
    else if(state==='empty')await page.getByText('일치하는 자료가 없습니다. 다른 단어로 찾아보세요.',{exact:true}).waitFor();
    else await page.locator('.result-card').first().waitFor();
    await metrics(screen,state,size);
    if(release){release();release=null;if(screen==='reader')await page.locator('#document-analysis').waitFor();else await page.locator('.result-card').first().waitFor();}
    await page.unroute(pattern);
   }
  }
 }
 for(const size of [[320,568],[375,667],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[667,375]]){
  await page.setViewportSize({width:size[0],height:size[1]});
  for(const state of ['ai-ready','ai-blocked','ai-error','ai-loading']){
   const pattern='**/api/v1/ai/status';
   await page.route(pattern,async route=>{
    if(state==='ai-loading')await new Promise(resolve=>setTimeout(resolve,1500));
    return route.fulfill({status:state==='ai-error'?503:200,contentType:'application/json',body:JSON.stringify(state==='ai-error'?{code:'QA_ONLY',message:'검증용 AI 상태 오류'}:{state:state==='ai-ready'?'READY':'COST_POLICY_UNVERIFIED'})});
   });
   await page.goto('about:blank');await page.goto(origin+'/#/reader/'+recipe.id+'?analysis=1');
   const expected=state==='ai-loading'?'AI 연결 상태 확인 중…':state==='ai-error'?'AI 연결 상태를 확인하지 못했습니다.':state==='ai-blocked'?'AI 연결과 사용 한도를 확인한 뒤 분석할 수 있습니다.':'AI 분석하기';
   if(state==='ai-ready')await page.getByRole('button',{name:expected,exact:true}).waitFor();
   else await page.getByText(expected,{exact:true}).waitFor();
   await metrics('reader',state,size);
   if(state==='ai-ready'&&size[0]===320)await page.screenshot({path:out+'/reader-ready-320.png'});
   if(state==='ai-loading')await page.getByText(expected,{exact:true}).waitFor({state:'hidden'});
   await page.unroute(pattern);
  }
 }
 if(errors.length||analyses.length)throw Error(JSON.stringify({errors,analyses}));
 await writeFile(out+'/rwd.json',JSON.stringify({rows,errors,actual_ai_requests:0},null,2)+'\n');
 console.log(rows.length+' real retrieval/analysis-entry checks passed; inference requests 0');
}catch(e){await writeFile(out+'/rwd-failure.json',JSON.stringify({error:String(e),rows,errors},null,2)+'\n');await page.screenshot({path:out+'/rwd-failure.png'});throw e;}
finally{if(release)release();await page.unrouteAll({behavior:'ignoreErrors'});await browser.close();}
