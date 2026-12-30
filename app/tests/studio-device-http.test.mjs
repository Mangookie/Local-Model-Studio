// Isolated production server + UI: writes only synthetic credentials to a temporary root.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';

const app=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const listen=s=>new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',()=>resolve(s.address().port))});
const close=async s=>{s.closeAllConnections();await new Promise(r=>s.close(r))};
async function fixture(t){
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-device-http-')),base=await fs.realpath(temp),appDir=path.join(base,'app');
 await fs.mkdir(appDir);await fs.mkdir(path.join(appDir,'public'));await fs.mkdir(path.join(base,'data'));
 await fs.mkdir(path.join(base,'docs'));for(const n of ['USER-GUIDE.md','USER-GUIDE.en.md'])await fs.copyFile(path.join(path.dirname(app),'docs',n),path.join(base,'docs',n));
 const mock=http.createServer((req,res)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({models:[],capabilities:[]}))});
 const mockPort=await listen(mock),guard=http.createServer(),port=await listen(guard);await close(guard);
 const url='http://127.0.0.1:'+port,children=[];
 t.after(async()=>{
  for(const child of children){if(child.exitCode===null&&child.signalCode===null){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),wait(2500)])}}
  await close(mock);
  const target=await fs.realpath(temp);if(target===base&&path.basename(target).startsWith('studio-device-http-')&&path.dirname(target)===await fs.realpath(os.tmpdir()))await fs.rm(target,{recursive:true,force:true,maxRetries:3});
 });
 for(const n of await fs.readdir(app))if(n==='catalog.json'||n.endsWith('.mjs'))await fs.copyFile(path.join(app,n),path.join(appDir,n));
 for(const n of await fs.readdir(path.join(app,'public')))if(/\.(?:html|css|js|svg|ico|ttf|txt)$/i.test(n))await fs.copyFile(path.join(app,'public',n),path.join(appDir,'public',n));
 const serverFile=path.join(appDir,'server.mjs'),vaultFile=path.join(appDir,'secret-vault.mjs');
 let code=await fs.readFile(serverFile,'utf8');
 assert.match(code,/server\.listen\(8787,'127\.0\.0\.1'/);
 code=code.replace("server.listen(8787,'127.0.0.1'","server.listen("+port+",'127.0.0.1'").replace("const ollama = 'http://127.0.0.1:11434';","const ollama = 'http://127.0.0.1:"+mockPort+"';").replace("const comfy = 'http://127.0.0.1:8188';","const comfy = 'http://127.0.0.1:"+mockPort+"';");
 await fs.writeFile(serverFile,code);await fs.writeFile(vaultFile,(await fs.readFile(vaultFile,'utf8')).replaceAll(':8787',':'+port));
 const child=spawn(process.execPath,[serverFile],{cwd:base,windowsHide:true,stdio:['ignore','pipe','pipe']});children.push(child);let startupLog='';child.stdout.on('data',d=>startupLog+=String(d).slice(0,2000));child.stderr.on('data',d=>startupLog+=String(d).slice(0,2000));
 let ready=false;for(let i=0;i<250;i++){if(child.exitCode!==null)break;try{ready=(await fetch(url+'/healthz')).ok;if(ready)break}catch{}await wait(100)}assert.ok(ready,'isolated production server starts: '+startupLog.slice(0,4000));
 const owner=(await fs.readFile(path.join(base,'data','access-token.txt'),'utf8')).trim(),control=(await fs.readFile(path.join(base,'data','pc-control-key.txt'),'utf8')).trim();
 async function api(endpoint,{key=owner,method='GET',input,headers={},status=200}={}){
  const r=await fetch(url+'/v1'+endpoint,{method,headers:{...(key?{Authorization:'Bearer '+key}:{}),...(input===undefined?{}:{'Content-Type':'application/json'}),...headers},body:input===undefined?undefined:JSON.stringify(input),signal:AbortSignal.timeout(30000)});
  assert.equal(r.status,status,method+' '+endpoint);return r.json();
 }
 return {base,url,owner,control,api,children};
}
test('real HTTP authorization and revocation without changing host network', {timeout:90000},async t=>{
 const {base,url,owner,api,control}=await fixture(t);
 await api('/devices',{key:null,status:401});
 await api('/devices',{method:'POST',input:{name:'Device',kind:'phone'},headers:{Origin:'https://example.invalid','Sec-Fetch-Site':'cross-site'},status:403});
 await api('/devices',{method:'POST',input:{name:'Device',kind:'phone'},headers:{'X-Forwarded-Proto':'https'},status:403});
 const row=await api('/devices',{method:'POST',input:{name:'Device',kind:'phone'},status:201});
 const key=row.key,id=row.device.id;
 assert.deepEqual(await api('/language',{key}),{language:null,configured:false,canChoose:false,default:'en'});
 await api('/language',{key,method:'POST',input:{language:'en'},status:403});
 assert.equal((await api('/language',{method:'POST',input:{language:'en'}})).language,'en');
 assert.deepEqual(await api('/language',{key}),{language:'en',configured:true,canChoose:false,default:'en'});
 assert.equal((await api('/guide',{key})).text,await fs.readFile(path.join(base,'docs','USER-GUIDE.en.md'),'utf8'));
 await api('/language',{method:'POST',input:{language:'ru'},status:409});

 assert.equal((await api('/devices',{key})).device.id,id);
 assert.equal((await api('/chat-history',{key})).revision,0);
 await api('/pc/processes',{key,headers:{'X-PC-Control-Key':control},status:403});
 await api('/devices',{key,method:'POST',input:{name:'D2',kind:'other'},status:403});
 await api('/devices/'+id,{key,method:'DELETE',status:403});
 await api('/devices/'+id,{method:'PATCH',input:{name:'Renamed',kind:'tablet'}});
 assert.equal((await api('/devices',{key})).device.name,'Renamed');
 const project=await api('/projects/create',{key,method:'POST',input:{name:'Shared tablet fixture',origin:{id:'host',name:'Fake'}},status:201});
 assert.deepEqual(project.origin,{id,name:'Renamed',kind:'tablet'});
 const listed=await api('/projects');assert.deepEqual(listed.projects.find(x=>x.id===project.id).origin,project.origin);
 const host=await api('/projects/create',{method:'POST',input:{name:'Shared host fixture'},status:201});
 assert.equal(host.origin.id,'host');
 assert.ok((await api('/projects',{key})).projects.some(x=>x.id===host.id));
 await api('/projects/files?project='+project.id,{key:null,status:401});
 const note=await fetch(url+'/v1/projects/upload?project='+project.id+'&path=shared.txt',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/octet-stream'},body:'from tablet'});
 assert.equal(note.status,201);
 const fromTablet=await api('/projects/read?project='+project.id+'&path=shared.txt');
 assert.equal(fromTablet.content,'from tablet');
 await api('/projects/write',{method:'POST',input:{project:project.id,path:'shared.txt',text:'from host',expectedSha256:fromTablet.sha256}});
 assert.equal((await api('/projects/read?project='+project.id+'&path=shared.txt',{key})).content,'from host');
 const hostFile=await fetch(url+'/v1/projects/upload?project='+host.id+'&path=shared.txt',{method:'POST',headers:{Authorization:'Bearer '+owner,'Content-Type':'application/octet-stream'},body:'server file'});
 assert.equal(hostFile.status,201);
 assert.equal((await api('/projects/read?project='+host.id+'&path=shared.txt',{key})).content,'server file');

 assert.equal((await fs.readFile(path.join(base,'data','devices.json'),'utf8')).includes(key),false);
 await api('/devices/'+id,{method:'DELETE'});
 await api('/chat-history',{key,status:401});await api('/projects',{key,status:401});
});
const chrome=process.env.STUDIO_TEST_CHROME||(process.platform==='win32'?'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe':null);
test('device management through Studio browser UI, desktop and narrow screen', {timeout:90000,skip:!chrome},async t=>{
 try{await fs.access(chrome)}catch{t.skip('Chrome is not installed');return}
 const {base,url,owner,api,children}=await fixture(t),profile=path.join(base,'profile');
 await api('/language',{method:'POST',input:{language:'ru'}});
 const child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--disable-component-update','--no-first-run','--no-default-browser-check','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 children.push(child);let debugPort;
 for(let i=0;i<80;i++){try{debugPort=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(debugPort)break}catch{}await wait(100)}assert.ok(debugPort);
 const [tab]=(await(await fetch('http://127.0.0.1:'+debugPort+'/json/list')).json()).filter(t=>t.type==='page');
 const ws=new WebSocket(tab.webSocketDebuggerUrl),pending=new Map();let seq=0;
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
 const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+r.exceptionDetails.text);return r.result.value};
 const until=async expression=>{for(let i=0;i<140;i++){if(await ev(expression))return;await wait(100)}throw Error('Browser condition timed out: '+expression)};
 const byText=text=>"([...document.querySelectorAll('#workspace button')].find(x=>x.textContent==="+JSON.stringify(text)+"))";
 const click=async text=>ev(byText(text)+".click();true");
 try{
  await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url});
  await until("document.readyState==='complete'&&window.StudioDevices");
  await ev("document.querySelector('#key').value="+JSON.stringify(owner)+";document.querySelector('#login-form').requestSubmit();true");
  await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')");
  await ev("document.querySelector('#nav button[data-page=devices]').click();true");
  await until("document.querySelector('.sd-form')");
  assert.equal(await ev("document.querySelectorAll('.sd-key-options .sd-key-option').length"),3);
  await click('Добавить ключ провайдера');await until("document.querySelector('#shell').dataset.page==='online'&&document.querySelector('input[aria-label=\"API-ключ провайдера\"]')");
  await ev("document.querySelector('#nav button[data-page=devices]').click();true");await until("document.querySelector('.sd-form')");
  await ev("document.querySelector('.sd-form input').value='Ноутбук тест';document.querySelector('.sd-form').requestSubmit();true");
  await until("document.querySelector('.sd-key-result input')&&document.querySelector('.sd-device')");
  const key=await ev("document.querySelector('.sd-key-result input').value");assert.match(key,/^[0-9a-f]{64}$/);
  assert.equal(await ev("document.querySelector('.sd-key-result input').type"),'password');
  await click('Показать');assert.equal(await ev("document.querySelector('.sd-key-result input').type"),'text');
  await click('Скрыть');await click('Готово');assert.equal(await ev("!!document.querySelector('.sd-key-result')"),false);
  await click('Изменить');await until("document.querySelector('.sd-device-wrap .sd-form')");
  await ev("document.querySelector('.sd-device-wrap .sd-form input').value='Телефон тест';document.querySelector('.sd-device-wrap .sd-form select').value='phone';document.querySelector('.sd-device-wrap .sd-form').requestSubmit();true");
  await until("document.querySelector('.sd-info strong')?.textContent==='Телефон тест'");
  assert.equal((await api('/devices',{key})).device.name,'Телефон тест');
  for(const [width,height] of [[1440,900],[390,844],[320,680]]){
   await send('Emulation.setDeviceMetricsOverride',{width,height,mobile:width<500,deviceScaleFactor:1});
   for(const theme of ['light','dark']){
    await ev("document.documentElement.classList.toggle('light',"+String(theme==='light')+");true");await wait(100);
    const fits=await ev("(()=>{const r=document.querySelector('.sd-root').getBoundingClientRect();return document.documentElement.scrollWidth-document.documentElement.clientWidth<=1&&r.right<=innerWidth+1&&[...document.querySelectorAll('.sd-card,.sd-form,input,select')].filter(e=>e.closest('.sd-root')).every(e=>e.getBoundingClientRect().right<=innerWidth+1)})()");
    assert.ok(fits,'device layout '+width+' '+theme)
   }
  }
  await click('Отозвать');await until("document.querySelector('.confirm-card .danger')");
  await ev("document.querySelector('.confirm-card .danger').click();true");await until("document.querySelector('.sd-empty')");
  await api('/devices',{key,status:401});
 }finally{try{await send('Browser.close')}catch{}ws.close()}
});


test('companion token is limited to dedicated Chrome/native routes', {timeout:90000},async t=>{
 const {url,owner,api}=await fixture(t);const ext='chrome-extension://'+'a'.repeat(32);
 const r=await api('/devices',{method:'POST',input:{name:'Browser fixture',kind:'browser-companion'},status:201});
 const key=r.key,headers={Origin:ext,'Sec-Fetch-Site':'cross-site'};
 assert.equal((await api('/browser-companion/status',{key,headers})).ok,true);
 const status=await fetch(url+'/v1/browser-companion/status',{headers:{...headers,Authorization:'Bearer '+key}});
 assert.equal(status.status,200);assert.equal(status.headers.get('access-control-allow-origin'),ext);
 const pre=await fetch(url+'/v1/browser-companion/send',{method:'OPTIONS',headers:{Origin:ext,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'}});assert.equal(pre.status,204);
 await api('/browser-companion/status',{key,headers:{Origin:'https://evil.test','Sec-Fetch-Site':'cross-site'},status:403});
 await api('/agent-dialog',{key,status:403});await api('/planner',{key,status:403});await api('/devices',{key,status:403});await api('/models',{key,status:403});await api('/chat-history',{key,status:403});
 await api('/browser-companion/send',{key,headers,method:'POST',input:{clientRequestId:'bad',text:'fixture'},status:400});
 await api('/devices/'+r.device.id,{method:'DELETE'});await api('/browser-companion/status',{key,headers,status:401});
 const html=await fetch(url+'/');assert.match(html.headers.get('permissions-policy'),/camera=\(self\)/);assert.equal(html.headers.get('x-frame-options'),'DENY');
});

test('remote browser companion key issuance, ownership, rotation, scoped access and revocation', {timeout:90000},async t=>{
 const {base,url,owner,api}=await fixture(t),crypto=await import('node:crypto'),token=()=>crypto.randomBytes(32).toString('hex'),scope=x=>({'Sec-Fetch-Site':'same-origin','X-Studio-Browser-Session':x,'X-Forwarded-Proto':'https'}),a=scope(token()),b=scope(token()),route='/device-companion-key',ext={Origin:'chrome-extension://'+'a'.repeat(32),'Sec-Fetch-Site':'cross-site'};
 const existing=await api('/devices',{method:'POST',input:{name:'Legacy companion',kind:'browser-companion'},status:201});
 const workspace=await api('/devices',{method:'POST',input:{name:'Remote laptop',kind:'laptop'},status:201});
 await api(route,{key:null,headers:a,status:401});await api(route,{headers:{...a,'Sec-Fetch-Site':'cross-site'},status:403});await api(route,{headers:{...a,'Sec-Fetch-Site':'same-site'},status:403});await api(route,{headers:{'Sec-Fetch-Site':'same-origin'},status:400});await api(route,{headers:{'X-Studio-Browser-Session':token()},status:403});
 assert.deepEqual(await api(route,{headers:a}),{device:null});const ownA=await api(route,{headers:a,method:'POST',input:{rotate:false},status:201});assert.equal(ownA.device.scope,'companion');assert.equal(ownA.key.length,64);
 const stateA=await api(route,{headers:a});assert.equal(stateA.device.id,ownA.device.id);assert.ok(!('key' in stateA)&&!('browserScope' in stateA.device));assert.deepEqual(await api(route,{headers:b}),{device:null});
 await api(route,{headers:a,method:'POST',input:{rotate:false},status:409});await api(route,{headers:b,method:'POST',input:{rotate:true},status:409});await api(route,{headers:b,method:'POST',input:{deviceId:ownA.device.id},status:400});
 const ownB=await api(route,{key:workspace.key,headers:b,method:'POST',input:{rotate:false},status:201});assert.notEqual(ownA.key,ownB.key);assert.deepEqual(await api(route,{headers:b}),{device:null});
 await api(route,{key:workspace.key,headers:a,method:'DELETE'});assert.equal((await api(route,{headers:a})).device.id,ownA.device.id);
 for(const key of [ownA.key,ownB.key,existing.key]){assert.equal((await api('/browser-companion/status',{key,headers:ext})).ok,true);await api('/models',{key,status:403});await api('/agent-dialog',{key,status:403});await api(route,{key,headers:a,status:403})}
 const rotated=await api(route,{headers:a,method:'POST',input:{rotate:true},status:201});assert.notEqual(rotated.key,ownA.key);await api('/browser-companion/status',{key:ownA.key,headers:ext,status:401});assert.equal((await api('/browser-companion/status',{key:ownB.key,headers:ext})).ok,true);
 const registry=await fs.readFile(path.join(base,'data','devices.json'),'utf8');for(const key of [ownA.key,ownB.key,rotated.key,existing.key,owner,workspace.key])assert.ok(!registry.includes(key));
 const listed=await api('/devices');assert.ok(listed.devices.every(d=>!('key' in d)&&!('digest' in d)&&!('browserScope' in d)&&!('parentId' in d)));
 await api(route,{headers:a,method:'DELETE'});await api('/browser-companion/status',{key:rotated.key,headers:ext,status:401});
 await api('/devices/'+workspace.device.id,{method:'DELETE'});await api('/browser-companion/status',{key:ownB.key,headers:ext,status:401});assert.equal((await api('/browser-companion/status',{key:existing.key,headers:ext})).ok,true);
 const response=await fetch(url+'/v1'+route,{headers:{Authorization:'Bearer '+owner,...a}});assert.match(response.headers.get('cache-control'),/no-store/);
});

test('current-browser companion key panel with two isolated Chrome profiles', {timeout:150000,skip:!chrome},async t=>{
 const {base,url,owner,api,children}=await fixture(t);await api('/language',{method:'POST',input:{language:'ru'}});
 const workspace=await api('/devices',{method:'POST',input:{name:'Synthetic laptop',kind:'laptop'},status:201});
 const sockets=[];t.after(()=>{for(const socket of sockets)try{socket.close()}catch{}});
 async function launch(name,credential){
  const profile=path.join(base,name),child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{windowsHide:true,stdio:'ignore'});children.push(child);let port;for(let i=0;i<100;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(150)}assert.ok(port);
  const target=(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page'),ws=new WebSocket(target.webSocketDebuggerUrl);sockets.push(ws);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});let seq=0;const pending=new Map();ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const r=pending.get(x.id);pending.delete(x.id);x.error?r.reject(Error(x.error.message)):r.resolve(x.result)}});const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value};const until=async expression=>{for(let i=0;i<100;i++){if(await ev(expression))return;await wait(150)}throw Error('Timeout '+expression)};
  await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url});await until("document.readyState==='complete'&&window.StudioDevices");await ev("sessionStorage.setItem('localAIKey',"+JSON.stringify(credential)+");true");await send('Page.reload');await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')");await ev("go('devices');true");await until("document.querySelector('.sd-own-companion [data-action=create]')");return {send,ev,until}
 }
 const a=await launch('companion-owner',owner),b=await launch('companion-laptop',workspace.key),selector=x=>".sd-own-companion [data-action="+x+"]";
 const click=(page,x)=>page.ev("document.querySelector("+JSON.stringify(selector(x))+").click();true");
 const issued=async(page,shared)=>{await click(page,'create');await page.until("document.querySelector('.confirm-card .ghost')&&document.querySelector('.confirm-card h2').textContent.includes('общий диалог')");await page.ev("document.querySelector('.confirm-card "+(shared?'.danger':'.ghost')+"').click();true");await page.until("document.querySelector('.sd-own-companion [data-action=show]')");assert.equal(await page.ev("!!document.querySelector('.own-companion-reveal')"),false);await click(page,'show');await page.until("document.querySelector('.own-companion-reveal input')");const raw=await page.ev("document.querySelector('.own-companion-reveal input').value");assert.match(raw,/^[a-f0-9]{64}$/);assert.equal(await page.ev("JSON.stringify(localStorage).includes("+JSON.stringify(raw)+")"),false);const encrypted=await page.ev("(async()=>{const r=await new Promise((resolve,reject)=>{const a=indexedDB.open('studio-companion-vault-v1',1);a.onsuccess=()=>{const db=a.result,g=db.transaction('secrets').objectStore('secrets').getAll();g.onsuccess=()=>{db.close();resolve(g.result)};g.onerror=reject};a.onerror=reject});return r.length===1&&!r[0].key.extractable&&r[0].key.algorithm.name==='AES-GCM'&&r[0].ciphertext.byteLength===80&&r[0].iv.length===12})()");assert.equal(encrypted,true);await page.ev("document.querySelector('.own-companion-reveal .sd-actions button:last-child').click();true");await page.until("!document.querySelector('.own-companion-reveal')");return raw};
 const ka=await issued(a,false);assert.ok(await b.ev("!!document.querySelector('.sd-own-companion [data-action=create]')"));const kb=await issued(b,true);assert.notEqual(ka,kb);const statusA=await api('/browser-companion/status',{key:ka}),statusB=await api('/browser-companion/status',{key:kb});assert.equal(statusA.ok,true);assert.equal(statusB.ok,true);assert.equal(statusA.capabilities.sharedAgent,false,'declining opt-in issues only a restricted key');assert.equal(statusB.capabilities.sharedAgent,true,'explicit opt-in enables the shared dialog on this browser only');await api('/browser-companion/agent/dialog',{key:ka,status:403});assert.ok(Array.isArray((await api('/browser-companion/agent/dialog',{key:kb})).messages));
 await a.send('Page.reload');await a.until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')");await a.ev("go('devices');true");await a.until("document.querySelector('.sd-own-companion [data-action=show]')");await click(a,'show');await a.until("document.querySelector('.own-companion-reveal input')");assert.equal(await a.ev("document.querySelector('.own-companion-reveal input').value")===ka,true);await a.ev("document.querySelector('.own-companion-reveal').close();true");
 for(const [w,h] of [[1280,800],[390,844],[320,680]]){await b.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile:w<500,deviceScaleFactor:1});await wait(100);assert.ok(await b.ev("(()=>{const n=document.querySelector('.sd-own-companion'),r=n.getBoundingClientRect();return r.right<=innerWidth+1&&n.scrollWidth<=n.clientWidth+1})()"))}
 await click(b,'revoke');await b.until("document.querySelector('.confirm-card .danger')");await b.ev("document.querySelector('.confirm-card .danger').click();true");await b.until("document.querySelector('.sd-own-companion [data-action=create]')");await api('/browser-companion/status',{key:kb,status:401});assert.equal((await api('/browser-companion/status',{key:ka})).ok,true);
 for(const page of [a,b])await page.send('Browser.close').catch(()=>{});
});

test('real persistent browser sign-in, scope, cookie security, and device revocation',{timeout:90000},async t=>{
 const {base,url,owner,api}=await fixture(t),crypto=await import('node:crypto'),token=()=>crypto.randomBytes(32).toString('hex'),a=token(),b=token();
 const headers=cap=>({'X-Studio-Browser-Session':cap,'Sec-Fetch-Site':'same-origin',Origin:url});
 async function signIn(key,cap,remember=true){const response=await fetch(url+'/v1/auth/session',{method:'POST',headers:{...headers(cap),Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({remember})});assert.equal(response.status,200);const payload=await response.json();assert.equal(payload.authenticated,true);const raw=response.headers.get('set-cookie');assert.match(raw,/HttpOnly; Secure; SameSite=Strict/);assert.match(response.headers.get('cache-control'),/no-store/);if(remember)assert.match(raw,/Max-Age=7776000/);else assert.doesNotMatch(raw,/Max-Age/);return {cookie:raw.split(';')[0],role:payload.role}}
 const A=await signIn(owner,a);assert.equal(A.role,'owner');const ownHeaders={...headers(a),Cookie:A.cookie};assert.equal((await api('/devices',{key:null,headers:ownHeaders})).role,'owner');await api('/models',{key:null,headers:{...headers(b),Cookie:A.cookie},status:401});await api('/models',{key:null,headers:{Cookie:A.cookie},status:401});await api('/models',{key:token(),headers:ownHeaders,status:401});
 await api('/models',{key:null,headers:{...ownHeaders,Origin:'https://evil.invalid','Sec-Fetch-Site':'cross-site'},status:403});
 await api('/browser-companion/status',{key:null,headers:{Cookie:A.cookie},status:401});
 const grant=await api('/auth/vault-grant',{key:null,headers:ownHeaders,method:'POST',input:{}});assert.match(grant.grant,/^[a-f0-9]{64}$/);assert.equal(grant.expiresIn,30);await api('/models',{key:grant.grant,status:401});
 const workspace=await api('/devices',{method:'POST',input:{name:'Synthetic laptop',kind:'laptop'},status:201});
 const B=await signIn(workspace.key,b,false);assert.equal(B.role,'device');const childHeaders={...headers(b),Cookie:B.cookie};assert.equal((await api('/devices',{key:null,headers:childHeaders})).device.id,workspace.device.id);await api('/devices',{key:null,headers:childHeaders,method:'POST',input:{name:'escalation',kind:'desktop'},status:403});await api('/auth/vault-grant',{key:null,headers:childHeaders,method:'POST',input:{},status:403});
 const companion=await api('/devices',{method:'POST',input:{name:'Synthetic extension',kind:'browser-companion'},status:201});
 await api('/auth/session',{key:companion.key,headers:headers(a),method:'POST',input:{remember:true},status:403});
 const disk=await fs.readFile(path.join(base,'data','studio-browser-auth.json'),'utf8');for(const secret of [owner,workspace.key,A.cookie.split('=')[1],B.cookie.split('=')[1],a,b])assert.ok(!disk.includes(secret));
 await api('/devices/'+workspace.device.id,{method:'DELETE'});await api('/models',{key:null,headers:childHeaders,status:401});assert.equal((await api('/devices',{key:null,headers:ownHeaders})).role,'owner');
 await api('/auth/session',{key:null,headers:ownHeaders,method:'DELETE'});await api('/models',{key:null,headers:ownHeaders,status:401});assert.equal((await api('/models')).data.length>0,true,'CLI bearer still works');
});

test('remembered sign-in survives closing Chrome and restarting isolated Studio server',{timeout:150000,skip:!chrome},async t=>{
 const {base,url,owner,children,api}=await fixture(t),profile=path.join(base,'remembered-chrome');await api('/language',{method:'POST',input:{language:'ru'}});
 const sockets=[];t.after(()=>{for(const socket of sockets)try{socket.close()}catch{}});
 async function open(){
  const child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{windowsHide:true,stdio:'ignore'});children.push(child);let port,tab;for(let i=0;i<100;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);tab=(await (await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json()).find(x=>x.type==='page');if(tab)break}catch{}await wait(150)}assert.ok(tab);
  const ws=new WebSocket(tab.webSocketDebuggerUrl);sockets.push(ws);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});const pending=new Map();let seq=0;ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const r=pending.get(x.id);pending.delete(x.id);x.error?r.reject(Error(x.error.message)):r.resolve(x.result)}});const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value};const until=async expression=>{for(let i=0;i<100;i++){if(await ev(expression))return;await wait(150)}throw Error('Timeout '+expression)};
  await send('Page.enable');await send('Runtime.enable');await send('Network.enable');await send('Page.navigate',{url});await until("document.readyState==='complete'&&window.StudioDevices");
  const stop=async()=>{ws.send(JSON.stringify({id:900000,method:'Browser.close'}));await Promise.race([new Promise(r=>child.once('exit',r)),wait(5000)]);if(child.exitCode===null&&child.signalCode===null){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),wait(2500)])}};
  return {send,ev,until,stop}
 }
 let page=await open();await page.until("!document.querySelector('#login').classList.contains('hidden')");assert.equal(await page.ev("document.querySelector('#remember-login').checked"),true);
 for(const [w,h] of [[320,680],[390,844],[1280,800]]){await page.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile:w<500,deviceScaleFactor:1});await wait(100);assert.ok(await page.ev("(()=>{const n=document.querySelector('.studio-remember-login'),r=n.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&n.scrollWidth<=n.clientWidth+1})()"))}
 await page.ev("document.querySelector('#key').value="+JSON.stringify(owner)+";document.querySelector('#login-form').requestSubmit();true");await page.until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')");
 assert.equal(await page.ev("sessionStorage.getItem('localAIKey')"),null);assert.equal(await page.ev("document.cookie.includes('__Secure-studio_session')"),false);const cookie=(await page.send('Network.getAllCookies')).cookies.find(c=>c.name==='__Secure-studio_session');assert.ok(cookie?.httpOnly&&cookie.secure&&cookie.sameSite==='Strict'&&cookie.expires>Date.now()/1000);
 await page.stop();const server=children[0];server.kill();await new Promise(r=>server.once('exit',r));const replacement=spawn(process.execPath,[path.join(base,'app','server.mjs')],{cwd:base,windowsHide:true,stdio:'ignore'});children.push(replacement);let ready=false;for(let i=0;i<250;i++){try{if((await fetch(url+'/healthz')).ok){ready=true;break}}catch{}await wait(100)}assert.ok(ready);
 page=await open();await page.until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')");assert.equal(await page.ev("sessionStorage.getItem('localAIKey')"),null);assert.equal(await page.ev("document.querySelector('#key').value"),'');assert.equal(await page.ev("(async()=> (await api('/devices')).role)()"),'owner');
 await page.ev("go('devices');true");await page.until("document.querySelector('.sd-own-companion [data-action=create]')");await page.ev("document.querySelector('#logout').click();true");await page.until("document.querySelector('#login')&&!document.querySelector('#login').classList.contains('hidden')");assert.equal(await page.ev("sessionStorage.getItem('localAIKey')"),null);assert.equal((await page.send('Network.getAllCookies')).cookies.some(c=>c.name==='__Secure-studio_session'),false);
 await page.stop();page=await open();await page.until("document.querySelector('#login')&&!document.querySelector('#login').classList.contains('hidden')");assert.equal(await page.ev("document.querySelector('#shell').classList.contains('hidden')"),true);await page.stop();
});
