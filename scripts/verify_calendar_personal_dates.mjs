// Built production calendar, synthetic API responses, no production data/AI.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json')('playwright');
const out='test-results/calendar-personal-dates';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
const page=await browser.newPage(),rows=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
let state='normal',release;const month='2026-12';
await page.route('**/api/v1/**',async route=>{
 const p=new URL(route.request().url()).pathname.replace('/api/v1','');
 if(route.request().method()!=='GET')throw Error('Unexpected mutation');
 if(p==='/events')return route.fulfill({status:200,contentType:'text/event-stream',body:': test\n\n'});
 let data={items:[],groups:[]};
 if(p==='/app-state')data={authenticated:true,owner_configured:true,session_id:'synthetic',csrf_token:'test',features:{home_mascot:false}};
 else if(p==='/ai/status')data={state:'READY',connected:true,daily_requests_used:0,options:{daily_request_limit:null}};
 else if(p==='/calendar'){
  if(state==='loading')await new Promise(resolve=>{release=resolve;});
  if(state==='error')return route.fulfill({status:503,json:{message:'검증용 일정 조회 오류',code:'TEST_ERROR'}});
  const title=state==='long'?'아주긴개인일정과기말고사공지'.repeat(14):state==='normal'?'여행':'2026년 기계학습 기말고사 공지';
  data={month,version:1,pending_count:0,items:state==='empty'?[]:[{id:'c',document_id:'d',revision_id:'r',block_id:'b1',locator:{kind:'image'},date:month+(state==='normal'?'-22':'-10'),title,document_title:state==='long'?title:state==='normal'?'2026년 12월 22일 여행':'2026년 기계학습 기말고사 공지',quote:state==='long'?'일시: 12. 10(목) 오후 6시 '.repeat(70):state==='normal'?'2026년 12월 22일 여행':'일시: 12. 10(목) 오후 6시',state:state==='saved'?'saved':'candidate',source_available:true,year_basis:state==='normal'?undefined:'document-title',year_evidence:'2026년 기계학습 기말고사 공지'}]};
 }
 return route.fulfill({status:200,json:data});
});
async function measure(size,view){
 const m=await page.evaluate(()=>{
  const visible=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
  const controls=[...document.querySelectorAll('button,summary,select,input:not([type="file"]):not([type="checkbox"]),textarea')].filter(visible);
  return {overflow:document.documentElement.scrollWidth>innerWidth+1,small:controls.filter(e=>{const r=e.getBoundingClientRect();return r.width<43.5||r.height<43.5;}).map(e=>e.getAttribute('aria-label')||e.textContent.slice(0,35)),smallInput:[...document.querySelectorAll('input:not([type="checkbox"]),textarea,select')].filter(visible).some(e=>parseFloat(getComputedStyle(e).fontSize)<16)};
 });
 if(m.overflow||m.small.length||m.smallInput)throw Error(JSON.stringify({size,state,view,...m}));
 rows.push({size,state,view,...m});
}
try{
 for(const size of [[320,568],[375,667],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[667,375]]){
  await page.setViewportSize({width:size[0],height:size[1]});
  for(state of ['normal','empty','loading','error','long','title-year','saved']){
   await page.goto('about:blank');await page.goto('http://127.0.0.1:18782/#/calendar');
   if(state==='loading')await page.getByText('일정을 불러오고 있습니다.',{exact:true}).waitFor();
   else if(state==='error')await page.getByText('검증용 일정 조회 오류',{exact:true}).waitFor();
   else if(state==='empty')await page.getByText('이달에 확인할 일정이 없습니다.',{exact:true}).waitFor();
   else await page.locator('.calendar-event').first().waitFor({state:'attached'});
   await measure(size,'month');
   if(['title-year','long','saved'].includes(state)){
    const agenda=page.locator('.calendar-agenda-item'),grid=page.locator('.calendar-event');
    await (await agenda.first().isVisible()?agenda:grid).first().click();
    await page.getByText('연도는 자료 제목을 기준으로 보완한 후보입니다. 날짜를 확인한 뒤 저장하세요.',{exact:true}).waitFor();
    if(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label'))!=='일정 확인')throw Error('Detail focus missing');
    await measure(size,'detail');
    if(size[0]===320&&state==='title-year'){
     await page.getByText('연도는 자료 제목을 기준으로 보완한 후보입니다. 날짜를 확인한 뒤 저장하세요.',{exact:true}).scrollIntoViewIfNeeded();
     await page.screenshot({path:out+'/title-year-320.png'});
    }
   }
   if(release){release();release=null;}
  }
 }
 if(errors.length)throw Error(JSON.stringify(errors));
 await writeFile(out+'/rwd.json',JSON.stringify({rows,errors,production_data_access:false,actual_ai_requests:0},null,2));
 console.log(rows.length+' calendar layout states passed; AI requests 0');
}finally{if(release)release();await browser.close();}
