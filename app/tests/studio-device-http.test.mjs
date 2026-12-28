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
 const mock=http.createServer((req,res)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({models:[],capabilities:[]}))});
 const mockPort=await listen(mock),guard=http.createServer(),port=await listen(guard);await close(guard);
 const url='http://127.0.0.1:'+port,children=[];
 t.after(async()=>{
  for(const child of children){if(child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}}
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
 const child=spawn(process.execPath,[serverFile],{cwd:base,windowsHide:true,stdio:'ignore'});children.push(child);
 let ready=false;for(let i=0;i<80;i++){try{ready=(await fetch(url+'/healthz')).ok;if(ready)break}catch{}await wait(100)}assert.ok(ready,'isolated production server starts');
 const owner=(await fs.readFile(path.join(base,'data','access-token.txt'),'utf8')).trim(),control=(await fs.readFile(path.join(base,'data','pc-control-key.txt'),'utf8')).trim();
 async function api(endpoint,{key=owner,method='GET',input,headers={},status=200}={}){
  const r=await fetch(url+'/v1'+endpoint,{method,headers:{...(key?{Authorization:'Bearer '+key}:{}),...(input===undefined?{}:{'Content-Type':'application/json'}),...headers},body:input===undefined?undefined:JSON.stringify(input),signal:AbortSignal.timeout(10000)});
  assert.equal(r.status,status,method+' '+endpoint);return r.json();
 }
 return {base,url,owner,control,api,children};
}
test('real HTTP authorization and revocation without changing host network', {timeout:30000},async t=>{
 const {base,url,owner,api,control}=await fixture(t);
 await api('/devices',{key:null,status:401});
 await api('/devices',{method:'POST',input:{name:'Device',kind:'phone'},headers:{Origin:'https://example.invalid','Sec-Fetch-Site':'cross-site'},status:403});
 await api('/devices',{method:'POST',input:{name:'Device',kind:'phone'},headers:{'X-Forwarded-Proto':'https'},status:403});
 const row=await api('/devices',{method:'POST',input:{name:'Device',kind:'phone'},status:201});
 const key=row.key,id=row.device.id;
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

