// Real Three.js scene and built app, synthetic graph; no production data/AI.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json')('playwright');
const out='test-results/space-brand';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const page=await browser.newPage({reducedMotion:'reduce'}),rows=[],errors=[],writes=[];
page.on('pageerror',e=>errors.push(e.message));
let state='normal',authenticated=true,release;
const topics=['정보보안','학교','레시피','생활'].map((name,i)=>({id:'t'+i,name,color:['#91cfb7','#aebfe6','#e9c28f','#d6b5d2'][i],count:20,position:[i%2?210:-210,i<2?140:-140,0]}));
const graph=()=>{
 const nodes=Array.from({length:80},(_,i)=>{const group=topics[Math.floor(i/20)],angle=(i%20)*Math.PI*2/20;return{id:'n'+i,title:state==='long'?'아주긴자료제목과영문LongUnbrokenTitle'.repeat(7):group.name+' 자료 '+(i+1)+' — 핵심 내용과 원문',topic_ids:[group.id],color:group.color,position:[group.position[0]+Math.cos(angle)*100,group.position[1]+Math.sin(angle)*100,(i%5-2)*25]};});
 const relations=[];for(let a=0;a<80;a++)for(let b=a+1;b<80;b++)if(Math.floor(a/20)===Math.floor(b/20)&&relations.length<600)relations.push({from_id:'n'+a,to_id:'n'+b,kind:'same_topic'});
 return {layout_version:1,total:80,scope_total:80,omitted:0,nodes,topics,relations};
};
await page.route('**/api/v1/**',async route=>{
 const p=new URL(route.request().url()).pathname.replace('/api/v1','');if(route.request().method()!=='GET')writes.push(p);
 if(p==='/events')return route.fulfill({status:200,contentType:'text/event-stream',body:': test\n\n'});
 let data={items:[],groups:[]};
 if(p==='/app-state')data={authenticated,owner_configured:true,csrf_token:'test',session_id:'test',features:{home_mascot:false}};
 else if(p==='/ai/status')data={state:'READY',daily_requests_used:0,options:{daily_request_limit:null}};
 else if(p==='/map'){
  if(state==='loading')await new Promise(resolve=>{release=resolve;});
  if(state==='error')return route.fulfill({status:503,json:{code:'TEST_ERROR',message:'검증용 지도 조회 오류'}});
  data=state==='empty'?{total:0,scope_total:0,nodes:[],topics:[],relations:[]}:graph();
 }else if(p.startsWith('/documents/')){
  const id=p.split('/').pop(),node=graph().nodes.find(n=>n.id===id);
  data={...node,file_type:'PDF',date:'2026-12-09',summary:'관련 내용과 원문을 함께 확인할 수 있습니다. '.repeat(20)};
 }
 return route.fulfill({status:200,json:data});
});
async function metrics(size,view){
 const m=await page.evaluate(()=>{
  const visible=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
  const controls=[...document.querySelectorAll('button,summary,input:not([type=file]):not([type=checkbox]),textarea,select')].filter(visible);
  const labels=[...document.querySelectorAll('.space-label:not([hidden])')].map(e=>({id:e.getAttribute('aria-label'),r:e.getBoundingClientRect()}));
  let overlap=false;for(let i=0;i<labels.length;i++)for(const b of labels.slice(i+1)){const a=labels[i].r,r=b.r;if(a.left<r.right&&a.right>r.left&&a.top<r.bottom&&a.bottom>r.top)overlap=true;}
  return {overflow:document.documentElement.scrollWidth>innerWidth+1,small:controls.filter(e=>{const r=e.getBoundingClientRect();return r.width<43.5||r.height<43.5;}).map(e=>e.getAttribute('aria-label')||e.textContent.slice(0,30)),smallInput:controls.filter(e=>['INPUT','TEXTAREA','SELECT'].includes(e.tagName)).some(e=>parseFloat(getComputedStyle(e).fontSize)<16),visibleLabels:labels.length,overlap};
 });
 if(m.overflow||m.small.length||m.smallInput||m.overlap)throw Error(JSON.stringify({size,state,view,...m}));rows.push({size,state,view,...m});
}
try{
 for(const size of [[320,568],[375,667],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[667,375]]){
  await page.setViewportSize({width:size[0],height:size[1]});
  for(state of ['normal','empty','loading','error','long']){
   await page.goto('about:blank');await page.goto('http://127.0.0.1:18784/#/space');
   await page.getByRole('link',{name:'꿀꺽',exact:true}).waitFor();
   if(await page.title()!=='꿀꺽 · 나의 자료함')throw Error('Brand title mismatch');
   if(state==='loading')await page.getByText('자료 연결 지도를 불러오고 있습니다.',{exact:true}).waitFor();
   else if(state==='error')await page.getByText('검증용 지도 조회 오류',{exact:true}).waitFor();
   else if(state==='empty')await page.getByRole('button',{name:/첫 자료를 넣으면/}).waitFor();
   else await page.waitForFunction(()=>Number(document.querySelector('.space-canvas')?.dataset.visibleLabels)>0);
   await metrics(size,'overview');
   if(['normal','long'].includes(state)){
    const target=page.locator('.space-label:not(.group):not([hidden])').first();
    if(await target.count()){
     await target.click();await page.waitForFunction(()=>!!document.querySelector('.space-canvas')?.dataset.selectedId);
     await page.getByRole('button',{name:'원문 읽기',exact:true}).waitFor();
     await page.waitForFunction(()=>!!document.querySelector('.space-label.is-selected:not([hidden])'));
     await metrics(size,'selected');
     if(size[0]===1440&&state==='normal')await page.screenshot({path:out+'/space-selected-1440.png',fullPage:true});
    }
    if(state==='normal'){
     await page.getByRole('button',{name:'2D로 보기',exact:true}).click();await page.getByRole('button',{name:'3D로 보기',exact:true}).waitFor();
     await page.waitForFunction(()=>Number(document.querySelector('.space-canvas')?.dataset.visibleLabels)>0);
     await metrics(size,'2d');await page.getByRole('button',{name:'시점 초기화',exact:true}).click();
    }
    if(size[0]===320&&state==='normal')await page.screenshot({path:out+'/space-320.png'});
   }
   if(release){release();release=null;}
  }
  state='normal';await page.getByRole('button',{name:'자료함 사이드바 열기',exact:true}).click();
  if(await page.getByRole('complementary',{name:'나의 자료함'}).getByText('꿀꺽',{exact:true}).count()!==1)throw Error('Sidebar brand mismatch');
  await metrics(size,'sidebar');
  authenticated=false;await page.goto('about:blank');await page.goto('http://127.0.0.1:18784/#/capture');
  await page.getByRole('link',{name:'꿀꺽',exact:true}).waitFor();await metrics(size,'login');authenticated=true;
 }
 if(errors.length||writes.length)throw Error(JSON.stringify({errors,writes}));
 await writeFile(out+'/validation.json',JSON.stringify({rows,errors,apiWrites:writes,aiRequests:0},null,2));console.log(rows.length+' space readability/selection/RWD/brand checks passed');
}catch(error){await page.screenshot({path:out+'/failure.png',fullPage:true});await writeFile(out+'/failure.json',JSON.stringify({error:String(error),rows,errors},null,2));throw error;}
finally{if(release)release();await browser.close();}
