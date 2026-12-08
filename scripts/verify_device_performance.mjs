// Mac Chrome CPU-throttled checks. Device profiles are not physical-device benchmarks.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json')('playwright');
const origin='http://127.0.0.1:18769',out='test-results/device-acceptance';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});const rows=[],errors=[];
try{
 for(const [width,height,touch,rate] of [[390,844,true,4],[768,1024,true,4],[1440,900,false,1]]){
  const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?3:1,reducedMotion:'no-preference'}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate});
  await page.addInitScript(()=>{window.EventSource=class{onopen=null;constructor(){setTimeout(()=>this.onopen?.({}),0);}close(){}};});
  let result=false,posts=0;
  await page.route('**/api/v1/**',route=>{const path=new URL(route.request().url()).pathname;if(route.request().method()==='POST')posts++;return route.fulfill({json:path.endsWith('/app-state')?{authenticated:true,session_id:'device-performance',features:{home_mascot:true}}:path.endsWith('/mascot-state')?{enabled:true,event_cursor:0,jobs:[]}:path.endsWith('/search')?(result=true,{items:[],total:0,query:'가상',question_intent:false}):{state:'COST_POLICY_UNVERIFIED',items:[]}});});
  const start=Date.now();await page.goto(origin+'/#/capture');await page.waitForFunction(()=>document.querySelector('.mascot-live')?.dataset.mascotState==='ready');const modelReadyMs=Date.now()-start;
  await page.waitForFunction(()=>Number(document.querySelector('.mascot-live-host')?.dataset.greetingCount)>0&&document.querySelector('.mascot-live-host')?.dataset.socialGreeting==='false');
  const host=page.locator('.mascot-live-host');
  const renderer=await host.evaluate(e=>{const canvas=e.querySelector('canvas'),gl=canvas.getContext('webgl2'),ext=gl?.getExtension('WEBGL_debug_renderer_info');return{drawingWidth:canvas.width,cssWidth:canvas.clientWidth,driver:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl?.getParameter(gl.RENDERER)};});
  const before=Number(await host.getAttribute('data-render-count')),time=Date.now();await page.waitForTimeout(1500);const sampledAnimationFps=(Number(await host.getAttribute('data-render-count'))-before)*1000/(Date.now()-time);
  const inputStart=Date.now();await page.getByRole('textbox',{name:'링크 또는 메모'}).fill('긴 한글 입력 반응 검증\n'.repeat(150));const inputMs=Date.now()-inputStart;
  if(sampledAnimationFps<1||sampledAnimationFps>36||inputMs>1500)throw Error(JSON.stringify({width,rate,sampledAnimationFps,inputMs}));
  await page.getByRole('textbox',{name:'링크 또는 메모'}).fill('');
  await page.getByRole('button',{name:'캐릭터 동작 멈추기',exact:true}).click();await page.waitForTimeout(180);let count=await host.getAttribute('data-render-count');await page.waitForTimeout(350);if(await host.getAttribute('data-render-count')!==count)throw Error('Paused mascot scheduled renders');
  await page.getByRole('button',{name:'캐릭터 동작 켜기',exact:true}).click();await page.waitForTimeout(300);
  await page.emulateMedia({reducedMotion:'reduce'});await page.waitForTimeout(180);count=await host.getAttribute('data-render-count');await page.waitForTimeout(350);if(await host.getAttribute('data-render-count')!==count)throw Error('Reduced motion scheduled renders');
  await page.emulateMedia({reducedMotion:'no-preference'});await page.getByRole('searchbox',{name:'내 저장 자료 검색'}).fill('가상');await page.getByRole('button',{name:'내 자료 찾기',exact:true}).click();await page.getByText(/일치하는 자료가 없습니다/).first().waitFor();await page.waitForTimeout(180);count=await host.getAttribute('data-render-count');await page.waitForTimeout(350);if(await host.getAttribute('data-render-count')!==count)throw Error('Hidden mascot scheduled renders');
  rows.push({size:[width,height],touchEmulated:touch,cpuThrottle:rate,modelReadyMs,sampledAnimationFps,inputMs,renderer,manualPauseStatic:true,reducedMotionStatic:true,hiddenStatic:true,actual_ai_requests:0});await context.close();
 }
 if(errors.length)throw Error(JSON.stringify(errors));await writeFile(out+'/performance.json',JSON.stringify({rows,errors,measurement:'Mac Chrome; mobile touch/size and CPU slowdown emulated; not phone GPU/battery/temperature'},null,2)+'\n');console.log(JSON.stringify(rows));
}finally{await browser.close();}
