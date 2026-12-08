// Disposable real calendar/search API; no production data or actual AI requests.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json')('playwright');
const origin='http://127.0.0.1:18769',out='test-results/real-library-review';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({reducedMotion:'reduce'});
const auth=await ctx.request.post(origin+'/api/v1/session/login',{headers:{Origin:origin},data:{password:'isolated-flow-password'}});
if(!auth.ok())throw Error('Disposable review login failed');
const headers={Origin:origin,'X-CSRF-Token':(await auth.json()).csrf_token};
const api=async(p,method='GET',data)=>{const r=await ctx.request.fetch(origin+'/api/v1'+p,{method,headers,data});if(!r.ok())throw Error(p+' '+r.status());return r.json();};
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const day=new Date(today+'T12:00:00Z');day.setUTCDate(day.getUTCDate()+14);const later=day.toISOString().slice(0,10);
const d=await api('/captures','POST',{kind:'text',title:'가상 주간 회의 검증',content:`회의 일정은 ${today} 오후 2시다.\n\n회의 일정은 ${later} 오후 3시다.`,idempotency_key:'relative-schedule-search-'+today,ai_allowed:false});
const cal=await api('/calendar?month='+later.slice(0,7));const candidate=cal.items.find(x=>x.document_id===d.id&&x.date===later);
await api('/calendar/entries','POST',{candidate_id:candidate.id,document_id:d.id,state:'saved',title:'직접 확인한 회의',date:today,expected_version:cal.version});
const real=await api('/search','POST',{query:'오늘 회의'});
if(real.mode!=='calendar'||!real.items.some(x=>x.id===d.id&&x.snippet.includes(today)&&x.snippet.includes('(확정)')))throw Error('Real date search failed');
const scope=await api('/scope-snapshots','POST',{search_token:real.search_token});
if(scope.calendar.items.filter(x=>x.document_id===d.id).length!==2)throw Error('Candidate/confirmed source scope lost');
const page=await ctx.newPage(),rows=[],errors=[];let state='normal',release,answerPosts=0;
page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/v1/answers'))answerPosts++;});
await page.route('**/api/v1/search',async route=>{
 if(state==='loading')await new Promise(r=>release=r);
 if(state==='error')return route.fulfill({status:503,json:{code:'QA_ONLY',message:'검증용 일정 검색 오류'}});
 const data=state==='empty'?{...real,items:[],total:0}:state==='long'?{...real,items:real.items.map(x=>({...x,title:'아주 긴 일정 자료 이름 '.repeat(20),snippet_parts:[{text:(today+' · 아주 긴 회의 이름 (확정) ').repeat(70),strong:true}]}))}:real;
 return route.fulfill({json:data});
});
try{
 for(const size of [[320,568],[375,667],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[667,375]]){
  await page.setViewportSize({width:size[0],height:size[1]});
  for(const screen of ['home','find'])for(const next of ['normal','empty','loading','error','long']){
   state=next;await page.goto('about:blank');await page.goto(origin+'/#/'+(screen==='home'?'capture':'find?q='+encodeURIComponent('오늘 회의')));
   if(screen==='home'){await page.getByRole('searchbox',{name:'내 저장 자료 검색'}).fill('오늘 회의');await page.getByRole('button',{name:'내 자료 찾기',exact:true}).click();}
   if(state==='loading')await page.getByText(screen==='home'?'저장한 자료를 검색하고 있습니다.':'찾고 있습니다.',{exact:true}).waitFor();
   else if(state==='error')await page.getByText('검증용 일정 검색 오류',{exact:true}).waitFor();
   else if(state==='empty')await page.getByText(/일치하는 자료가 없습니다/).first().waitFor();
   else await page.locator('.snippet strong').first().waitFor();
   const metrics=await page.evaluate(()=>{const visible=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';const controls=[...document.querySelectorAll('button.btn,.search-source,.canvas-icon,input:not([type=checkbox]):not([type=file]),select,textarea')].filter(visible);return{overflow:document.documentElement.scrollWidth>innerWidth+1||[...document.querySelectorAll('main.content,.canvas-drop-surface')].some(e=>e.scrollWidth>e.clientWidth+1),small:controls.filter(e=>{const r=e.getBoundingClientRect();return r.height<43.5||r.width<43.5;}).map(e=>e.getAttribute('aria-label')||e.textContent?.slice(0,30)),smallFont:controls.filter(e=>e.matches('input,select,textarea')).some(e=>parseFloat(getComputedStyle(e).fontSize)<16)};});
   if(metrics.overflow||metrics.small.length||metrics.smallFont)throw Error(JSON.stringify({screen,state,size,...metrics}));
   rows.push({screen,state,size,...metrics});
   if(state==='normal'&&size[0]===320)await page.screenshot({path:out+'/'+screen+'-calendar-320.png'});
   if(release){release();release=undefined;await page.locator('.snippet strong').first().waitFor();}
  }
 }
 state='normal';await page.goto(origin+'/#/find?q='+encodeURIComponent('오늘 회의'));await page.locator('.search-source').first().click();await page.getByRole('link',{name:'원본 다운로드',exact:true}).waitFor();
 if(!page.url().includes('block=')||await page.locator('.text-block.cited').count()!==1)throw Error('Precise calendar search source missing');
 await page.goBack();await page.locator('.snippet strong').first().waitFor();
 if(errors.length||answerPosts)throw Error(JSON.stringify({errors,answerPosts}));
 await writeFile(out+'/relative-schedule-rwd.json',JSON.stringify({rows,errors,real_calendar_search:true,confirmed_and_candidate_distinct:true,precise_source:true,actual_ai_requests:0,answer_posts:answerPosts},null,2)+'\n');
 console.log(rows.length+' relative schedule RWD states passed; real source and saved-date scope passed');
}finally{if(release)release();await page.unrouteAll({behavior:'ignoreErrors'});await browser.close();}
