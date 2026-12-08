// Real disposable API/worker; Chromium touch emulation, not an actual phone.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const {chromium}=createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json')('playwright');
const origin='http://127.0.0.1:18769',out='test-results/device-acceptance';
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce',acceptDownloads:true});
const page=await context.newPage(),rows=[],errors=[];let uploads=0,inference=0;
const check=(v,m)=>{if(!v)throw Error(m);};
page.on('pageerror',e=>errors.push(e.message));
page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/uploads'))uploads++;if(r.method()==='POST'&&/\/(answers|analysis)$/.test(r.url()))inference++;});
const api=async p=>{const r=await context.request.get(origin+'/api/v1'+p);check(r.ok(),'Read failed '+p);return r.json();};
try{
 await mkdir(out,{recursive:true});
 const login=await context.request.post(origin+'/api/v1/session/login',{headers:{Origin:origin},data:{password:'isolated-flow-password'}});check(login.ok(),'Disposable login failed '+login.status());
 await page.goto(origin+'/#/capture');
 const memo=page.getByRole('textbox',{name:'링크 또는 메모'});
 await memo.waitFor();await page.getByRole('checkbox',{name:'ChatGPT로 요약·분류 허용'}).uncheck();
 const text='터치 입력 합성 검증\n줄바꿈과 한글을 보존합니다.\nSSL 검증용 메모입니다.  ';
 await memo.tap();await memo.fill(text);await memo.press('Enter');check((await memo.inputValue()).startsWith(text),'Enter lost draft');
 await page.setViewportSize({width:844,height:390});check((await memo.inputValue()).startsWith(text),'Rotation lost draft');
 await page.setViewportSize({width:390,height:844});
 const content=await memo.inputValue(),savedResponse=page.waitForResponse(r=>r.url().endsWith('/captures')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'자료 저장',exact:true}).tap();const saved=await savedResponse;check(saved.status()===201,'Touch save failed');const doc=await saved.json();
 await page.waitForFunction(()=>document.querySelector('textarea').value==='');check(doc.ai_allowed===false,'AI allowed');
 const stored=await api('/documents/'+doc.id);check(stored.search_text===content,'Stored memo differs');rows.push({kind:'touch-save-newline-rotation-real-persistence',bytes:Buffer.byteLength(content)});
 const pick=page.getByRole('button',{name:'빈 공간을 눌러 파일 추가',exact:true});
 let choice=page.waitForEvent('filechooser');await pick.tap();await(await choice).setFiles([]);check(uploads===0,'Cancel submitted upload');
 const bytes=Buffer.from('합성 파일 본문\r\n청록수달파일선택검증: 실제 추출 및 검색.\r\n');
 const uploaded=page.waitForResponse(r=>r.url().endsWith('/uploads')&&r.request().method()==='POST');
 choice=page.waitForEvent('filechooser');await pick.tap();await(await choice).setFiles({name:'터치-파일검증.txt',mimeType:'text/plain',buffer:bytes});
 const response=await uploaded;check(response.status()===201,'Touch upload failed');const file=await response.json();check(uploads===1&&!file.ai_allowed,'Duplicate or AI upload');
 let parsed;for(let i=0;i<100;i++){parsed=await api('/documents/'+file.id);if(parsed.search_state==='LEXICAL_READY')break;await page.waitForTimeout(100);}
 check(parsed.search_text.includes('청록수달파일선택검증'),'Real extraction failed');
 await page.getByRole('searchbox',{name:'내 저장 자료 검색'}).fill('청록수달파일선택검증');await page.getByRole('button',{name:'내 자료 찾기',exact:true}).tap();
 await page.getByRole('button',{name:file.title,exact:true}).tap();await page.getByRole('link',{name:'원본 다운로드',exact:true}).waitFor();
 const download=page.waitForEvent('download');await page.getByRole('link',{name:'원본 다운로드',exact:true}).tap();
 const fs=await import('node:fs/promises'),downloaded=await fs.readFile(await(await download).path());check(downloaded.equals(bytes),'Original bytes changed');
 check(createHash('sha256').update(bytes).digest('hex')===file.sha256,'Original checksum mismatch');
 rows.push({kind:'touch-picker-cancel-upload-extraction-search-original',uploads,bytes:bytes.length,sha256:file.sha256});
 check(inference===0&&!errors.length,'Unexpected inference or browser error');
 await writeFile(out+'/touch-real-flow.json',JSON.stringify({rows,errors,real_api_and_worker:true,touch_emulation:true,actual_ai_requests:0},null,2)+'\n');
 console.log('2 real touch workflows passed; original bytes preserved; AI 0');
}finally{await context.close();await browser.close();}
