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
const kinds=['image','upscale','speech','ocr','transcription','video','interpolate'],jobs=[],accepts=[];
const catalog=kinds.map(k=>({id:'model-'+k,kind:k,label:'Model '+k,installed:true,available:true,tier:'Быстрый',size:'1 ГБ'}));catalog.push({id:'chat',kind:'chat',label:'Chat',installed:true,available:true,tier:'Быстрый'});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
const resultFor=(kind,id)=>['image','upscale'].includes(kind)?{file:id+'.png'}:['speech','video','interpolate'].includes(kind)?{text:'fixture '+kind}:{text:'fixture '+kind};
function create(kind,input,state='queued',archived=false){const id=crypto.randomUUID(),j={id,kind,state,created:Date.now(),model:input.model||'model-'+kind,request:{prompt:input.prompt||'',sourceName:input.sourceName||'',clientRequestId:input.clientRequestId||'',source:input.source||''}};if(state==='done'){j.started=j.created;j.finished=j.created+100;j.result=resultFor(kind,id);j.resultAvailable=true;}if(archived)j.archived=true;jobs.unshift(j);return j}
for(const k of kinds)create(k,{prompt:'earlier '+k},'done',true);
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8'};
const routes={'/v1/images/generations':'image','/v1/images/edits':'image','/v1/images/upscale':'upscale','/v1/images/ocr':'ocr','/v1/audio/speech':'speech','/v1/audio/transcriptions':'transcription','/v1/video/generate':'video','/v1/video/enhance':'interpolate','/v1/assistant/jobs':'chat','/v1/chat/completions':'chat'};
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
  if(routes[pathname]){const input=await read(req);if(pathname==='/v1/assistant/jobs')input.source='assistant';const j=create(routes[pathname],input);if(input.source)j.selection={label:'Fixture router',reason:'Fixture route'};accepts.push({id:j.id,kind:j.kind,token:input.clientRequestId,extension:input.extension,language:input.language,messages:input.messages,hasAudio:typeof input.file==="string"&&/^data:audio\/(webm|mp4|ogg);base64,[A-Za-z0-9+/=]+$/.test(input.file)});if(input.prompt==='slow-ack')await wait(850);return json(res,j,202)}
  if(pathname.startsWith('/v1/files/')&&pathname.endsWith('.png')){res.writeHead(200,{'content-type':'image/png'});return res.end(png)}
  if(pathname.startsWith('/v1/'))return json(res,{});
  const file=pathname==='/'?'index.html':pathname.slice(1);if(file.includes('/')||file.includes('..'))return json(res,{},404);const data=await fs.readFile(file==='app.js'?preview:path.join(pub,file));res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream','cache-control':'no-store','Permissions-Policy':'camera=(), microphone=(self), geolocation=(), payment=()'});res.end(data)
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
 child=spawn(chrome,['--headless=new','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}else if(x.method==='Runtime.exceptionThrown')errors.push(x.params.exceptionDetails.exception?.description||x.params.exceptionDetails.text)});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'");await evaluate("sessionStorage.setItem('localAIKey','fixture');true");await reload();



 await evaluate("go('chat');true");await until("!!document.querySelector('.chat-voice-trigger')");
 await evaluate("(()=>{const m=document.querySelector('.chat-work-mode');m.value='chat';m.dispatchEvent(new Event('change'));window.fakeMicCalls=0;window.fakeMicStreams=[];const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async opts=>{window.fakeMicCalls++;const s=await original(opts);window.fakeMicStreams.push(s);return s};return true})()");
 const vis=s=>evaluate("(()=>{const e=document.querySelector("+JSON.stringify(s)+");return !!e&&e.getBoundingClientRect().width>0&&getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility!=='hidden'})()");
 assert.equal(await evaluate("fakeMicCalls"),0);assert.equal(accepts.length,0);assert.equal(await vis('.voice-wave-button'),false);assert.ok(await vis('.chat-voice-trigger'));assert.equal(await evaluate("document.querySelectorAll('.chat-voice-trigger').length"),1);assert.equal(await vis('.send-button'),false);
 await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.value='Черновик';t.dispatchEvent(new Event('input',{bubbles:true}));return true})()");assert.ok(await vis('.send-button'));assert.ok(await vis('.chat-voice-trigger'));assert.equal(await vis('.voice-wave-button'),false);
 async function compactControls(width){
   await until("document.querySelector('.composer-input-fold').getBoundingClientRect().height<1&&getComputedStyle(document.querySelector('.composer-input-fold')).visibility==='hidden'");assert.equal(await vis('.chat-composer textarea'),false);assert.ok(await vis('.composer-plus')&&await vis('.chat-work-mode')&&await vis('.composer-safety-direct')&&await vis('.composer-collapse'));
   const geo=await evaluate("(()=>{const c=document.querySelector('.chat-composer').getBoundingClientRect(),a=[...document.querySelectorAll('.composer-plus,.chat-work-mode,.composer-safety-direct,.composer-collapse')].map(e=>{const r=e.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}});return {a,c:{left:c.left,right:c.right,top:c.top,bottom:c.bottom},overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth}})()");
   assert.ok(Math.abs(geo.a[2].h-geo.a[3].h)<=1&&geo.a.every(r=>r.x>=geo.c.left-1&&r.x+r.w<=geo.c.right+1)&&geo.overflow<=1,JSON.stringify(geo));
   assert.ok(geo.a.every((a,i)=>!geo.a.slice(i+1).some(b=>a.x<b.x+b.w-1&&a.x+a.w>b.x+1&&a.y<b.y+b.h-1&&a.y+a.h>b.y+1)),JSON.stringify(geo));
   await fs.writeFile(path.join(temp,'collapsed-composer-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 const fullHeight=await evaluate("document.querySelector('.composer-input-fold').getBoundingClientRect().height");
 await evaluate("document.querySelector('.composer-collapse').click();true");await wait(95);
 const during=await evaluate("document.querySelector('.composer-input-fold').getBoundingClientRect().height");assert.ok(during>0&&during<fullHeight,JSON.stringify({during,fullHeight}));
 await fs.writeFile(path.join(temp,'fold-in-motion.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));await compactControls(1280);
 await evaluate("document.querySelector('.composer-plus').click();true");await until("!document.querySelector('.composer-popover').classList.contains('hidden')");assert.equal(await vis('.composer-popover'),true);
 await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));true");assert.equal(await vis('.composer-popover'),false);
 await evaluate("(()=>{const m=document.querySelector('.chat-work-mode');m.value='quick';m.dispatchEvent(new Event('change',{bubbles:true}));return true})()");assert.equal(await evaluate("currentChat().chatMode"),'quick');assert.equal(await vis('.chat-composer textarea'),false);
 await evaluate("(()=>{const m=document.querySelector('.chat-work-mode');m.value='chat';m.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
 // Selecting a file from the collapsed UI reveals the draft automatically.
 await evaluate("(()=>{const f=document.querySelector('.chat-composer input[type=file]'),d=new DataTransfer();d.items.add(new File(['fixture'],'compact.txt',{type:'text/plain'}));f.files=d.files;f.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
 await until("!document.querySelector('.chat-composer').classList.contains('input-collapsed')&&document.querySelector('.chat-attachment-chip')");
 assert.equal(await evaluate("document.querySelector('.chat-composer textarea').value"),'Черновик');
 await evaluate("document.querySelector('.chat-attachment-chip button').click();true");assert.equal(await evaluate("document.querySelectorAll('.chat-attachment-chip').length"),0);
 await evaluate("document.querySelector('.composer-collapse').click();true");await compactControls(1280);await evaluate("document.querySelector('.composer-collapse').click();true");await wait(70);
 const opening=await evaluate("document.querySelector('.composer-input-fold').getBoundingClientRect().height");assert.ok(opening>0&&opening<fullHeight);
 // Reverse twice while the transition is in progress; the final state must be usable.
 await evaluate("document.querySelector('.composer-collapse').click();true");await wait(50);await evaluate("document.querySelector('.composer-collapse').click();true");
 await until("document.querySelector('.composer-input-fold').getBoundingClientRect().height>="+(fullHeight-1));assert.equal(await evaluate("document.querySelector('.chat-composer textarea').value"),'Черновик');
 await evaluate("document.querySelector('.composer-plus').click();true");await until("!document.querySelector('.composer-popover').classList.contains('hidden')");assert.equal(await evaluate("document.querySelectorAll('.composer-popover button').length"),6);await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));true");assert.equal(await vis('.composer-popover'),false);
 await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.value='';t.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 async function record(selector){await evaluate("document.querySelector("+JSON.stringify(selector)+").click();true");await until("document.querySelector('.chat-dictation-strip .voice-recorder').dataset.recording==='true'");await wait(800)}
 await record('.chat-voice-trigger');assert.equal(await vis('.chat-composer textarea'),false);await evaluate("document.querySelector('.dictation-pause').click();true");await until("document.querySelector('.chat-dictation-strip').dataset.paused==='true'");await evaluate("document.querySelector('.dictation-pause').click();true");await until("document.querySelector('.chat-dictation-strip').dataset.paused==='false'");await wait(350);await evaluate("document.querySelector('.dictation-cancel').click();true");assert.equal(accepts.length,0);assert.equal(await evaluate("fakeMicStreams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))"),true);
 await record('.chat-voice-trigger');await evaluate("document.querySelector('.dictation-done').click();true");for(let i=0;i<60&&!accepts.length;i++)await wait(100);assert.equal(accepts.length,1);assert.equal(accepts[0].kind,'transcription');assert.equal(accepts[0].language,'ru');assert.ok(accepts[0].hasAudio);let j=jobs.find(x=>x.id===accepts[0].id);j.state='done';j.result={text:'Привет, синтетическая проверка.'};
 await until("document.querySelector('.chat-composer textarea').value==='Привет, синтетическая проверка.'");assert.equal(accepts.length,1);assert.equal(await evaluate("currentChat().messages.length"),0);
 await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.value='';t.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 await record('.chat-voice-trigger');assert.ok(await vis('.dictation-done'));assert.ok(await vis('.dictation-send'));await evaluate("document.querySelector('.dictation-send').click();true");for(let i=0;i<60&&accepts.length<2;i++)await wait(100);assert.equal(accepts.length,2);j=jobs.find(x=>x.id===accepts[1].id);j.state='done';j.result={text:'Ответь на тест.'};
 for(let i=0;i<80&&accepts.length<3;i++)await wait(100);assert.equal(accepts.length,3);assert.equal(accepts[2].kind,'chat');assert.equal(accepts[2].messages.at(-1).content,'Ответь на тест.');j=jobs.find(x=>x.id===accepts[2].id);j.state='done';j.result={text:'Тестовый ответ.'};await until("currentChat().messages.at(-1)?.content==='Тестовый ответ.'");
 const sizes=[];for(const w of [390,320]){await send('Emulation.setDeviceMetricsOverride',{width:w,height:844,deviceScaleFactor:1,mobile:true});await wait(300);const layout=await evaluate(`(()=>{const e=document.querySelector('.chat-composer'),r=e.getBoundingClientRect();return {width:r.width,left:r.left,right:r.right,height:r.height,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,header:getComputedStyle(document.querySelector('main>header')).display}})()`);assert.ok(layout.overflow<=1&&layout.left>=0&&layout.right<=w+1&&layout.header==='none',JSON.stringify(layout));await fs.writeFile(path.join(temp,'compact-composer-'+w+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));await evaluate("document.querySelector('.composer-collapse').click();true");await compactControls(w);await evaluate("document.querySelector('.composer-collapse').click();true");await record('.chat-voice-trigger');const active=await evaluate(`(()=>{const r=document.querySelector('.chat-dictation-strip').getBoundingClientRect();return {left:r.left,right:r.right,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,cancel:document.querySelector('.dictation-cancel').getBoundingClientRect().width}})()`);assert.ok(active.overflow<=1&&active.left>=0&&active.right<=w+1&&active.cancel>=44,JSON.stringify(active));await fs.writeFile(path.join(temp,'inline-voice-'+w+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));await evaluate("document.querySelector('.dictation-cancel').click();true");sizes.push({w,layout,active})}
 await record('.chat-voice-trigger');await evaluate("go('home');true");assert.equal(await evaluate("fakeMicStreams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))"),true);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,language:'ru',noTransferBeforeClick:true,pauseResume:true,cancel:true,plusMenu:true,collapsePreservesDraft:true,singleMicrophone:true,insertOnly:true,chain:true,sizes,tracksReleased:true,errors,screenshots:temp}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
