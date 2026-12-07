// Read-only production HTTPS checks. No credentials or mutations reach the API.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const origin=process.env.DMI_SITE_ORIGIN;
if(!origin || !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(origin))
  throw Error('An explicit Tailscale HTTPS origin is required');
const out='test-results/tailscale/https';await mkdir(out,{recursive:true});
const {chromium}=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json')('playwright');
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
const context=await browser.newContext({reducedMotion:'reduce',ignoreHTTPSErrors:false});
const page=await context.newPage(),rows=[],errors=[],blockedMutations=[];
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/api/**',route=>{
  if(!['GET','HEAD','OPTIONS'].includes(route.request().method())){
    blockedMutations.push(route.request().method()+' '+new URL(route.request().url()).pathname);
    return route.abort();
  }
  return route.continue();
});
const sizes=[[320,568],[375,667],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[667,375]];
let release;
async function metrics(state,size){
 const m=await page.evaluate(()=>{
  const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
  const controls=[...document.querySelectorAll('button.btn,input:not([type=checkbox]):not([type=file]),select,textarea')].filter(visible);
  return {overflow:document.documentElement.scrollWidth>innerWidth+1,small:controls.filter(e=>{const r=e.getBoundingClientRect();return r.width<43.9||r.height<43.9;}).map(e=>e.tagName),fonts:controls.filter(e=>e.matches('input,select,textarea')).map(e=>parseFloat(getComputedStyle(e).fontSize)),secureContext:window.isSecureContext};
 });
 if(m.overflow||m.small.length||m.fonts.some(f=>f<16)||!m.secureContext)throw Error(JSON.stringify({state,size,...m}));
 rows.push({state,size,...m});
}
try{
 const response=await page.goto(origin+'/#/capture');
 if(!response.ok())throw Error('HTTPS home did not return 200');
 const tls=await response.securityDetails();
 if(!tls||!tls.protocol.startsWith('TLS'))throw Error('Trusted TLS was not established');
 const state=await context.request.get(origin+'/api/v1/app-state');
 if(!state.ok()||!(await state.json()).owner_configured)throw Error('Actual owner configuration missing');
 for(const path of ['/api/v1/documents','/local/restore','/internal/worker','/auth/callback']){
   const r=await context.request.get(origin+path);
   const expected=path.includes('/documents')?401:403;
   if(r.status()!==expected)throw Error(path+' unexpectedly returned '+r.status());
   rows.push({kind:'access-boundary',path,status:r.status()});
 }
 for(const size of sizes){
  await page.setViewportSize({width:size[0],height:size[1]});
  for(const state of ['normal','long','login-error','loading','connection-error']){
   const appPattern='**/api/v1/app-state',loginPattern='**/api/v1/session/login';
   if(state==='loading')await page.route(appPattern,async route=>{await new Promise(resolve=>{release=resolve;});await route.continue().catch(()=>{});});
   if(state==='connection-error')await page.route(appPattern,route=>route.abort('failed'));
   if(state==='login-error')await page.route(loginPattern,route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({code:'QA_ONLY',message:'검증용 로그인 연결 오류'})}));
   await page.goto('about:blank');await page.goto(origin+'/#/capture');
   if(state==='loading')await page.getByText('자료함에 연결하고 있습니다.',{exact:true}).waitFor();
   else if(state==='connection-error')await page.getByText('서버 연결을 기다리고 있습니다.',{exact:true}).waitFor();
   else{
    const field=page.getByLabel('비밀번호',{exact:true});await field.waitFor();
    if(state==='long')await field.fill('x'.repeat(128));
    if(state==='login-error'){
     await field.fill('synthetic-ui-only-password');
     await page.getByRole('button',{name:'자료함 열기',exact:true}).click();
     await page.getByText('검증용 로그인 연결 오류',{exact:true}).waitFor();
    }
   }
   await metrics(state,size);
   if(state==='normal'&&[320,390,844,1920].includes(size[0]))await page.screenshot({path:out+'/login-'+size[0]+'.png'});
   if(release){release();release=null;await page.getByLabel('비밀번호',{exact:true}).waitFor();}
   await page.unroute(appPattern);await page.unroute(loginPattern);
  }
 }
 if(errors.length||blockedMutations.length)throw Error(JSON.stringify({errors,blockedMutations}));
 await writeFile(out+'/report.json',JSON.stringify({tls,rows,errors,server_mutations:0,ai_calls:0},null,2)+'\n');
 console.log(rows.length+' trusted HTTPS and responsive checks passed; server mutations 0');
}catch(e){await writeFile(out+'/failure.json',JSON.stringify({error:String(e),rows,errors,blockedMutations},null,2)+'\n');throw e;}
finally{if(release)release();await page.unrouteAll({behavior:'ignoreErrors'});await browser.close();}
