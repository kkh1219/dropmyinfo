// Device-profile and viewport simulation. No production data, real keyboard or actual AI.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json')('playwright');
const origin='http://127.0.0.1:18769',out='test-results/device-acceptance';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const rows=[],errors=[];
const check=(value,message)=>{if(!value)throw Error(message);};
async function fixture(size,touch=true){
 const context=await browser.newContext({viewport:{width:size[0],height:size[1]},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?3:1,reducedMotion:'reduce'});
 await context.addInitScript(()=>{
  window.EventSource=class{onopen=null;onmessage=null;constructor(){setTimeout(()=>this.onopen?.({}),0);}close(){}};
  const viewport=new EventTarget();window.reviewViewport=viewport;
  Object.defineProperties(viewport,{height:{get:()=>window.reviewViewportHeight??innerHeight},width:{get:()=>innerWidth},offsetTop:{get:()=>0},offsetLeft:{get:()=>0},scale:{get:()=>1}});
  Object.defineProperty(window,'visualViewport',{get:()=>viewport,configurable:true});
 });
 let state='normal',captures=0,uploads=0,answers=0,release;
 const document={id:'touch-document',revision_id:'touch-revision',version:1,title:'가상 모바일 자료',file_type:'TXT',source_type:'text',date:'2026-12-08',created_at:'2026-12-08T00:00:00Z',extraction_state:'READY',search_state:'LEXICAL_READY',summary_kind:'excerpt',summary:'가상 자료 본문',search_text:'가상 자료 본문',blocks:[{id:'b1',text:'가상 자료 본문',locator:{paragraph_id:'b1'}}],topic_ids:[],ai_allowed:false,size:20};
 await context.route('**/api/v1/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  let data={items:[],total:0};
  if(path.endsWith('/app-state'))data={authenticated:true,owner_configured:true,session_id:'touch-test',csrf_token:'touch-csrf',features:{home_mascot:true},event_cursor:0};
  else if(path.endsWith('/ai/status'))data={state:'COST_POLICY_UNVERIFIED',cost_policy:'UNVERIFIED'};
  else if(path.endsWith('/mascot-state'))data={enabled:true,event_cursor:0,jobs:[]};
  else if(path.endsWith('/settings'))data={version:1,allow_ai:false,file_limit_mib:200};
  else if(path.endsWith('/captures')){captures++;if(state==='save-error')return route.fulfill({status:503,json:{code:'QA_ONLY',message:'검증용 저장 오류'}});data={...document,title:'가상 저장 확인'};}
  else if(path.endsWith('/uploads')){uploads++;data={...document,title:'가상 선택 파일'};}
  else if(path.endsWith('/answers')){answers++;return route.fulfill({status:409,json:{code:'NO_AI_TEST',message:'실제 AI를 호출하지 않는 검사입니다.'}});}
  else if(path.endsWith('/search')){
   if(state==='loading')await new Promise(r=>release=r);
   if(state==='error')return route.fulfill({status:503,json:{code:'QA_ONLY',message:'검증용 검색 오류'}});
   data={items:state==='empty'?[]:[{...document,title:state==='long'?'매우 긴 자료 제목 '.repeat(25):document.title,snippet_parts:[{text:state==='long'?'긴 자료 설명 '.repeat(200):'가상 자료 본문',strong:true}]}],total:state==='empty'?0:1,search_token:'touch-search',query:'가상',question_intent:false};
  }
  return route.fulfill({json:data});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/#/capture');await page.getByRole('textbox',{name:'링크 또는 메모'}).waitFor();
 return {page,context,setState:value=>state=value,counts:()=>({captures,uploads,answers}),release:()=>{release?.();release=undefined;}};
}
async function measure(page,size,state){
 const metrics=await page.evaluate(()=>{const visible=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';const controls=[...document.querySelectorAll('button.canvas-icon,button.canvas-search-send,button.btn,a.btn,.search-source,.setting-row,.canvas-entry-actions label,input:not([type=checkbox]):not([type=file]),select,textarea')].filter(visible);return{overflow:document.documentElement.scrollWidth>innerWidth+1||[...document.querySelectorAll('main.content,.canvas-drop-surface')].some(e=>e.scrollWidth>e.clientWidth+1),small:controls.filter(e=>{const r=e.getBoundingClientRect();return r.width<43.5||r.height<43.5;}).map(e=>e.getAttribute('aria-label')||e.textContent?.slice(0,35)),smallFont:controls.filter(e=>e.matches('input,select,textarea')).some(e=>parseFloat(getComputedStyle(e).fontSize)<16)};});
 check(!metrics.overflow&&!metrics.small.length&&!metrics.smallFont,JSON.stringify({size,state,...metrics}));rows.push({kind:'RWD-001',size,state,...metrics});
}
try{
 const f=await fixture([390,844]),p=f.page;
 await p.getByRole('textbox',{name:'링크 또는 메모'}).fill('가상 긴 한글 메모\n'.repeat(100));
 await p.evaluate(()=>{window.reviewViewportHeight=280;window.reviewViewport.dispatchEvent(new Event('resize'));});
 await p.waitForFunction(()=>document.querySelector('.canvas-shell').style.getPropertyValue('--app-vh')==='280px');
 const keyboard=await p.evaluate(()=>{const save=document.querySelector('button[aria-label="자료 저장"]').getBoundingClientRect(),field=document.querySelector('.canvas-entry textarea').getBoundingClientRect();return{visibleHeight:visualViewport.height,saveTop:save.top,saveBottom:save.bottom,fieldHeight:field.height,searchBottom:document.querySelector('.canvas-search-send').getBoundingClientRect().bottom,documentOverflow:document.documentElement.scrollWidth>innerWidth+1};});
 await p.screenshot({path:out+'/keyboard-viewport.png'});
 check(keyboard.saveBottom<=keyboard.visibleHeight&&keyboard.saveTop>=0,'Long memo save button below visual viewport: '+JSON.stringify(keyboard));
 await p.mouse.move(370,190);await p.mouse.wheel(0,500);await p.waitForTimeout(150);
 const reachable=await p.evaluate(()=>document.querySelector('.canvas-search-send').getBoundingClientRect().bottom<=visualViewport.height+1);
 check(reachable,'Search button cannot be reached by scrolling: '+JSON.stringify(keyboard));
 await p.screenshot({path:out+'/keyboard-controls-reached.png'});
 rows.push({kind:'simulated-keyboard-long-memo',searchReachable:reachable,...keyboard});
 await p.evaluate(()=>{window.reviewViewportHeight=undefined;window.reviewViewport.dispatchEvent(new Event('resize'));});
 await p.waitForFunction(()=>parseFloat(document.querySelector('.canvas-entry textarea').style.height)>100);
 rows.push({kind:'keyboard-close-restores-input-height'});
 for(const [width,layoutHeight,height] of [[390,844,220],[390,844,160],[844,390,160]]){
  await p.setViewportSize({width,height:layoutHeight});
  await p.evaluate(h=>{window.reviewViewportHeight=h;window.reviewViewport.dispatchEvent(new Event('resize'));},height);
  await p.waitForTimeout(100);
  for(const name of ['자료 저장','내 자료 찾기']){
   const button=p.getByRole('button',{name,exact:true});const before=await button.boundingBox();
   await p.mouse.move(width-2,Math.min(height-2,100));
   await p.mouse.wheel(0,before.y<0?before.y-8:Math.max(0,before.y+before.height-height+8));
   await p.waitForTimeout(150);const box=await button.boundingBox();
   check(box.y>=-1&&box.y+box.height<=height+1,'Short keyboard control unreachable: '+JSON.stringify({width,height,name,box}));
  }
  rows.push({kind:'short-keyboard-controls-reachable',width,layoutHeight,height});
 }
 await f.context.close();
 for(const size of [[320,568],[375,667],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[667,375]]){
  const touch=size[0]<1100,flow=await fixture(size,touch),page=flow.page;
  const activate=async locator=>touch?locator.tap():locator.click();
  const memo=page.getByRole('textbox',{name:'링크 또는 메모'}),search=page.getByRole('searchbox',{name:'내 저장 자료 검색'});
  await page.getByRole('checkbox',{name:'ChatGPT로 요약·분류 허용'}).uncheck();
  if(size[1]>400){
   const chooser=page.waitForEvent('filechooser');await activate(page.getByRole('button',{name:'빈 공간을 눌러 파일 추가',exact:true}));const input=await chooser;await input.setFiles([]);check(flow.counts().uploads===0,'Cancel selected files submitted upload');
   const second=page.waitForEvent('filechooser');await activate(page.getByRole('button',{name:'빈 공간을 눌러 파일 추가',exact:true}));await(await second).setFiles({name:'가상-긴이름-터치-파일선택-검증.txt',mimeType:'text/plain',buffer:Buffer.from('합성 파일 선택 검증 UTF-8')});await page.waitForFunction(()=>!!document.querySelector('.workspace-notification')?.textContent?.includes('원본 저장 완료'));check(flow.counts().uploads===1,'Touch selection duplicated upload');rows.push({kind:'touch-file-choice-and-cancel',size,touch,uploads:1});
  }
  flow.setState('save-error');await memo.fill('복구할 한글 메모');await activate(page.getByRole('button',{name:'자료 저장',exact:true}));await page.getByText('검증용 저장 오류',{exact:false}).first().waitFor();check(await memo.inputValue()==='복구할 한글 메모','Failed touch save lost draft');rows.push({kind:'touch-save-error-keeps-draft',size,touch});
  // A new page clears the deliberately unresolved save attempt for independent state cases.
  flow.setState('normal');await page.goto('about:blank');await page.goto(origin+'/#/capture');await memo.waitFor();
  for(const state of ['normal','empty','loading','error','long']){
   flow.setState(state);await page.goto('about:blank');await page.goto(origin+'/#/capture');await memo.waitFor();
   if(state==='long')await memo.fill('길고 긴 한글 메모\n'.repeat(120));
   await search.fill('가상');await activate(page.getByRole('button',{name:'내 자료 찾기',exact:true}));
   if(state==='loading')await page.getByText('저장한 자료를 검색하고 있습니다.',{exact:true}).waitFor();
   else if(state==='error')await page.getByText('검증용 검색 오류',{exact:true}).waitFor();
   else if(state==='empty')await page.getByText(/일치하는 자료가 없습니다/).first().waitFor();
   else await page.locator('.snippet strong').first().waitFor();
   await measure(page,size,state);
   if(state==='long'&&size[0]===320)await page.screenshot({path:out+'/touch-long-320.png'});
   if(state==='loading'){flow.release();await page.locator('.snippet strong').first().waitFor();}
   const canvas=page.locator('.mascot-live-host');if(await canvas.count()){const first=await canvas.getAttribute('data-render-count');await page.waitForTimeout(150);check(await canvas.getAttribute('data-render-count')===first,'Hidden mascot kept rendering');}
  }
  check(flow.counts().answers===0,'Touch/typing triggered inference');await flow.context.close();
 }
 check(!errors.length,JSON.stringify(errors));
 await writeFile(out+'/touch.json',JSON.stringify({rows,errors,actual_ai_requests:0},null,2)+'\n');
 console.log(rows.length+' touch/viewport checks passed; no provider calls');
}catch(error){await writeFile(out+'/touch-failure.json',JSON.stringify({error:String(error),rows,errors},null,2)+'\n');throw error;}finally{await browser.close();}
