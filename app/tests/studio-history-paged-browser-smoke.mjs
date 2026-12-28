import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import crypto from 'node:crypto';
import {parseJobQuery,collectJobHistory} from '../job-history-query.mjs';
const root=studioPath(new URL('../../',import.meta.url)),pub=path.join(root,'app/public'),preview=process.argv[2]||path.join(pub,'app.js');
await fs.mkdir(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224'),{recursive:true});
const chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-history-paged-test-')),profile=path.join(temp,'profile');
const deletes=[];const kinds=['image','upscale','speech','ocr','transcription','video','interpolate'],jobs=[],accepts=[];
const catalog=kinds.map(k=>({id:'model-'+k,kind:k,label:'Model '+k,installed:true,available:true,tier:'Быстрый',size:'1 ГБ'}));catalog.push({id:'chat',kind:'chat',label:'Chat',installed:true,available:true,tier:'Быстрый'});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
const resultFor=(kind,id)=>['image','upscale'].includes(kind)?{file:id+'.png',seed:42,width:384,height:512,steps:20}:['speech','video','interpolate'].includes(kind)?{text:'fixture '+kind}:{text:'fixture '+kind};
function create(kind,input,state='queued',archived=false){const id=crypto.randomUUID(),j={id,kind,state,created:Date.now(),model:input.model||'model-'+kind,request:{prompt:input.prompt||'',sourceName:input.sourceName||'',clientRequestId:input.clientRequestId||'',source:input.source||''}};if(state==='done'){j.started=j.created;j.finished=j.created+100;j.result=resultFor(kind,id);j.resultAvailable=true;}if(archived)j.archived=true;jobs.unshift(j);return j}
const pictures=[],queries=[];for(let i=0;i<45;i++){const j=create('image',{prompt:'photo fixture '+String(i).padStart(2,'0'),clientRequestId:crypto.randomUUID()},'done',true);j.created=10000+i;j.finished=j.created+1;j.request.historyScope='workspace';pictures.push(j)}
for(let i=0;i<105;i++){const j=create('speech',{prompt:'speech fixture '+i},'done',true);j.created=20000+i;j.finished=j.created+1;j.request.historyScope='workspace';}
const old=pictures[0],newest=pictures.at(-1),active=create('image',{prompt:'active synthetic',clientRequestId:crypto.randomUUID()},'running');active.created=30000;active.request.historyScope='workspace';
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8'};
const routes={'/v1/images/generations':'image','/v1/images/edits':'image','/v1/images/upscale':'upscale','/v1/images/ocr':'ocr','/v1/audio/speech':'speech','/v1/audio/transcriptions':'transcription','/v1/video/generate':'video','/v1/video/enhance':'interpolate','/v1/assistant/jobs':'chat'};
const json=(res,x,status=200)=>{if(!res.destroyed){res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(x))}};
async function read(req){let s='';for await(const chunk of req)s+=chunk;return JSON.parse(s||'{}')}
const server=http.createServer(async(req,res)=>{
 try{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  if(pathname==='/v1/models')return json(res,{data:catalog});
  if(pathname==='/v1/system/status')return json(res,{ram:{used:1,total:16*1024**3},models:catalog.length,total:catalog.length,queue:0,running:false});
  if(pathname==='/v1/jobs'&&req.method==='GET'){const params=new URL(req.url,'http://127.0.0.1').searchParams;queries.push(Object.fromEntries(params));const query=parseJobQuery(params);return json(res,await collectJobHistory({query,current:jobs.map(({result,...meta})=>({...meta,resultAvailable:!!result})),archive:{list:async()=>[]},past:async()=>[]}))}
  if(pathname==='/v1/jobs/history/delete'&&req.method==='POST'){const input=await read(req);deletes.push(input);for(const id of input.ids){const index=jobs.findIndex(j=>j.id===id);if(index>=0){assert.ok(['done','error','cancelled'].includes(jobs[index].state));jobs.splice(index,1)}}return json(res,{removed:input.ids,deletedFiles:input.deleteOutputs?input.ids.length:0})}
  if(pathname.startsWith('/v1/jobs/')){const j=jobs.find(v=>v.id===pathname.split('/').pop());if(!j)return json(res,{error:'Not found'},404);if(req.method==='DELETE'){j.state='cancelled';j.finished=Date.now();return json(res,j)}if(new URL(req.url,'http://127.0.0.1').searchParams.get('summary')==='1'){const {result,...meta}=j;return json(res,{...meta,resultAvailable:!!result})}return json(res,j)}
  if(pathname==='/v1/assistant/route')return json(res,{label:'Fixture router',reason:'Fixture route',task:'chat'});
  if(routes[pathname]){const input=await read(req);if(pathname==='/v1/assistant/jobs')input.source='assistant';const j=create(routes[pathname],input);if(input.source)j.selection={label:'Fixture router',reason:'Fixture route'};accepts.push({id:j.id,kind:j.kind,token:input.clientRequestId,safeMode:input.safeMode,width:input.width,height:input.height,seed:input.seed,negative:input.negative_prompt});if(input.prompt==='slow-ack')await wait(850);return json(res,j,202)}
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

 // Media history is scoped before pagination. Newest unrelated speech must not hide any image.
 await go('image');await until("document.querySelectorAll('.task-resume-row').length===8&&document.querySelector('.task-history-pagination:not(.hidden)')");
 await evaluate("document.querySelectorAll('.task-resume-row button')[1].click();true");await until("document.querySelector('.creative-stage[data-state=done] img')");
 assert.equal(await evaluate("mediaState('image').selectedId"),newest.id);
 await evaluate("(()=>{const s=mediaState('image');s.refs.push({id:'"+active.id+"',kind:'image'});s.activeOwnId='"+active.id+"';saveMediaState();return true})()");
 await evaluate("[...document.querySelectorAll('.creative-panel.task-resume-bar button')].find(b=>b.textContent.includes('Показать страницу')).click();true");await until("document.querySelectorAll('.task-resume-row').length===20");
 const ids=async()=>await evaluate("[...document.querySelectorAll('.task-resume-row input')].map(e=>e.getAttribute('aria-label'))");const seen=new Set(await ids());
 const clickNext=()=>evaluate("document.querySelector('.task-history-pagination button:last-child').click();true");
 await until("!document.querySelector('.task-history-pagination button:last-child').disabled");await clickNext();await until("document.querySelector('.task-history-pagination span').textContent==='Страница 2'&&document.querySelectorAll('.task-resume-row').length===20&&document.querySelector('.task-resume-row')?.textContent.includes('photo fixture 25')");
 for(const a of await ids()){assert.ok(!seen.has(a));seen.add(a)}
 assert.equal(await evaluate("mediaState('image').selectedId"),newest.id);assert.ok(await evaluate("document.querySelector('.creative-run').disabled"));
 await until("!document.querySelector('.task-history-pagination button:last-child').disabled");await clickNext();await until("document.querySelectorAll('.task-resume-row').length===6");for(const a of await ids()){assert.ok(!seen.has(a));seen.add(a)}assert.equal(seen.size,46);
 assert.ok(await evaluate("document.querySelector('.task-history-pagination button:last-child').disabled"));
 // The selected result was removed in another client while we are on an older page.
 jobs.splice(jobs.findIndex(j=>j.id===newest.id),1);await until("document.querySelector('.creative-stage')?.textContent.includes('Запись удалена')",16000);
 assert.ok(await evaluate("!document.querySelector('.creative-stage img')"));
 // The active job was on another page; it must still block local repeat submission until terminal.
 active.state='cancelled';active.finished=Date.now();await until("!mediaState('image').activeOwnId",16000);
 await evaluate("(()=>{const s=mediaState('image');s.pendingToken='"+old.request.clientRequestId+"';s.submitting=false;saveMediaState();return true})()");await reload();await until("mediaState('image').selectedId==='"+old.id+"'&&document.querySelector('.creative-stage[data-state=done] img')");assert.ok(queries.some(q=>q.requestId===old.request.clientRequestId));assert.equal(accepts.length,0);
 // Overall history search must reach the oldest archive row without navigating every page.
 await evaluate("go('jobs');true");await until("document.querySelector('.task-queue-toolbar input')");await evaluate("(()=>{const q=document.querySelector('.task-queue-toolbar input');q.value='photo fixture 00';q.dispatchEvent(new Event('input',{bubbles:true}));return true})()");await until("document.querySelectorAll('.task-queue-card').length===1&&document.querySelector('.task-queue-card')?.textContent.includes('photo fixture 00')");
 assert.ok(queries.some(x=>x.q==='photo fixture 00'));
 await go('image');await until("document.querySelector('.task-history-pagination:not(.hidden)')");const screens=[];
 for(const [w,h,mobile] of [[1440,900,false],[768,900,true],[390,844,true],[320,680,true]]){await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await wait(250);const v=await evaluate("(()=>{const p=document.querySelector('.task-history-pagination'),r=p.getBoundingClientRect(),b=[...p.querySelectorAll('button')].map(x=>x.getBoundingClientRect());return {w:innerWidth,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,inside:b.every(x=>x.left>=r.left-1&&x.right<=r.right+1),minHeight:Math.min(...b.map(x=>x.height))}})()");assert.ok(v.overflow<=2&&v.inside&&v.minHeight>=(mobile&&w<760?44:32),JSON.stringify(v));screens.push(v);if(w===1440||w===390){await evaluate("document.querySelector('.task-history-pagination').scrollIntoView({block:'center',behavior:'instant'});true");await wait(300);const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224','iteration2-history-'+w+'.png'),Buffer.from(shot.data,'base64'))}}
 assert.deepEqual(errors,[]);console.log(JSON.stringify({scopedRows:seen.size,oldRequestRecovered:true,remoteDeletion:true,queuedGuard:true,globalSearch:true,layouts:screens,errors}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
