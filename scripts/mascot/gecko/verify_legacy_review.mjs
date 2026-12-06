// Existing model choices must keep working after adding the gecko variant.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const require=createRequire(process.env.PLAYWRIGHT_MODULE||'/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const {chromium}=require('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const out=path.join(root,'test-results/gecko-web-interaction');await mkdir(out,{recursive:true});
const results=[],errors=[];
try{
 for(const [width,height] of [[320,740],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390]])for(const state of ['normal','empty','loading','error','long']){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:8767/review/mascot-model.html?asset=articulated&state='+state);
  await page.waitForFunction(s=>document.documentElement.dataset.modelReady===(s==='normal'||s==='long'?'true':s),state);
  if(state==='normal'){
   if(await page.evaluate(()=>window.mascotRenderer.boneCount)!==22)throw Error('Missing legacy rig');
   const rest=await page.evaluate(()=>window.mascotRenderer.png());
   for(const mode of ['jaw','eyes','arms','spin','tongue']){
    const pose=await page.evaluate(mode=>{window.mascotRenderer.setPose(mode,mode==='tongue'?.16:.6);return window.mascotRenderer.png()},mode);
    if(pose===rest)throw Error('Legacy motion missing: '+mode);
   }
  }
  const metrics=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,
   small:[...document.querySelectorAll('button,a')].filter(e=>e.getClientRects().length&&e.getBoundingClientRect().height<43.9).map(e=>e.textContent)}));
  if(metrics.overflow||metrics.small.length)throw Error(JSON.stringify({width,height,state,...metrics}));
  results.push({width,height,state,...metrics});await page.close();
 }
 for(const [asset,count] of [['rig',10],['original',0]]){
  const page=await browser.newPage({viewport:{width:1024,height:768}});page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:8767/review/mascot-model.html?asset='+asset);
  await page.waitForFunction(()=>document.documentElement.dataset.modelReady==='true');
  if(await page.evaluate(()=>window.mascotRenderer.boneCount)!==count)throw Error('Legacy choice changed');
  results.push({asset,bones:count});await page.close();
 }
 await writeFile(path.join(out,'legacy-validation.json'),JSON.stringify({results,errors},null,2));
 console.log(JSON.stringify({checks:results.length,errors}));if(errors.length)process.exitCode=1;
}finally{await browser.close()}
