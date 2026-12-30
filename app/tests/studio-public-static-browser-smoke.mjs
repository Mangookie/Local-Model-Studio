import {fileURLToPath as studioPath} from 'node:url';
// Real public login shell smoke: isolated Chrome profile, no account, key or private API calls.
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import assert from 'node:assert/strict';import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'),temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-static-public-')),profile=path.join(temp,'profile');
await fs.mkdir(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224'),{recursive:true});
const pending=new Map(),responses=new Map(),extras=new Map(),exceptions=[],requests=[];let seq=0,ws,child;
function send(method,params={}){return new Promise((resolve,reject)=>{let id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+r.exceptionDetails.text);return r.result.value;}
async function until(expression,timeout=16000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(150)}throw Error('UI timeout: '+expression)}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--disable-component-update','--no-first-run','--no-default-browser-check','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}assert.ok(port);
 const target=(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}else if(x.method==='Network.responseReceived'){const p=x.params;responses.set(p.requestId,p.response)}else if(x.method==='Network.responseReceivedExtraInfo'){extras.set(x.params.requestId,x.params.statusCode)}else if(x.method==='Network.requestWillBeSent'){requests.push(x.params.request.url)}else if(x.method==='Runtime.exceptionThrown'){exceptions.push(x.params.exceptionDetails.text)}});
 await send('Page.enable');await send('Runtime.enable');await send('Network.enable');
 const checks=[];
 for(const [name,url,width,height] of [['local','http://127.0.0.1:8787/',1440,900]]){
  responses.clear();extras.clear();requests.length=0;
  await send('Emulation.setDeviceMetricsOverride',{width,height,mobile:width<500,deviceScaleFactor:1});
  await send('Page.navigate',{url});await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'&&document.querySelector('#login')&&!document.querySelector('#login').classList.contains('hidden')&&document.querySelector('#shell').classList.contains('hidden')");
  await wait(350);
  const a=await evaluate("({ready:document.readyState,keyEmpty:document.querySelector('#key').value==='',shellHidden:document.querySelector('#shell').classList.contains('hidden'),visible:document.querySelector('#login-form').getBoundingClientRect().width>0,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,styles:document.styleSheets.length})");
  assert.ok(a.keyEmpty&&a.shellHidden&&a.visible&&a.overflow<=1&&a.styles>=5,JSON.stringify(a));
  for(const name of ['agent-dialog.js','agent-dialog.css','agent-dialog-media.js','agent-dialog-media.css','agent-call.js','agent-call.css','agent-task-style.js','agent-task-style.css','persona-creation.js','persona-creation.css']){
   const resource=[...responses.values()].find(r=>new URL(r.url).pathname==='/'+name);assert.ok(resource,name+' not requested');assert.equal(resource.status,200,name+' must be public');assert.match(resource.mimeType,name.endsWith('.css')?/^text\/css$/:/javascript/,name+' MIME mismatch');
  }
  assert.equal(await evaluate("typeof window.StudioAgentDialog==='object'&&typeof window.StudioAgentDialogMedia==='object'&&typeof window.StudioAgentCall==='object'&&typeof window.StudioAgentTaskStyle==='object'&&typeof window.StudioPersonaCreation==='object'"),true,'Agent modules failed to execute');
  const app=[...responses.values()].find(r=>new URL(r.url).pathname==='/app.js');assert.ok(app,'public JS response missing');
  const headers=Object.fromEntries(Object.entries(app.headers).map(([k,v])=>[k.toLowerCase(),v]));
  assert.match(headers['cache-control']||'',/private.*must-revalidate/);assert.ok(headers.etag);assert.match(headers['content-encoding']||'',/br|gzip/);
  const csp=headers['content-security-policy']||'';assert.match(csp,/default-src 'self'/);assert.equal(csp.includes('127.0.0.1:8788'),name==='local');
  const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224','iteration5-public-login-'+name+'.png'),Buffer.from(shot.data,'base64'));
  responses.clear();extras.clear();await send('Page.reload',{ignoreCache:false});await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'&&document.querySelector('#login')&&!document.querySelector('#login').classList.contains('hidden')");await wait(250);
  const conditional=[...responses.entries()].filter(([id,r])=>extras.get(id)===304).map(([id,r])=>new URL(r.url).pathname);
  const other=requests.filter(u=>u.startsWith('http')&&!u.startsWith(url));assert.deepEqual(other,[]);
  assert.ok(requests.every(u=>!u.includes('/v1/')||u.includes('/healthz')||u.endsWith('/v1/auth/session')),'Unexpected authenticated request');
  checks.push({name,width,height,styles:a.styles,overflow:a.overflow,encoding:headers['content-encoding'],revalidated:conditional.length,appRevalidated:conditional.includes('/app.js')});
 }
 assert.deepEqual(exceptions,[]);console.log(JSON.stringify({passed:true,publicOnly:true,checks,exceptions}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
