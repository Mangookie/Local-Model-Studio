import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import crypto from 'node:crypto';
const root=studioPath(new URL('../../',import.meta.url)),pub=path.join(root,'app/public'),preview=process.argv[2]||path.join(pub,'app.js');
const chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-media-recovery-test-')),profile=path.join(temp,'profile');
let customAvailable=true;const deletes=[];const kinds=['image','upscale','speech','ocr','transcription','video','interpolate'],jobs=[],accepts=[];
const catalog=kinds.map(k=>({id:'model-'+k,kind:k,label:'Model '+k,installed:true,available:true,tier:'Быстрый',size:'1 ГБ'}));catalog.push({id:'chat',kind:'chat',label:'Chat',installed:true,available:true,tier:'Быстрый'});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
const resultFor=(kind,id)=>['image','upscale'].includes(kind)?{file:id+'.png',seed:42,width:384,height:512,steps:20}:['speech','video','interpolate'].includes(kind)?{text:'fixture '+kind}:{text:'fixture '+kind};
function create(kind,input,state='queued',archived=false){const id=crypto.randomUUID(),j={id,kind,state,created:Date.now(),model:input.model||'model-'+kind,request:{prompt:input.prompt||'',sourceName:input.sourceName||'',clientRequestId:input.clientRequestId||'',source:input.source||'',language:input.language,speechEngine:input.speechEngine}};if(state==='done'){j.started=j.created;j.finished=j.created+100;j.result=resultFor(kind,id);j.resultAvailable=true;}if(archived)j.archived=true;jobs.unshift(j);return j}
for(const k of kinds)create(k,{prompt:'earlier '+k},'done',true);
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8'};
const routes={'/v1/images/generations':'image','/v1/images/edits':'image','/v1/images/upscale':'upscale','/v1/images/ocr':'ocr','/v1/audio/speech':'speech','/v1/audio/transcriptions':'transcription','/v1/video/generate':'video','/v1/video/enhance':'interpolate','/v1/assistant/jobs':'chat'};
const json=(res,x,status=200)=>{if(!res.destroyed){res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(x))}};
async function read(req){let s='';for await(const chunk of req)s+=chunk;return JSON.parse(s||'{}')}
const server=http.createServer(async(req,res)=>{
 try{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  if(pathname==='/v1/personas/voices')return json(res,{fast:[],natural:[],customAvailable,custom:customAvailable?[{id:'clone_0123456789abcdef0123456789abcdef',name:'Fixture custom voice',available:true}]:[]});
  if(pathname==='/v1/models')return json(res,{data:catalog});
  if(pathname==='/v1/system/status')return json(res,{ram:{used:1,total:16*1024**3},models:catalog.length,total:catalog.length,queue:0,running:false});
  if(pathname==='/v1/jobs'&&req.method==='GET')return json(res,jobs.map(j=>{const {result,...meta}=j;return meta}));
  if(pathname==='/v1/jobs/history/delete'&&req.method==='POST'){const input=await read(req);deletes.push(input);for(const id of input.ids){const index=jobs.findIndex(j=>j.id===id);if(index>=0){assert.ok(['done','error','cancelled'].includes(jobs[index].state));jobs.splice(index,1)}}return json(res,{removed:input.ids,deletedFiles:input.deleteOutputs?input.ids.length:0})}
  if(pathname.startsWith('/v1/jobs/')){const j=jobs.find(v=>v.id===pathname.split('/').pop());if(!j)return json(res,{error:'Not found'},404);if(req.method==='DELETE'){j.state='cancelled';j.finished=Date.now();return json(res,j)}return json(res,j)}
  if(pathname==='/v1/assistant/route')return json(res,{label:'Fixture router',reason:'Fixture route',task:'chat'});
  if(routes[pathname]){const input=await read(req);if(pathname==='/v1/assistant/jobs')input.source='assistant';const j=create(routes[pathname],input);if(input.source)j.selection={label:'Fixture router',reason:'Fixture route'};accepts.push({id:j.id,kind:j.kind,token:input.clientRequestId,safeMode:input.safeMode,width:input.width,height:input.height,seed:input.seed,negative:input.negative_prompt,language:input.language,speechEngine:input.speechEngine,voice:input.voice,prompt:input.prompt});if(input.prompt==='slow-ack')await wait(850);return json(res,j,202)}
  if(pathname.startsWith('/v1/files/')&&pathname.endsWith('.png')){res.writeHead(200,{'content-type':'image/png'});return res.end(png)}
  if(pathname.startsWith('/v1/'))return json(res,{});
  const file=pathname==='/'?'index.html':pathname.slice(1);if(file.includes('/')||file.includes('..'))return json(res,{},404);const data=await fs.readFile(file==='app.js'?preview:path.join(pub,file));res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});res.end(data)
 }catch(e){if(!res.headersSent)json(res,{error:String(e)},500);else res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/';
let child,ws;const pending=new Map(),errors=[];let seq=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text));return r.result.value}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(130)}throw Error('UI timeout: '+expression)}
async function reload(){await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')")}
async function go(kind){await evaluate("go("+JSON.stringify(kind)+");true");await until("document.querySelector('.task-resume-list')")}
async function setPrompt(value){await evaluate("(()=>{const e=document.querySelector('.creative-prompt');e.value="+JSON.stringify(value)+";e.dispatchEvent(new Event('input',{bubbles:true}));return true})()")}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}else if(x.method==='Runtime.exceptionThrown')errors.push(x.params.exceptionDetails.exception?.description||x.params.exceptionDetails.text)});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'");await evaluate("sessionStorage.setItem('localAIKey','fixture');true");await reload();
 await go('speech');await setPrompt('A local custom voice.');
 await until("document.querySelector('[aria-label=\"Свой голос\"]')?.options.length>1");
 await evaluate("(()=>{const e=document.querySelector('[aria-label=\"Режим озвучки\"]');e.value='custom';e.dispatchEvent(new Event('change'));return true})()");
 assert.ok(await evaluate("document.querySelector('.creative-run').disabled"));
 await evaluate("(()=>{const v=document.querySelector('[aria-label=\"Свой голос\"]'),l=document.querySelector('[aria-label=\"Язык озвучки\"]');v.value='clone_0123456789abcdef0123456789abcdef';v.dispatchEvent(new Event('change'));l.value='en';l.dispatchEvent(new Event('change'));return true})()");
 await until("!document.querySelector('.creative-run').disabled&&document.querySelector('.studio-media-marker-row').classList.contains('hidden')");
 for(const [w,mobile] of [[1440,false],[390,true],[320,true]]){await send('Emulation.setDeviceMetricsOverride',{width:w,height:820,mobile,deviceScaleFactor:1});for(const light of [false,true]){await evaluate("document.documentElement.classList.toggle('light',"+light+");true");await wait(150);assert.ok(await evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth<=2"),'speech layout '+w)}}
 await evaluate("document.querySelector('.creative-run').click();true");await until("mediaState('speech').selectedId&&document.querySelector('.creative-stage[data-state=working]')");
 assert.equal(accepts.length,1);const j=accepts[0];assert.equal(j.speechEngine,'custom');assert.equal(j.voice,'clone_0123456789abcdef0123456789abcdef');assert.equal(j.language,'en');assert.equal(j.prompt,'A local custom voice.');
 await evaluate("document.querySelector('.creative-stage-actions button.danger').click();true");await until("document.querySelector('.creative-state-badge').textContent==='Отменено'");
 await reload();await until("current==='speech'&&document.querySelector('[aria-label=\"Свой голос\"]')?.value==='clone_0123456789abcdef0123456789abcdef'");
 assert.ok(await evaluate("document.querySelector('[aria-label=\"Режим озвучки\"]').value==='custom'"));
 customAvailable=false;await reload();await until("current==='speech'&&document.querySelector('[aria-label=\"Свой голос\"]')?.options.length>1");assert.ok(await evaluate("document.querySelector('.creative-run').disabled"));
 assert.deepEqual(errors,[]);console.log('Standalone custom speech: exact voice/language/text, 6 layouts, restore on reload and unavailable guard passed.');
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
