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
const kinds=['workflow','agent','image','upscale','speech','ocr','transcription','video','interpolate'],jobs=[],accepts=[];
const catalog=kinds.map(k=>({id:'model-'+k,kind:k,label:'Model '+k,installed:true,available:true,tier:'Быстрый',size:'1 ГБ'}));catalog.push({id:'chat',kind:'chat',label:'Chat',installed:true,available:true,supportsTools:true,tier:'Быстрый'});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
const resultFor=(kind,id)=>['image','upscale'].includes(kind)?{file:id+'.png'}:['speech','video','interpolate'].includes(kind)?{text:'fixture '+kind}:{text:'fixture '+kind};
function create(kind,input,state='queued',archived=false){const id=crypto.randomUUID(),j={id,kind,state,created:Date.now(),model:input.model||'model-'+kind,request:{...input,historyScope:input.historyScope||'workspace',prompt:input.prompt||'',sourceName:input.sourceName||'',clientRequestId:input.clientRequestId||'',source:input.source||''}};if(state==='done'){j.started=j.created;j.finished=j.created+100;j.result=resultFor(kind,id);j.resultAvailable=true;}if(archived)j.archived=true;jobs.unshift(j);return j}
for(const k of kinds)create(k,{prompt:'older '+k},'done',true);
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8'};
const routes={'/v1/workflow/jobs':'workflow','/v1/agent/jobs':'agent','/v1/images/generations':'image','/v1/images/edits':'image','/v1/images/upscale':'upscale','/v1/images/ocr':'ocr','/v1/audio/speech':'speech','/v1/audio/transcriptions':'transcription','/v1/video/generate':'video','/v1/video/enhance':'interpolate','/v1/assistant/jobs':'chat'};
const json=(res,x,status=200)=>{if(!res.destroyed){res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(x))}};
async function read(req){let s='';for await(const chunk of req)s+=chunk;return JSON.parse(s||'{}')}
const server=http.createServer(async(req,res)=>{
 try{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  if(pathname==='/v1/models')return json(res,{data:catalog});
  if(pathname==='/v1/system/status')return json(res,{ram:{used:1,total:16*1024**3},models:catalog.length,total:catalog.length,queue:0,running:false});
  if(pathname==='/v1/jobs'&&req.method==='GET')return json(res,jobs.map(j=>{const {result,...meta}=j;return meta}));
  if(pathname.startsWith('/v1/jobs/')){const j=jobs.find(v=>v.id===pathname.split('/').pop());if(!j)return json(res,{error:'Not found'},404);if(req.method==='DELETE'){j.state='cancelled';j.finished=Date.now();return json(res,j)}return json(res,j)}
  if(pathname==='/v1/assistant/route')return json(res,{label:'Fixture router',reason:'Fixture route',task:'chat'});
  if(routes[pathname]){const input=await read(req);if(pathname==='/v1/assistant/jobs')input.source='assistant';const j=create(routes[pathname],input);if(input.source)j.selection={label:'Fixture router',reason:'Fixture route'};accepts.push({id:j.id,kind:j.kind,token:input.clientRequestId});if(input.prompt==='slow-ack')await wait(850);return json(res,j,202)}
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
async function go(kind){await evaluate("go("+JSON.stringify(kind)+");true");await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')")}
async function setPrompt(value){await evaluate("(()=>{const e=document.querySelector('.creative-prompt');e.value="+JSON.stringify(value)+";e.dispatchEvent(new Event('input',{bubbles:true}));return true})()")}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}else if(x.method==='Runtime.exceptionThrown')errors.push(x.params.exceptionDetails.exception?.description||x.params.exceptionDetails.text)});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'");await evaluate("sessionStorage.setItem('localAIKey','fixture');true");await reload();

 await go('workflow');await until("typeof workflowState==='object'&&document.querySelector('.workflow-run')");
 await evaluate("(()=>{const q=document.querySelector('[aria-label=\"Задание аналитики\"]');q.value='slow-ack';q.dispatchEvent(new Event('input',{bubbles:true}));document.querySelectorAll('.workflow-tab')[1].click();document.querySelector('[data-priority=\"quality\"]').click();return true})()");
 await reload();await until("current==='workflow'&&workflowState.prompt==='slow-ack'&&workflowState.mode==='deep'&&workflowState.priority==='quality'");assert.equal(accepts.length,0);
 await evaluate("document.querySelector('.workflow-run').click();true");for(let i=0;i<30&&!accepts.length;i++)await wait(50);assert.equal(accepts.length,1);const wf=jobs.find(j=>j.id===accepts[0].id);assert.ok(wf.request?.clientRequestId);
 await reload();await until("current==='workflow'&&workflowState.jobId==='"+wf.id+"'&&workflowState.pending===true");assert.equal(accepts.length,1);
 wf.state='running';wf.started=Date.now();await wait(1400);wf.state='done';wf.finished=Date.now();wf.result={text:'Final workflow result',phase:'done',steps:[{id:'step-1',title:'Fixture stage',state:'done',result:{text:'Stage result'}}]};wf.resultAvailable=true;
 await until("workflowState.result?.text==='Final workflow result'&&document.querySelector('.workflow-answer').textContent.includes('Final workflow result')");
 await go('home');await go('workflow');await until("document.querySelector('.workflow-answer').textContent.includes('Final workflow result')");
 await reload();await until("current==='workflow'&&workflowState.result?.text==='Final workflow result'");assert.equal(accepts.length,1);
 await evaluate("document.querySelector('.task-resume-details').open=true;true");await until("Array.from(document.querySelectorAll('.task-resume-row')).some(r=>r.textContent.includes('older workflow'))");
 await evaluate("Array.from(document.querySelectorAll('.task-resume-row')).find(r=>r.textContent.includes('older workflow')).querySelector('button').click();true");await until("workflowState.result?.text==='fixture workflow'");assert.equal(await evaluate("workflowState.prompt"),'slow-ack');
 await go('agent');await evaluate("document.querySelector('.agent-dlg-task-toggle')?.click();true");await until("!document.querySelector('.agent-run').disabled||document.querySelector('[aria-label=\"Задание агента\"]')");
 await evaluate("(()=>{const q=document.querySelector('[aria-label=\"Задание агента\"]');q.value='agent retained prompt';q.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 await reload();await evaluate("document.querySelector('.agent-dlg-task-toggle')?.click();true");await until("current==='agent'&&agentState.prompt==='agent retained prompt'");
 await evaluate("document.querySelector('.agent-run').click();true");await until("agentState.jobId&&agentState.pending");const ag=jobs.find(j=>j.id===accepts.at(-1).id);assert.equal(accepts.length,2);
 await go('home');ag.state='done';ag.finished=Date.now();ag.result={text:'Agent finished answer',trace:[{tool:'fixture',status:'done',detail:'Verified fixture'}]};ag.resultAvailable=true;
 await go('agent');await evaluate("document.querySelector('.agent-dlg-task-toggle')?.click();true");await until("agentState.result?.text==='Agent finished answer'");assert.ok(await evaluate("document.querySelector('.agent-trace').textContent.includes('Verified fixture')"));
 await reload();await evaluate("document.querySelector('.agent-dlg-task-toggle')?.click();true");await until("current==='agent'&&agentState.result?.text==='Agent finished answer'");assert.equal(accepts.length,2);
 assert.equal(await evaluate("document.querySelector('[data-page=charts]')"),null);assert.ok(await evaluate("typeof StudioCharts.render==='function'"));
 await go('jobs');await until("document.querySelector('.task-queue-card')");await evaluate("(()=>{const q=document.querySelector('[aria-label=\"Поиск задач\"]');q.value='older workflow';q.dispatchEvent(new Event('input',{bubbles:true}));return true})()");await until("document.querySelectorAll('.task-queue-card').length===1");
 await evaluate("document.querySelector('.task-queue-card .task-resume-actions button:not(.hidden):not(.danger)').click();true");await until("document.querySelector('.task-queue-card .result').textContent.includes('fixture workflow')");
 const layouts=[];
 for(const width of [1440,1024,768,390,320]){await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<500});for(const page of ['workflow','agent','jobs','image','speech']){await evaluate("go("+JSON.stringify(page)+");true");await wait(110);const v=await evaluate("({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth})");assert.ok(v.scroll<=v.width+1,JSON.stringify({page,width,...v}));layouts.push({page,width})}}
 assert.ok(await evaluate("sessionStorage.setItem('localAIPage.v1',JSON.stringify({page:'charts'}));restoreNavigation();render();current==='chat'&&document.querySelector('#shell').dataset.page==='chat'"));
 assert.equal(accepts.length,2);assert.deepEqual(errors,[]);console.log(JSON.stringify({posts:accepts.length,layouts:layouts.length,workflowRecovered:true,agentRecovered:true,archivedResult:true,chartsRemoved:true,errors}));

}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
