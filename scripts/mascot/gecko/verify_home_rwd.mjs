// Isolated review fixtures only. No service, DB or AI calls.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const require=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const {chromium}=require('playwright');
const out=path.join(root,'test-results/gecko-home-feedback');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const base='http://127.0.0.1:8767/review/home.html?mascot=live';
const results=[],errors=[],requests=[];
const check=(value,message)=>{if(!value)throw Error(message)};
async function open(params='',size=[1024,768],motion='reduce'){
 const page=await browser.newPage({viewport:{width:size[0],height:size[1]},reducedMotion:motion});
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',r=>{requests.push(r.request().url());return r.abort()});
 await page.goto(base+params+'#/capture');
 await page.getByRole('textbox',{name:'링크 또는 메모'}).waitFor();
 return page;
}
const model=page=>page.locator('.mascot-live');
const ready=page=>page.waitForFunction(()=>document.querySelector('.mascot-live')?.dataset.mascotState==='ready',{},{timeout:45000});
const mood=(page,state)=>page.waitForFunction(s=>document.querySelector('.mascot-live')?.dataset.mood===s,state);
const clip=(page,name)=>page.waitForFunction(s=>document.querySelector('.mascot-live-host')?.dataset.activeClip===s,name);
async function save(page){await page.getByRole('textbox',{name:'링크 또는 메모'}).fill('보존할 검증용 메모');await page.getByRole('button',{name:'자료 저장',exact:true}).click();}
try {
 for(const size of [[320,568],[375,812],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[320,740]])for(const state of ['normal','empty','loading','error','long']){
  const params=state==='long'?'&state=long':'&mascotState='+state;
  const page=await open(params,size);
  if(state==='normal'||state==='long')await ready(page);
  else await page.waitForFunction(s=>document.querySelector('.mascot-live')?.dataset.mascotState===s,state);
  const metrics=await page.evaluate(()=>{
   const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
   const controls=[...document.querySelectorAll('button,a,input,textarea')].filter(visible);
   const box=e=>e.getBoundingClientRect();
   const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
   const search=box(document.querySelector('.canvas-search-bar'));
   const note=document.querySelector('.mascot-review-note');
   const character=document.querySelector('.mascot-live');
   return {width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth+1,
    small:controls.filter(e=>e.tagName==='BUTTON'&&(box(e).height<43.9||box(e).width<43.9)).map(e=>e.getAttribute('aria-label')||e.textContent),
    smallInputs:controls.filter(e=>['INPUT','TEXTAREA'].includes(e.tagName)&&e.type!=='checkbox'&&parseFloat(getComputedStyle(e).fontSize)<16).length,
    overlap:visible(note)&&(overlaps(box(note),search)||overlaps(box(character),search)),
    modelVisible:!!visible(character),canvases:character.querySelectorAll('canvas').length};
  });
  check(!metrics.overflow&&!metrics.small.length&&!metrics.smallInputs&&!metrics.overlap,JSON.stringify({size,state,metrics}));
  if(state==='normal'&&[390,1440].includes(size[0]))await page.screenshot({path:path.join(out,`home-${size[0]}.png`),fullPage:true});
  results.push({kind:'RWD-001',size,state,...metrics});await page.close();
 }
 check(!errors.length&&!requests.length,JSON.stringify({errors,requests}));
 await writeFile(path.join(out,'rwd-only.json'),JSON.stringify({results,pageErrors:errors,serviceRequests:requests},null,2));
 console.log(`${results.length} RWD checks passed; ${errors.length} page errors; ${requests.length} service requests`);
} finally {await browser.close();}
