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
const deletes=[];const kinds=['image','upscale','speech','ocr','transcription','video','interpolate'],jobs=[],accepts=[];
const catalog=kinds.map(k=>({id:'model-'+k,kind:k,label:'Model '+k,installed:true,available:true,tier:'Быстрый',size:'1 ГБ'}));catalog.push({id:'chat',kind:'chat',label:'Chat',installed:true,available:true,tier:'Быстрый'});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
const resultFor=(kind,id)=>['image','upscale'].includes(kind)?{file:id+'.png',seed:42,width:384,height:512,steps:20}:['speech','video','interpolate'].includes(kind)?{text:'fixture '+kind}:{text:'fixture '+kind};
function create(kind,input,state='queued',archived=false){const id=crypto.randomUUID(),j={id,kind,state,created:Date.now(),model:input.model||'model-'+kind,request:{prompt:input.prompt||'',sourceName:input.sourceName||'',clientRequestId:input.clientRequestId||'',source:input.source||''}};if(state==='done'){j.started=j.created;j.finished=j.created+100;j.result=resultFor(kind,id);j.resultAvailable=true;}if(archived)j.archived=true;jobs.unshift(j);return j}
for(const k of kinds)create(k,{prompt:'earlier '+k},'done',true);
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8'};
const routes={'/v1/images/generations':'image','/v1/images/edits':'image','/v1/images/upscale':'upscale','/v1/images/ocr':'ocr','/v1/audio/speech':'speech','/v1/audio/transcriptions':'transcription','/v1/video/generate':'video','/v1/video/enhance':'interpolate','/v1/assistant/jobs':'chat'};
const json=(res,x,status=200)=>{if(!res.destroyed){res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(x))}};
async function read(req){let s='';for await(const chunk of req)s+=chunk;return JSON.parse(s||'{}')}
const server=http.createServer(async(req,res)=>{
 try{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  if(pathname==='/v1/models')return json(res,{data:catalog});
  if(pathname==='/v1/system/status')return json(res,{ram:{used:1,total:16*1024**3},models:catalog.length,total:catalog.length,queue:0,running:false});
  if(pathname==='/v1/jobs'&&req.method==='GET')return json(res,jobs.map(j=>{const {result,...meta}=j;return meta}));
  if(pathname==='/v1/jobs/history/delete'&&req.method==='POST'){const input=await read(req);deletes.push(input);for(const id of input.ids){const index=jobs.findIndex(j=>j.id===id);if(index>=0){assert.ok(['done','error','cancelled'].includes(jobs[index].state));jobs.splice(index,1)}}return json(res,{removed:input.ids,deletedFiles:input.deleteOutputs?input.ids.length:0})}
  if(pathname.startsWith('/v1/jobs/')){const j=jobs.find(v=>v.id===pathname.split('/').pop());if(!j)return json(res,{error:'Not found'},404);if(req.method==='DELETE'){j.state='cancelled';j.finished=Date.now();return json(res,j)}return json(res,j)}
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
 await go('image');await until("document.querySelector('.creative-stage[data-state=done] img')");
 await setPrompt('new design draft');await evaluate("(()=>{const s=[...document.querySelectorAll('.creative-fields select')].find(x=>[...x.options].some(o=>o.value==='384x512'));s.value='384x512';s.dispatchEvent(new Event('change'));const advanced=document.querySelector('.creative-advanced');advanced.open=true;const seed=advanced.querySelector('input');seed.value='42';seed.dispatchEvent(new Event('input'));const negative=advanced.querySelector('textarea');negative.value='blur';negative.dispatchEvent(new Event('input'));return true})()");await evaluate("document.querySelector('.creative-run').click();true");await until("document.querySelector('.creative-stage[data-state=working]')&&mediaState('image').selectedId");
 const loading=await evaluate("(()=>{const h=document.querySelector('.creative-hero-icon'),p=document.querySelector('.creative-placeholder-icon'),icon=h.querySelector('svg'),r=h.getBoundingClientRect(),b=icon.getBoundingClientRect();return {halo:h.dataset.particleActive,points:p.querySelectorAll('.studio-particle-ring i').length,animation:getComputedStyle(p.querySelector('.studio-particle-ring')).animationName,inside:b.left>=r.left&&b.right<=r.right&&b.top>=r.top&&b.bottom<=r.bottom,disabled:[...document.querySelectorAll('.task-history-checkbox')].filter(c=>c.disabled).length}})()");
 assert.deepEqual(loading,{halo:'true',points:42,animation:'studioOrbitLoadA',inside:true,disabled:1});
 const heroLayouts=[];
 for(const [w,h,mobile] of [[1600,900,false],[1280,900,false],[768,900,false],[390,844,true],[320,680,true]]){
   await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await wait(250);
   const scene=await evaluate("(()=>{const hero=document.querySelector('.creative-hero'),box=hero.querySelector('.creative-hero-icon'),halo=box.querySelector('.studio-particle-halo'),svg=box.querySelector('svg'),copy=hero.querySelector('.creative-hero-copy');const h=hero.getBoundingClientRect(),b=box.getBoundingClientRect(),o=halo.getBoundingClientRect(),i=svg.getBoundingClientRect(),c=copy.getBoundingClientRect();return {size:o.width,height:o.height,within:o.left>=h.left-1&&o.right<=h.right+1&&o.top>=h.top-1&&o.bottom<=h.bottom+1,iconInside:i.left>=b.left&&i.right<=b.right&&i.top>=b.top&&i.bottom<=b.bottom,between:o.left>=c.right-2,margin:h.right-o.right,active:box.dataset.particleActive,scroll:document.documentElement.scrollWidth-document.documentElement.clientWidth,inner:innerWidth,client:document.documentElement.clientWidth,header:[...document.querySelectorAll('main>header,main>header .header-actions,main>header .status-chip,.creative-studio,.creative-columns,.creative-stage')].map(e=>[e.className||e.tagName,Math.round(e.getBoundingClientRect().right),Math.round(e.getBoundingClientRect().width)]),offenders:[...document.querySelectorAll('main *')].filter(e=>e.getClientRects().length&&e.getBoundingClientRect().right>document.documentElement.clientWidth+2).slice(0,20).map(e=>[e.tagName,e.className?.baseVal||String(e.className),Math.round(e.getBoundingClientRect().right)])}})()");
   assert.ok(scene.active==='true'&&scene.within&&scene.iconInside&&scene.between&&scene.margin>=3&&scene.size>=(mobile?78:135)&&scene.scroll<=2,JSON.stringify(scene));
   heroLayouts.push({w,...scene});if(w===1600||w===390){const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'hero-active-'+w+'.png'),Buffer.from(shot.data,'base64'))}
 }
 await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,mobile:false,deviceScaleFactor:1});
 console.log(JSON.stringify({heroLayouts,screenshots:temp}));
 assert.equal(accepts.at(-1)?.safeMode,true);assert.equal(accepts.at(-1)?.width,384);assert.equal(accepts.at(-1)?.height,512);assert.equal(accepts.at(-1)?.seed,42);assert.equal(accepts.at(-1)?.negative,'blur');
 const id=accepts.at(-1)?.id;assert.ok(id);assert.equal(accepts.filter(j=>j.kind==='image').length,1);
 await go('speech');await setPrompt('speech draft');await go('image');await until("document.querySelector('.creative-prompt').value==='new design draft'&&document.querySelector('.creative-run').disabled");
 const job=jobs.find(j=>j.id===id);job.state='running';job.started=job.created;
 await evaluate("window.__fixtureOrbit=document.querySelector('.creative-placeholder-icon');true");
 for(const [phase,label] of [['translation','Автоперевод'],['engine-start','Запуск медиа-движка'],['sampling','Генерация'],['encoding','Подготовка результата']]){job.mediaPhase=phase;await until("document.querySelector('.creative-state-badge').textContent.includes("+JSON.stringify(label)+")");assert.ok(await evaluate("window.__fixtureOrbit===document.querySelector('.creative-placeholder-icon')"))}
 delete job.mediaPhase;job.state='done';job.started=job.created;job.finished=Date.now();job.result=resultFor(job.kind,job.id);job.resultAvailable=true;
 await reload();await until("current==='image'&&document.querySelector('.creative-stage[data-state=done] img')&&mediaState('image').selectedId==='"+id+"'");
 assert.equal(await evaluate("document.querySelector('.creative-prompt').value"),'new design draft');assert.equal(await evaluate("document.querySelector('.creative-advanced input').value"),'42');assert.equal(await evaluate("document.querySelector('.creative-advanced textarea').value"),'blur');assert.ok(await evaluate("document.querySelector('.creative-render-meta').textContent.includes('Seed 42')"));assert.equal(accepts.filter(j=>j.kind==='image').length,1);
 // An archived result is fetched by ID, never reconstructed from a stale browser blob.
 await evaluate("Array.from(document.querySelectorAll('.task-resume-row')).find(r=>r.textContent.includes('earlier image')).querySelector('button').click();true");
 await until("document.querySelector('.creative-stage[data-state=done] img')&&mediaState('image').selectedId!=='"+id+"'");
 // A previously-selected unsent image must not silently become a text-only request after reload.
 const chooseFile="(()=>{const e=document.querySelector('.creative-edit-options input[type=file]'),d=new DataTransfer();d.items.add(new File(['fixture'], 'unsent-photo.png',{type:'image/png'}));e.files=d.files;e.dispatchEvent(new Event('change',{bubbles:true}));return true})()";
 await evaluate(chooseFile);await until("mediaState('image').sourceName==='unsent-photo.png'");await reload();
 await until("current==='image'&&document.querySelector('.creative-run').disabled&&!document.querySelector('.task-resume-source').classList.contains('hidden')");
 await evaluate("document.querySelector('.creative-run').click();true");assert.equal(accepts.filter(j=>j.kind==='image').length,1);
 await evaluate(chooseFile);await until("!document.querySelector('.creative-run').disabled");await reload();
 await until("document.querySelector('.creative-run').disabled");
 await evaluate("document.querySelector('.task-resume-source button').click();true");await until("!document.querySelector('.creative-run').disabled&&mediaState('image').sourceName===''");
 for(const k of kinds.filter(k=>k!=='image')){await go(k);await until("document.querySelector('.creative-stage[data-state=done] .creative-result-content')");if(k==='speech')assert.equal(await evaluate("document.querySelector('.creative-prompt').value"),'speech draft');if(['upscale'].includes(k))await until("document.querySelector('.creative-result img')")}
 // Reload while POST response is in flight: correlate durable clientRequestId without replaying.
 await go('speech');await setPrompt('slow-ack');await evaluate("document.querySelector('.creative-run').click();true");
 await until("mediaState('speech').pendingToken!==''");await reload();await until("current==='speech'&&!mediaState('speech').pendingToken&&mediaState('speech').selectedId&&document.querySelector('.creative-stage[data-state=working]')");
 const slow=accepts.find(j=>j.kind==='speech');assert.ok(slow);assert.equal(accepts.filter(j=>j.kind==='speech').length,1);assert.equal(await evaluate("mediaState('speech').selectedId"),slow.id);
 await evaluate("document.querySelector('.creative-stage-actions button.danger').click();true");await until("document.querySelector('.creative-state-badge').textContent==='Отменено'");assert.equal(jobs.find(j=>j.id===slow.id).state,'cancelled');
 // Home router also restores draft and result when returning from another screen.
 await go('home');await evaluate("(()=>{const p=document.querySelector('.routing-panel textarea');p.value='home quick task';p.dispatchEvent(new Event('input'));const e=document.querySelector('.routing-panel input[type=file]'),d=new DataTransfer();d.items.add(new File(['fixture'],'home-unsent.png',{type:'image/png'}));e.files=d.files;e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
 await until("mediaState('home').sourceName==='home-unsent.png'");await reload();
 await until("current==='home'&&Array.from(document.querySelectorAll('.routing-panel button')).find(x=>x.textContent.includes('Запустить')).disabled&&!document.querySelector('.task-resume-source').classList.contains('hidden')");
 await evaluate("Array.from(document.querySelectorAll('.routing-panel button')).find(x=>x.textContent.includes('Запустить')).click();true");assert.equal(accepts.filter(j=>j.kind==='chat').length,0);
 await evaluate("document.querySelector('.task-resume-source button').click();true");
 await until("!Array.from(document.querySelectorAll('.routing-panel button')).find(x=>x.textContent.includes('Запустить')).disabled&&mediaState('home').sourceName===''");
 await evaluate("(()=>{const p=document.querySelector('.routing-panel textarea');p.value='home quick task';p.dispatchEvent(new Event('input'));const b=[...document.querySelectorAll('.routing-panel button')].find(x=>x.textContent.includes('Запустить'));b.click();return true})()");
 await until("mediaState('home').selectedId");const home=accepts.find(j=>j.kind==='chat');assert.ok(home);await go('image');const h=jobs.find(j=>j.id===home.id);h.state='done';h.finished=Date.now();h.result={text:'home completed fixture'};h.resultAvailable=true;await go('home');
 await until("document.querySelector('.result-panel .result').textContent.includes('home completed fixture')");await reload();await until("current==='home'&&document.querySelector('.result-panel .result').textContent.includes('home completed fixture')");
 assert.equal(await evaluate("document.querySelector('.routing-panel textarea').value"),'home quick task');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await go('image');await until("document.querySelector('.creative-stage[data-state=done]')");assert.ok(await evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth<=2"));
 const archivedRestore=jobs.find(j=>j.request?.prompt==='earlier image');assert.ok(archivedRestore);archivedRestore.request.hasInput=true;archivedRestore.request.sourceName='fixture-source.png';archivedRestore.request.negativePrompt='test negative';archivedRestore.request.seed=42;
 await evaluate("go('chat');go('image');true");await until("Array.from(document.querySelectorAll('.task-resume-row')).some(r=>r.textContent.includes('earlier image'))");await evaluate("Array.from(document.querySelectorAll('.task-resume-row')).find(r=>r.textContent.includes('earlier image')).querySelector('button').click();true");await until("document.querySelector('.creative-stage[data-state=done]')");await setPrompt('unsent fixture draft');const submissionsBeforeRestore=accepts.length;
 await evaluate("document.querySelector('[aria-label=\"Восстановить запрос из истории\"]').click();true");await until("document.querySelector('.confirm-card')?.textContent.includes('Текущий черновик')");await evaluate("document.querySelector('.confirm-card .ghost').click();true");assert.equal(await evaluate("document.querySelector('.creative-prompt').value"),'unsent fixture draft');
 await evaluate("document.querySelector('[aria-label=\"Восстановить запрос из истории\"]').click();true");await until("document.querySelector('.confirm-card')");await evaluate("document.querySelector('.confirm-card .danger').click();true");await until("document.querySelector('.creative-prompt').value==='earlier image'&&mediaState('image').sourceName==='fixture-source.png'&&document.querySelector('.creative-run').disabled");assert.equal(accepts.length,submissionsBeforeRestore);assert.ok(await evaluate("document.querySelector('#safe-mode-button').getAttribute('aria-pressed')==='true'"));assert.equal(await evaluate("document.querySelector('.creative-advanced textarea').value"),'test negative');
 await evaluate("document.querySelector('.task-resume-source button').click();true");await until("mediaState('image').sourceName===''");
 await evaluate("window.__deletedCopies=[];window.showDirectoryPicker=async()=>({name:'Test Downloads',getFileHandle:async name=>{if(name==='"+id+".png')return {name};throw new DOMException('missing','NotFoundError')},removeEntry:async(name,options)=>{window.__deletedCopies.push({name,recursive:options.recursive})}});go('chat');go('image');true");
 await until("document.querySelectorAll('.task-history-checkbox').length===2");
 await evaluate("[...document.querySelectorAll('.task-history-checkbox')].find(c=>c.getAttribute('aria-label').includes('"+id.slice(0,8)+"')).click();[...document.querySelectorAll('.task-history-selection button')].find(b=>b.textContent.includes('скачанные копии')).click();true");
 await until("document.querySelector('.confirm-card').textContent.includes('Test Downloads')");await evaluate("document.querySelector('.confirm-card .danger').click();true");await until("window.__deletedCopies.length===1");
 assert.deepEqual(await evaluate('window.__deletedCopies'),[{name:id+'.png',recursive:false}]);assert.equal(deletes.length,0);
 await evaluate("[...document.querySelectorAll('.task-history-selection button')].find(b=>b.textContent.includes('Снять выбор')).click();true");
 assert.ok(await evaluate("document.querySelector('#safe-mode-button').getAttribute('aria-pressed')==='true'"));
 await evaluate("document.querySelector('.task-history-checkbox').click();[...document.querySelectorAll('.task-history-selection button')].find(b=>b.textContent.includes('Из истории (')).click();true");
 await until("document.querySelector('.confirm-card')");await evaluate("document.querySelector('.confirm-card .ghost').click();true");assert.equal(deletes.length,0);
 await evaluate("[...document.querySelectorAll('.task-history-selection button')].find(b=>b.textContent.includes('Выбрать все')).click();[...document.querySelectorAll('.task-history-selection button')].find(b=>b.textContent.includes('С Studio и из истории')).click();true");
 await until("document.querySelector('.confirm-card').textContent.includes('безвозвратно')");await evaluate("document.querySelector('.confirm-card .danger').click();true");await until("document.querySelector('.task-resume-empty')");
 assert.equal(deletes.length,1);assert.equal(deletes[0].ids.length,2);assert.equal(deletes[0].device,'host');assert.equal(deletes[0].deleteOutputs,true);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({kinds,submissions:accepts.length,restored:true,reloadDuringAck:true,home:true,sourceGuard:true,restoreRequest:true,mobile:true,errors}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
