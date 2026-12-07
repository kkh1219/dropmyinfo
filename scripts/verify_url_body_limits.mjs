// Disposable server only. Public recipe fixtures and real UI, no subscription calls.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json')('playwright');
const origin='http://127.0.0.1:18769',out='test-results/url-body-limits';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
await context.request.post(origin+'/api/v1/owner/setup',{headers:{Origin:origin},data:{password:'isolated-flow-password',confirmation:'isolated-flow-password',bootstrap:'isolated-flow-bootstrap'}});
const login=await context.request.post(origin+'/api/v1/session/login',{headers:{Origin:origin},data:{password:'isolated-flow-password'}});if(!login.ok())throw Error('Isolated login failed');
const headers={Origin:origin,'X-CSRF-Token':(await login.json()).csrf_token};
const cr=await context.request.post(origin+'/api/v1/captures',{headers,data:{kind:'url',content:'https://example.org/synthetic-recipe',ai_allowed:false,idempotency_key:'url-body-rwd'}});if(!cr.ok())throw Error('Isolated capture failed');const doc=await cr.json();
const page=await context.newPage(),rows=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
const options={schema_version:2,version:1,reasoning_effort:'low',max_output_tokens:2048,daily_request_limit:null,fallback_policy:'disabled'};
async function metrics(screen,state,size){
 const m=await page.evaluate(()=>{
  const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
  const inputs=[...document.querySelectorAll('button,a.btn,input:not([type=checkbox]):not([type=file]),select,textarea')].filter(visible).filter(e=>!e.disabled);
  return {overflow:document.documentElement.scrollWidth>innerWidth+1||[...document.querySelectorAll('main.content')].some(e=>e.scrollWidth>e.clientWidth+1),small:inputs.filter(e=>{const r=e.getBoundingClientRect();return r.width<43.9||r.height<43.9;}).map(e=>e.getAttribute('aria-label')||e.textContent?.trim().slice(0,40)),fonts:inputs.filter(e=>e.matches('input,textarea,select')).map(e=>parseFloat(getComputedStyle(e).fontSize))};
 });
 if(m.overflow||m.small.length||m.fonts.some(n=>n<16))throw Error(JSON.stringify({screen,state,size,...m}));rows.push({screen,state,size,...m});
 if(['normal','long'].includes(state)&&[320,844,1920].includes(size[0]))await page.screenshot({path:`${out}/${screen}-${state}-${size[0]}.png`});
}
try{
 // Real options save. This changes no billing permission and sends no inference.
 const current=await (await context.request.get(origin+'/api/v1/ai/options')).json();
 await context.request.patch(origin+'/api/v1/ai/options',{headers,data:{expected_version:current.version,daily_request_limit:1}});
 await page.goto(origin+'/#/ai');await page.getByLabel('하루 AI 요청 제한',{exact:true}).selectOption('unlimited');
 await page.getByText('AI 사용 설정을 저장했습니다.',{exact:true}).waitFor();
 const saved=await (await context.request.get(origin+'/api/v1/ai/options')).json();if(saved.daily_request_limit!==null)throw Error('Unlimited preference not persisted');
 rows.push({kind:'real-options-save-unlimited-no-cost-approval'});
 for(const size of [[320,568],[375,667],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[667,375]]){
  await page.setViewportSize({width:size[0],height:size[1]});
  for(const screen of ['ai-settings','ai-usage','url-reader'])for(const state of ['normal','empty','loading','error','long']){
   const status={connected:state!=='empty',state:state==='empty'?'WAITING_AUTH':'READY',cost_policy:'VERIFIED_PLAN_ONLY',model:state==='long'?'긴 모델 이름 '.repeat(45):'gpt-6-luna',daily_requests_used:state==='empty'?0:901,active_requests:0,options};
   await page.route('**/api/v1/ai/status',route=>route.fulfill({status:screen==='ai-usage'&&state==='error'?503:200,contentType:'application/json',body:JSON.stringify(screen==='ai-usage'&&state==='error'?{message:'검증용 조회 오류'}:status)}));
   await page.route('**/api/v1/ai/options',async route=>{if(screen==='ai-settings'&&state==='loading')await new Promise(r=>setTimeout(r,1500));return route.fulfill({status:screen==='ai-settings'&&state==='error'?503:200,contentType:'application/json',body:JSON.stringify(screen==='ai-settings'&&state==='error'?{message:'검증용 조회 오류'}:options)});});
   await page.route('**/api/v1/documents/'+doc.id,async route=>{
    if(state==='loading')await new Promise(r=>setTimeout(r,1500));
    const text=state==='long'?'재료와 조리 순서 '.repeat(2000):'재료\n면 100g\n\n조리 순서\n1. 면을 삶는다.\n2. 소스를 섞는다.';
    return route.fulfill({status:state==='error'?503:200,contentType:'application/json',body:JSON.stringify(state==='error'?{message:'검증용 조회 오류'}:{...doc,title:state==='long'?'아주 긴 레시피 제목 '.repeat(15):'시험 파스타 레시피',extraction_state:'READY',search_state:'LEXICAL_READY',summary_kind:'excerpt',summary:state==='empty'?'':text.slice(0,240),search_text:text,blocks:state==='empty'?[]:[{id:'b1',text,kind:'paragraph',locator:{kind:'paragraph',paragraph_id:'b1'}}],warning:'댓글·메뉴를 제외해 수집한 공개 웹 본문입니다.'})});
   });
   const path=screen==='url-reader'?'reader/'+doc.id:'ai';await page.goto('about:blank');await page.goto(origin+'/#/'+path);
   if(screen==='url-reader'){if(state==='loading'||state==='error')await page.getByText(state==='loading'?'자료를 불러오고 있습니다.':'검증용 조회 오류',{exact:true}).waitFor();else await page.locator('.reader-layout').waitFor();}
   else if(screen==='ai-settings')await page.getByText(state==='loading'?'AI 설정을 불러오고 있습니다.':state==='error'?'검증용 조회 오류':'자료 정리용 사용 설정',{exact:true}).waitFor();
   else{
    if(state==='loading')await page.route('**/api/v1/ai/status',async route=>{await new Promise(r=>setTimeout(r,1500));return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(status)});});
    if(state==='loading'){await page.reload();}
    await page.getByRole('button',{name:/AI 사용량:/}).click();await page.getByRole('dialog',{name:'AI 사용량',exact:true}).waitFor();
    if(state==='loading')await page.getByText('사용 상태를 확인하고 있어요.',{exact:true}).waitFor();
    if(state!=='error'&&state!=='loading'&&await page.getByRole('meter').count())throw Error('Unlimited usage must not show a percentage meter');
   }
   await metrics(screen,state,size);await page.unrouteAll({behavior:'wait'});
  }
 }
 if(errors.length)throw Error('Browser errors: '+errors.join(','));
 await writeFile(out+'/rwd.json',JSON.stringify({rows,errors,actual_ai_requests:0},null,2)+'\n');console.log('Passed '+rows.length+' checks; actual AI 0.');
}catch(e){await page.screenshot({path:out+'/failure.png'});await writeFile(out+'/failure.json',JSON.stringify({error:String(e),rows,errors},null,2));throw e;}finally{await browser.close();}
