// Compatibility checks supplement verify_home_feedback.mjs, without service calls.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const require=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const {chromium}=require('playwright');
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const results=[],errors=[],requests=[];
const check=(v,m)=>{if(!v)throw Error(m)};
async function open(query){const p=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});p.on('pageerror',e=>errors.push(e.message));await p.route('**/api/**',r=>{requests.push(r.request().url());return r.abort()});await p.goto('http://127.0.0.1:8767/review/home.html'+query+'#/capture');await p.getByRole('textbox',{name:'링크 또는 메모'}).waitFor();return p;}
try{
 const page=await open('?mascot=live&theme=dark');
 await page.waitForFunction(()=>document.querySelector('.mascot-live')?.dataset.mascotState==='ready');
 for(const size of [[320,568],[375,812],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[320,740]]){
  await page.setViewportSize({width:size[0],height:size[1]});await page.waitForFunction(w=>document.documentElement.dataset.reviewWidth===String(w),size[0]);
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'dark overflow '+size);
  check(await page.locator('body').evaluate(e=>e.classList.contains('dark')),'theme absent');
  results.push({kind:'dark-reduced-RWD',size});
 }
 await page.setViewportSize({width:1024,height:768});await page.emulateMedia({reducedMotion:'no-preference'});
 await page.waitForTimeout(300);const frames=await page.locator('.mascot-live-host').getAttribute('data-render-count');await page.waitForTimeout(300);
 const added=Number(await page.locator('.mascot-live-host').getAttribute('data-render-count'))-Number(frames);check(added>0&&added<=9,'ambient idle frame budget '+added);results.push({kind:'idle-low-frequency-ambient',framesIn300ms:added});await page.close();
 for(const query of ['', '?mascot=1']){
  const p=await browser.newPage();let loads=0;p.on('request',r=>{if(r.url().includes('.glb')&&r.resourceType()==='fetch')loads++});
  await p.goto('http://127.0.0.1:8767/review/home.html'+query+'#/capture');await p.getByRole('textbox',{name:'링크 또는 메모'}).waitFor();
  if(query)await p.waitForFunction(()=>document.querySelector('.mascot-placement')?.dataset.mascotState==='ready');
  check(await p.locator('.mascot-live').count()===0,'live enabled without flag');check(loads===0,'unexpected live asset load');results.push({kind:'explicit-opt-in',query,liveModelFetches:loads});await p.close();
 }
 check(!errors.length&&!requests.length,JSON.stringify({errors,requests}));
 const out=path.join(root,'test-results/gecko-home-feedback');await mkdir(out,{recursive:true});await writeFile(path.join(out,'compatibility.json'),JSON.stringify({results,pageErrors:errors,serviceRequests:requests},null,2));console.log(`${results.length} compatibility checks passed`);
}finally{await browser.close()}
