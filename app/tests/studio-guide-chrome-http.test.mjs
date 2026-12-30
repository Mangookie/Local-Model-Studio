// Production routes in an isolated Studio root and synthetic Chrome profile.
// No live Studio key, private history, model weights or network requests are used.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {CHROME_COMPANION_FILES,buildChromeCompanionPackage} from '../chrome-companion-package.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),app=path.join(root,'app');
const listen=s=>new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',()=>resolve(s.address().port))});
const close=async s=>{s.closeAllConnections();await new Promise(r=>s.close(r))};
async function fixture(t){
 const parent=await fs.realpath(os.tmpdir()),base=await fs.mkdtemp(path.join(parent,'studio-guide-extension-')),appDir=path.join(base,'app'),children=[];
 await fs.mkdir(path.join(appDir,'public'),{recursive:true});await fs.mkdir(path.join(base,'data'));await fs.mkdir(path.join(base,'docs'));await fs.mkdir(path.join(base,'browser-extension','icons'),{recursive:true});
 for(const name of await fs.readdir(app))if(name.endsWith('.mjs')||['catalog.json','speech-voices.json'].includes(name))await fs.copyFile(path.join(app,name),path.join(appDir,name));
 for(const name of await fs.readdir(path.join(app,'public')))if(/\.(?:html|css|js|svg|ico|ttf|txt|png)$/i.test(name))await fs.copyFile(path.join(app,'public',name),path.join(appDir,'public',name));
 for(const name of CHROME_COMPANION_FILES)await fs.copyFile(path.join(root,'browser-extension',name),path.join(base,'browser-extension',name));
 for(const name of ['USER-GUIDE.md','USER-GUIDE.en.md','BROWSER-COMPANION.md','BROWSER-COMPANION.en.md','MODEL-LAYOUT.md','MODEL-LAYOUT.en.md'])await fs.copyFile(path.join(root,'docs',name),path.join(base,'docs',name));
 const mock=http.createServer((req,res)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({models:[],capabilities:[]}))});
 const mockPort=await listen(mock),guard=http.createServer(),port=await listen(guard);await close(guard);
 t.after(async()=>{for(const child of children){if(child.exitCode===null){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),wait(2500)])}}await close(mock);const real=await fs.realpath(base);assert.equal(path.dirname(real),parent);assert.match(path.basename(real),/^studio-guide-extension-/);await fs.rm(real,{recursive:true,force:true,maxRetries:3})});
 const serverFile=path.join(appDir,'server.mjs'),vaultFile=path.join(appDir,'secret-vault.mjs');
 let code=await fs.readFile(serverFile,'utf8');
 assert.match(code,/server\.listen\(8787,'127\.0\.0\.1'/);
 code=code.replace("server.listen(8787,'127.0.0.1'","server.listen("+port+",'127.0.0.1'").replace("const ollama = 'http://127.0.0.1:11434';","const ollama = 'http://127.0.0.1:"+mockPort+"';").replace("const comfy = 'http://127.0.0.1:8188';","const comfy = 'http://127.0.0.1:"+mockPort+"';").replace(/^void startSecretVault\([^\r\n]+$/m,'');
 assert.ok(!code.includes('void startSecretVault('));await fs.writeFile(serverFile,code);await fs.writeFile(vaultFile,(await fs.readFile(vaultFile,'utf8')).replaceAll(':8787',':'+port));
 const child=spawn(process.execPath,[serverFile],{cwd:base,windowsHide:true,stdio:['ignore','pipe','pipe']});children.push(child);let log='';child.stdout.on('data',d=>log+=String(d).slice(0,2000));child.stderr.on('data',d=>log+=String(d).slice(0,2000));
 const url='http://127.0.0.1:'+port;let ready=false;
 for(let i=0;i<200;i++){if(child.exitCode!==null)break;try{ready=(await fetch(url+'/healthz')).ok;if(ready)break}catch{}await wait(100)}assert.ok(ready,log.slice(0,2000));
 const owner=(await fs.readFile(path.join(base,'data','access-token.txt'),'utf8')).trim();
 function request(route,key=owner,options={}){return fetch(url+'/v1'+route,{...options,headers:{...(key?{Authorization:'Bearer '+key}:{}),...options.headers},signal:AbortSignal.timeout(20000)})}
 async function json(route,body,key=owner){return request(route,key,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})}
 return {base,url,owner,request,json,children};
}
const chrome=process.env.STUDIO_TEST_CHROME||(process.platform==='win32'?'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe':null);
test('authenticated ZIP and fixed guide documents, owner and ordinary device only',{timeout:90000},async t=>{
 const f=await fixture(t),route='/guide/chrome-extension';assert.equal((await f.request(route,null)).status,401);
 assert.equal((await f.request(route,f.owner,{headers:{Origin:'https://example.invalid','Sec-Fetch-Site':'cross-site'}})).status,403);
 const companion=await (await f.json('/devices',{name:'Synthetic companion',kind:'browser-companion'})).json();assert.ok(companion.key);
 assert.equal((await f.request(route,companion.key)).status,403);
 const device=await (await f.json('/devices',{name:'Synthetic PC',kind:'desktop'})).json();assert.ok(device.key);
 const built=await buildChromeCompanionPackage(f.base);
 for(const key of [f.owner,device.key]){const r=await f.request(route,key);assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'application/zip');assert.equal(r.headers.get('content-disposition'),'attachment; filename="'+built.name+'"');assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(Buffer.from(await r.arrayBuffer()),built.body)}
 assert.equal((await f.request('/guide?document='+encodeURIComponent('../data/access-token.txt'))).status,404);
 assert.equal((await f.request('/guide?document=BROWSER-COMPANION.md',companion.key)).status,403);
 const guide=await f.request('/guide?document=BROWSER-COMPANION.md',device.key);assert.equal(guide.status,200);assert.equal((await guide.json()).text,await fs.readFile(path.join(root,'docs','BROWSER-COMPANION.md'),'utf8'));
});
for(const language of ['ru','en'])test('guide extension and Markdown in isolated '+language+' Chrome, genuine ZIP download',{timeout:90000,skip:!chrome},async t=>{
 try{await fs.access(chrome)}catch{t.skip('Chrome is not installed');return}
 const f=await fixture(t);assert.equal((await f.json('/language',{language})).status,200);
 const profile=path.join(f.base,'profile'),downloads=path.join(f.base,'downloads');await fs.mkdir(downloads);
 const child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--disable-component-update','--no-first-run','--no-default-browser-check','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});f.children.push(child);let debugPort;
 for(let i=0;i<80;i++){try{debugPort=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(debugPort)break}catch{}await wait(100)}assert.ok(debugPort);
 const [tab]=(await(await fetch('http://127.0.0.1:'+debugPort+'/json/list')).json()).filter(t=>t.type==='page');
 const ws=new WebSocket(tab.webSocketDebuggerUrl),pending=new Map();let seq=0;
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
 const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+r.exceptionDetails.text);return r.result.value};
 const until=async expression=>{for(let i=0;i<140;i++){if(await ev(expression))return;await wait(100)}throw Error('Browser condition timed out: '+expression)};
 try{
  await send('Page.enable');await send('Runtime.enable');await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});await send('Page.navigate',{url:f.url});
  await until("document.readyState==='complete'&&window.StudioI18n");await ev("sessionStorage.setItem('localAIKey',"+JSON.stringify(f.owner)+");true");await send('Page.reload');
  await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')");
  await ev("document.querySelector('[data-page=guide]').click();true");await until("document.querySelector('#guide-companion')&&document.querySelector('.guide-chapter')");
  const ru=language==='ru';assert.equal(await ev("document.querySelector('.guide-hero h2').textContent"),ru?'Руководство пользователя':'User guide');assert.equal(await ev("document.querySelector('.guide-search').getAttribute('aria-label')"),ru?'Поиск по руководству':'Search guide');assert.equal(await ev("document.querySelector('#guide-companion-title').textContent"),ru?'Расширение для Chrome':'Chrome extension');
  assert.match(await ev("document.querySelector('.guide-companion-download').textContent"),ru?/Скачать расширение/:/Download extension/);
  const links=await ev("Array.from(document.querySelectorAll('.guide-chapter a[target=_blank],.guide-companion-official')).map(a=>({href:a.href,rel:a.rel,target:a.target,referrer:a.referrerPolicy}))");assert.ok(links.length>=5);assert.ok(links.every(a=>a.target==='_blank'&&a.rel==='noopener noreferrer'&&a.referrer==='no-referrer'));assert.ok(links.some(a=>a.href.startsWith('https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world')));
  const malicious='### Heading\n\n**bold** and *italic* [safe](https://example.invalid/) [unsafe](javascript:alert(1)) [data](data:text/html,hi) [bad](https://user:pw@example.invalid/) <img src=x onerror=alert(1)>\n\n1. one\n2. two\n\n| A | B |\n| --- | --- |\n| a | b |\n';
  const markup=await ev("(()=>{const n=formattedText("+JSON.stringify(malicious.replaceAll('\n','\n'))+",{guide:true});return {links:[...n.querySelectorAll('a')].map(a=>a.href),img:n.querySelectorAll('img,script').length,bold:!!n.querySelector('b'),italic:!!n.querySelector('em'),list:n.querySelectorAll('ol li').length,table:n.querySelectorAll('table td').length,heading:!!n.querySelector('h4')}})()");
  assert.deepEqual(markup,{links:['https://example.invalid/'],img:0,bold:true,italic:true,list:2,table:2,heading:true});
  await ev("document.querySelector('.guide-chapter a[href^=\"#guide-document-BROWSER-COMPANION\"]').click();true");await until("document.querySelector('.guide-document-dialog[open] .message-body')");assert.ok(await ev("document.querySelector('.guide-document-body').textContent.includes('Companion')||document.querySelector('.guide-document-body').textContent.includes('Компаньон')"));
  const images=await ev("Array.from(document.querySelectorAll('.guide-document-body .guide-illustration img')).map(i=>({src:i.getAttribute('src'),alt:i.alt,loading:i.loading}))");
  assert.ok(images.length>=7,JSON.stringify(images));assert.ok(images.every(i=>i.src.endsWith('-'+language+'.png')),'Guide images must match the selected language');assert.ok(images.every(i=>/^\/guide-chrome-[a-z-]+\.png$/.test(i.src)&&i.alt&&i.loading==='lazy'));
  for(const image of images){const res=await fetch(f.url+image.src);assert.equal(res.status,200);assert.equal(res.headers.get('content-type'),'image/png');const bytes=Buffer.from(await res.arrayBuffer());assert.equal(bytes.readUInt32BE(0),0x89504e47)}
  const maliciousImages=await ev("(()=>{const n=formattedText('![remote](https://example.invalid/x.png)\\n\\n![traversal](../app/public/../data/access-token.txt)\\n\\n![valid](../app/public/guide-chrome-load-en.png)',{guide:true});return [...n.querySelectorAll('img')].map(i=>i.getAttribute('src'))})()");
  assert.deepEqual(maliciousImages,['/guide-chrome-load-en.png']);
  await ev("document.querySelector('.guide-document-dialog').close();true");
  await ev("document.querySelector('.guide-companion-download').click();true");await until("document.querySelector('.guide-companion-status').dataset.state==='success'");
  const built=await buildChromeCompanionPackage(f.base),download=path.join(downloads,built.name);
  let bytes;for(let i=0;i<80;i++){try{bytes=await fs.readFile(download);break}catch{}await wait(100)}assert.deepEqual(bytes,built.body,'Download click must save a real and complete extension ZIP');
  const screenshotDir=process.env.STUDIO_GUIDE_SCREENSHOT_DIR;
  const installDir=process.env.STUDIO_INSTALL_GUIDE_SCREENSHOT_DIR;
  if(installDir){
   await ev("document.querySelector('#guide-companion').scrollIntoView({block:'start'});true");await wait(250);
   await fs.writeFile(path.join(installDir,'guide-chrome-download-'+language+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
   await ev("document.querySelector('.guide-companion-devices').click();true");await until("document.querySelector('.sd-own-companion [data-action=create]')");await ev("document.querySelector('.sd-own-companion').scrollIntoView({block:'center'});true");await wait(200);
   await fs.writeFile(path.join(installDir,'guide-chrome-device-'+language+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
   await ev("document.querySelector('[data-page=guide]').click();true");await until("document.querySelector('#guide-companion')&&document.querySelector('.guide-chapter')");
  }
  if(screenshotDir)await fs.writeFile(path.join(screenshotDir,'guide-'+language+'-1440.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});await wait(300);
  const mobile=await ev("({page:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,card:document.querySelector('#guide-companion').getBoundingClientRect().width,button:document.querySelector('.guide-companion-download').getBoundingClientRect().height,cols:getComputedStyle(document.querySelector('.guide-companion-steps')).gridTemplateColumns.split(' ').length})");assert.ok(mobile.scroll<=mobile.page+3,JSON.stringify(mobile));assert.ok(mobile.button>=44);assert.equal(mobile.cols,1);assert.ok(mobile.card<=mobile.page);
  if(screenshotDir)await fs.writeFile(path.join(screenshotDir,'guide-'+language+'-390.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }finally{ws.close()}
});
