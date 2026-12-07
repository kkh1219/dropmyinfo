// Disposable real lexical corpus + deterministic UI answer transport. No provider requests.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json')('playwright');
const origin='http://127.0.0.1:18769',out='test-results/search-answers';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({reducedMotion:'reduce'});
let setup=await ctx.request.post(origin+'/api/v1/owner/setup',{headers:{Origin:origin},data:{password:'isolated-flow-password',confirmation:'isolated-flow-password',bootstrap:'isolated-flow-bootstrap'}});if(setup.status()===409)setup=await ctx.request.post(origin+'/api/v1/session/login',{headers:{Origin:origin},data:{password:'isolated-flow-password'}});if(!setup.ok())throw Error('Disposable owner setup failed');
const auth=await setup.json(),headers={Origin:origin,'X-CSRF-Token':auth.csrf_token};
const call=async(p,method='GET',data)=>{const r=await ctx.request.fetch(origin+'/api/v1'+p,{method,headers,data});if(!r.ok())throw Error(p+' '+r.status());return r.json();};
const capture=await call('/captures','POST',{kind:'text',title:'암호화 수업 자료',content:'SSL은 서버와 클라이언트 사이의 데이터를 보호하는 보안 연결 프로토콜이다. 인증서로 상대를 확인한다.',idempotency_key:'ssl-quality',ai_allowed:false});
for(let n=0;n<50;n++){const d=await call('/documents/'+capture.id);if(d.extraction_state==='READY')break;await new Promise(r=>setTimeout(r,100));}
const real=await call('/search','POST',{query:'ssl이 뭐야?'});if(real.total!==1||!real.items[0].snippet_parts.some(x=>x.strong))throw Error('Real lexical question/explanation failed');
const base={...real,items:real.items.map(d=>({...d,ai_allowed:true}))};
let state='normal',requests=0;
await ctx.route('**/api/v1/ai/status',r=>r.fulfill({json:{state:state==='blocked'?'COST_UNVERIFIED':'READY'}}));
await ctx.route('**/api/v1/search',r=>r.fulfill({json:state==='empty'?{...base,total:0,items:[]}:state==='long'?{...base,items:base.items.map(d=>({...d,title:'아주긴제목'.repeat(38),snippet_parts:[{text:'SSL은 데이터 보안을 제공하는 프로토콜이다. '.repeat(45),strong:true}]}))}:base}));
await ctx.route('**/api/v1/scope-snapshots',r=>r.fulfill({json:{id:'mock-scope',eligible_count:1}}));
await ctx.route(/\/api\/v1\/answers(?:\/[^/]+)?$/,r=>{if(r.request().method()==='POST')requests++;return state==='error'?r.fulfill({status:503,json:{code:'TEST_FAILURE',message:'답변 연결 검증 오류'}}):r.fulfill({json:{id:'mock-answer',state:state==='loading'?'PENDING':'READY',text:state==='loading'?'':('SSL은 **데이터를 보호하는 보안 연결 프로토콜**입니다. [c1]'+(state==='long'?' 관련 설명과 예외에 대한 긴 근거 문장.'.repeat(150):'')),citations:state==='loading'?[]:[{id:'c1',document_id:capture.id,revision_id:base.items[0].revision_id,block_id:base.items[0].block_id,title:state==='long'?'긴출처제목'.repeat(38):'암호화 수업 자료',locator:{page:11}}]}});});
const page=await ctx.newPage(),rows=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
const sizes=[[320,568],[375,667],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[667,375]];
try{
 for(const size of sizes){await page.setViewportSize({width:size[0],height:size[1]});for(const screen of ['home','find'])for(const next of ['normal','empty','loading','error','long','blocked']){
  state=next;await page.goto(origin+'/#/'+(screen==='home'?'capture':'find?q='+encodeURIComponent('ssl이 뭐야?')));
  // Fresh document deliberately clears session-memory cache for each independent state case.
  await page.reload();
  if(screen==='home'){await page.getByRole('searchbox',{name:'내 저장 자료 검색'}).fill('ssl이 뭐야?');await page.getByRole('button',{name:'내 자료 찾기',exact:true}).click();}
  if(state==='empty')await page.getByText(/일치하는 자료가 없습니다/).first().waitFor();
  else if(state==='loading')await page.getByText('관련 문단을 읽고 답변을 만들고 있습니다…',{exact:true}).waitFor();
  else if(state==='error')await page.getByText('답변 연결 검증 오류',{exact:true}).waitFor();
  else if(state==='blocked')await page.locator('.search-answer').getByText(/답변은 ChatGPT 연결과 구독 비용 조건/).waitFor();
  else await page.getByText('데이터를 보호하는 보안 연결 프로토콜',{exact:true}).waitFor();
  const metrics=await page.evaluate(()=>{const visible=e=>{const r=e.getBoundingClientRect();return !!r.width&&!!r.height&&getComputedStyle(e).visibility!=='hidden';};const controls=[...document.querySelectorAll('.search-answer button,.search-source,button.btn,input:not([type="checkbox"]):not([type="file"]),select,textarea')].filter(visible);return{overflow:document.documentElement.scrollWidth>innerWidth+1||[...document.querySelectorAll('main.content,.canvas-drop-surface')].some(e=>e.scrollWidth>e.clientWidth+1),small:controls.filter(e=>{const r=e.getBoundingClientRect();return r.height<43.5||r.width<43.5;}).map(e=>({text:e.textContent?.slice(0,40),height:e.getBoundingClientRect().height,width:e.getBoundingClientRect().width})),smallFont:[...document.querySelectorAll('input:not([type="checkbox"]):not([type="file"]),select,textarea')].filter(visible).some(e=>parseFloat(getComputedStyle(e).fontSize)<16),bold:!!document.querySelector('.snippet strong')};});
  if(metrics.overflow||metrics.small.length||metrics.smallFont||(state!=='empty'&&!metrics.bold))throw Error(JSON.stringify({screen,state,size,...metrics}));rows.push({screen,state,size,...metrics});
  if(state==='normal'&&size[0]===320)await page.screenshot({path:out+'/'+screen+'-320.png'});
 }
 }
 state='normal';await page.setViewportSize({width:1440,height:900});await page.goto(origin+'/#/find?q='+encodeURIComponent('ssl이 뭐야?'));await page.reload();await page.getByText('데이터를 보호하는 보안 연결 프로토콜',{exact:true}).waitFor();const before=requests;
 await page.locator('.search-answer .citation').click();await page.getByRole('link',{name:'원본 다운로드',exact:true}).waitFor();if(!page.url().includes('block='))throw Error('Precise source location missing');await page.goBack();await page.getByText('데이터를 보호하는 보안 연결 프로토콜',{exact:true}).waitFor();if(requests!==before)throw Error('Navigation duplicate AI request');
 await page.keyboard.press('Tab');if(await page.evaluate(()=>document.activeElement===document.body))throw Error('Missing keyboard focus');
 if(errors.length)throw Error(JSON.stringify(errors));await writeFile(out+'/rwd.json',JSON.stringify({rows,errors,actual_ai_requests:0,ui_answer_transport:'deterministic mock; real disposable lexical search separately checked',navigation_duplicate_requests:0,source_location:true},null,2));console.log(rows.length+' home/find RWD states passed; source navigation and dedup passed');
}catch(e){await writeFile(out+'/failure.json',JSON.stringify({error:String(e),rows,errors},null,2));await page.screenshot({path:out+'/failure.png'});throw e;}finally{await browser.close();}
