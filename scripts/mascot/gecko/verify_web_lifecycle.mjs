import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const require=createRequire(process.env.PLAYWRIGHT_MODULE||'/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const {chromium}=require('playwright');
const out=path.join(root,'test-results/gecko-web-interaction');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const url='http://127.0.0.1:8767/review/mascot-model.html?asset=gecko';
const results=[];const inspect=p=>p.evaluate(()=>window.geckoReview.inspect());
const check=(v,m)=>{if(!v)throw Error(m)};
try{
 const page=await browser.newPage({viewport:{width:1024,height:768},reducedMotion:'no-preference'});
 await page.goto(url);await page.waitForFunction(()=>document.documentElement.dataset.modelReady==='true');
 await page.getByRole('button',{name:'꼬리 반복',exact:true}).click();await page.waitForTimeout(120);
 // Explicitly simulate the browser visibility signal; not a claim about OS tabs.
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))});
 const hidden=await inspect(page);await page.waitForTimeout(220);
 check((await inspect(page)).frames===hidden.frames,'Hidden document kept rendering');
 await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});await page.waitForTimeout(160);
 check((await inspect(page)).frames>hidden.frames,'Visible document did not resume');
 results.push({kind:'simulated-visibility-pause-and-resume',passed:true});
 await page.emulateMedia({reducedMotion:'reduce'});
 for(const [name,x,y] of [['top-left',.1,.1],['top-right',.9,.1],['bottom-left',.1,.9],['bottom-right',.9,.9]]){
  await page.getByRole('button',{name:'모두 정지',exact:true}).click();
  await page.getByRole('button',{name:'시선 따라가기',exact:true}).click();
  await page.getByRole('button',{name:'혀 조준',exact:true}).click();
  const r=await page.locator('#model-host').boundingBox();await page.mouse.click(r.x+r.width*x,r.y+r.height*y);
  const pose=await inspect(page);check(pose.mouthTime>.2&&!pose.shooting,'Corner did not show static tongue');
  await page.screenshot({path:path.join(out,`aim-${name}.png`),fullPage:true});results.push({kind:'bounded-aim',name,pose});
 }
 await page.close();
 const touch=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 await touch.goto(url);await touch.waitForFunction(()=>document.documentElement.dataset.modelReady==='true');
 await touch.getByRole('button',{name:'혀 조준',exact:true}).tap();
 const r=await touch.locator('#model-host').boundingBox();const cdp=await touch.context().newCDPSession(touch);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x+r.width/2,y:r.y+r.height*.7}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:r.x+r.width/2,y:r.y+r.height*.3}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 check(!(await inspect(touch)).shooting,'Touch scroll accidentally fired tongue');
 results.push({kind:'touch-swipe-does-not-shoot',passed:true});await touch.close();
 await writeFile(path.join(out,'lifecycle-validation.json'),JSON.stringify({results},null,2));console.log(JSON.stringify({checks:results.length}));
}finally{await browser.close()}
