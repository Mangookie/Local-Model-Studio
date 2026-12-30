// Synthetic foreground companion tests: fake devices and local job receipts only.
// No actual microphone/camera access, model inference, credentials or user files.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const chrome=process.env.STUDIO_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-companion-panel-smoke-')),profile=path.join(temp,'profile');
const intent=(await fs.readFile(path.join(publicDir,'app.js'),'utf8')).split('/* BEGIN CHAT INTENT */')[1].split('/* END CHAT INTENT */')[0];
const html='<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/agent-companion-panel.css"><style>body{margin:0;background:#211c19;color:#f8eadd;font:14px system-ui;--text:#f8eadd;--panel:#302720;--muted:#c0aa98;--accent:#dda78d;--border:#5a483e}button,textarea,select,input{font:inherit;border:1px solid #5a483e;border-radius:8px;background:#302720;color:#f8eadd}#anchor{position:fixed;right:15px;bottom:15px;width:50px;height:50px}.ghost{padding:7px}.companion-panel-send{background:#dda78d;color:#211c19}</style></head><body><button id="anchor">Chat</button><script src="/intent.js"></script><script src="/studio-audio-player.js"></script><script src="/agent-companion-panel.js"></script></body></html>';
const server=createServer(async(req,res)=>{const p=new URL(req.url,'http://127.0.0.1').pathname;if(p==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html)}if(p==='/intent.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});return res.end(intent)}if(!['/agent-companion-panel.js','/agent-companion-panel.css','/studio-audio-player.js'].includes(p)){res.writeHead(404);return res.end()}res.writeHead(200,{'Content-Type':p.endsWith('.js')?'text/javascript; charset=utf-8':'text/css'});res.end(await fs.readFile(path.join(publicDir,p.slice(1))))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let child,ws,sequence=0,checks=0;const pending=new Map(),errors=[];
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text));return r.result.value;}
async function until(expression,timeout=10000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
function check(condition,label){assert.ok(condition,label);checks++}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}if(x.method==='Runtime.exceptionThrown')errors.push(x.params.exceptionDetails.text)});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 await until("typeof window.StudioCompanionInteraction==='object'");
 await evaluate("("+(function(){
   const fixture={posts:[],deletes:[],permissions:[],streams:[],events:[],unavailable:false,studioBusy:false,replyText:'Синтетический ответ',hold:false,late:false,lateResolve:null,timers:[]};window.fixture=fixture;
   // Replace device access before the panel is created. Video comes only from a
   // locally drawn canvas; audio is an inert fake stream and recorder.
   function fakeStream(c){
    if(c.video){const canvas=document.createElement('canvas');canvas.width=320;canvas.height=240;const ctx=canvas.getContext('2d');ctx.fillStyle='#ddaa77';ctx.fillRect(0,0,320,240);ctx.fillStyle='#325f85';ctx.fillRect(30,40,120,100);const stream=canvas.captureStream(10);fixture.streams.push({kind:'video',stream,tracks:stream.getTracks()});return stream;}
    const track={readyState:'live',stop(){this.readyState='ended'},addEventListener(){}};const stream={getTracks:()=>[track]};fixture.streams.push({kind:'audio',stream,tracks:[track]});return stream;
   }
   Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia(c){fixture.permissions.push(c);if(fixture.late)return new Promise(r=>{fixture.lateResolve=()=>r(fakeStream(c))});return Promise.resolve(fakeStream(c))}}});
   window.MediaRecorder=class{static isTypeSupported(){return true}constructor(_,o){this.mimeType=o?.mimeType||'audio/webm';this.state='inactive'}start(){this.state='recording'}stop(){this.state='inactive';queueMicrotask(()=>{this.ondataavailable?.({data:new Blob(['mock-audio'],{type:this.mimeType})});this.onstop?.()})}};
   const originalTimeout=window.setTimeout,originalClear=window.clearTimeout;window.setTimeout=(fn,ms,...a)=>{const id=originalTimeout(fn,ms,...a);if(ms===60000)fixture.timers.push({id,ms,cleared:false});return id};window.clearTimeout=id=>{for(const t of fixture.timers)if(t.id===id)t.cleared=true;originalClear(id)};
   const models=()=>[{id:'gemma4:e2b-it-q4_K_M',label:'Gemma E2B',kind:'chat',installed:true,resource:{available:true},capabilities:['vision','tools'],visionResource:{available:!fixture.unavailable,reason:fixture.unavailable?'Need 9 GiB RAM':''}},{id:'qwen3.5:4b',label:'Qwen 4B',kind:'chat',installed:true,resource:{available:true},capabilities:['vision','tools'],visionResource:{available:true}}];
   let serial=0;
   const api=async(route,o={})=>{
    if(route==='/models')return {data:models()};
    if(route==='/system/status')return {running:fixture.studioBusy,queue:0};
    if(route==='/speech/voices')return {groups:[{label:'Fixture',voices:[{id:'baya',label:'Бая'}]}]};
    if(o.method==='DELETE'){fixture.deletes.push(route);return {state:'cancelled'}}
    if(o.method==='POST'){
      const input=JSON.parse(o.body||'{}'),id='a0000000-0000-4000-8000-'+String(++serial).padStart(12,'0');fixture.posts.push({route,input,id});
      if(fixture.hold)return {id,state:'queued',kind:'chat'};
      if(route==='/audio/transcriptions')return {id,state:'done',kind:'transcription',result:{text:'Проверочная реплика'}};
      if(route==='/audio/speech')return {id,state:'done',kind:'speech',result:{file:'11111111-1111-4111-8111-111111111111.wav',speech:{voice:'Fixture Windows'}}};
      return {id,state:'done',kind:route.includes('workflow')?'workflow':'chat',model:input.model||'fixture',result:{text:fixture.replyText}};
    }
    if(route.startsWith('/jobs/'))return {id:route.split('/').pop(),state:'running',kind:'chat'};throw Error('Unexpected fixture route '+route);
   };
   const pcm=new Uint8Array(44+16000*2);const dv=new DataView(pcm.buffer);for(const [offset,name] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])for(let i=0;i<name.length;i++)pcm[offset+i]=name.charCodeAt(i);dv.setUint32(4,pcm.length-8,true);dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,1,true);dv.setUint32(24,16000,true);dv.setUint32(28,32000,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);dv.setUint32(40,pcm.length-44,true);
   const raw=async()=>new Response(pcm,{headers:{'Content-Type':'audio/wav'}});
   window.panel=StudioCompanionInteraction.create({anchor:document.querySelector('#anchor'),context:{api,raw,setAction:s=>fixture.events.push(s),go:()=>{} }});document.querySelector('#anchor').onclick=panel.toggle;panel.open();
 }).toString()+")()");
 await until("document.querySelector('.companion-panel-select').options.length===3");
 check(await evaluate("fixture.permissions.length===0&&fixture.posts.length===0&&panel.isOpen()"),'opening did not activate sensors or submit a job');
 const fit=()=>evaluate("(()=>{const r=panel.root.getBoundingClientRect();return {left:r.left>=0,top:r.top>=0,right:r.right<=innerWidth+1,bottom:r.bottom<=innerHeight+1,overflow:panel.root.scrollWidth-panel.root.clientWidth}})()");
 for(const [w,h,mobile] of [[1280,800,false],[390,844,true],[320,568,true]]){await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await wait(150);const f=await fit();check(f.left&&f.top&&f.right&&f.bottom&&f.overflow<=1,'panel within viewport '+JSON.stringify(f));const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'panel-'+w+'.png'),Buffer.from(shot.data,'base64'))}
 await send('Emulation.clearDeviceMetricsOverride');
 const click=label=>evaluate("(()=>{const b=[...panel.root.querySelectorAll('button')].find(x=>x.textContent==="+JSON.stringify(label)+");if(!b)throw Error('missing button');b.click();return true})()");
 const sendText=text=>evaluate("(()=>{const q=panel.root.querySelector('textarea');q.value="+JSON.stringify(text)+";q.dispatchEvent(new Event('input',{bubbles:true}));panel.root.querySelector('.companion-panel-send').click();return true})()");
 await sendText('Привет!');await until("fixture.posts.length===1&&!panel.root.querySelector('.companion-panel-send').disabled||fixture.posts.length===1&&panel.root.querySelectorAll('.companion-message-assistant').length===1");
 check(await evaluate("fixture.posts[0].route==='/chat/completions'&&fixture.posts[0].input.messages.at(-1).content==='Привет!'"),'ordinary local chat');
 await click('Агент');await sendText('Проверь задачу');await until("fixture.posts.length===2&&panel.root.querySelectorAll('.companion-message-assistant').length===2");
 check(await evaluate("fixture.posts[1].route==='/agent/jobs'&&fixture.posts[1].input.webEnabled===false"),'explicit offline agent');
 await click('Агент');await sendText('Создай ролик 6 секунд с озвучкой голосом Бая.');await until("fixture.posts.length===3&&panel.root.querySelectorAll('.companion-message-assistant').length===3");
 check(await evaluate("fixture.posts[2].route==='/workflow/jobs'&&fixture.posts[2].input.mode==='deep'"),'natural narrated film routed locally');
 await click('Камера');await until("panel.root.querySelector('.companion-camera-preview').videoWidth>0");
 check(await evaluate("fixture.permissions.length===1&&fixture.permissions[0].audio===false&&fixture.posts.length===3&&panel.root.dataset.camera==='true'"),'explicit preview without upload');
 await click('Снимок');await until("!panel.root.querySelector('.companion-attachment').hidden&&panel.root.dataset.camera==='false'");
 check(await evaluate("fixture.posts.length===3&&fixture.streams[0].tracks.every(t=>t.readyState==='ended')"),'snapshot local only, camera stops');
 await sendText('Что на снимке?');await until("fixture.posts.length===4&&panel.root.querySelectorAll('.companion-message-assistant').length===4");
 check(await evaluate("fixture.posts[3].route==='/chat/completions'&&fixture.posts[3].input.requireVision===true&&fixture.posts[3].input.model==='gemma4:e2b-it-q4_K_M'&&fixture.posts[3].input.messages.at(-1).images.length===1"),'verified Gemma vision chosen');
 await evaluate("fixture.unavailable=true;panel.close();panel.open();true");await until("Array.from(panel.root.querySelector('.companion-panel-select').options).some(o=>o.textContent.includes('зрение недоступно'))");
 await click('Камера');await until("panel.root.querySelector('.companion-camera-preview').videoWidth>0");await click('Снимок');await until("!panel.root.querySelector('.companion-attachment').hidden");await sendText('Что видно?');await until("fixture.posts.length===5&&panel.root.querySelectorAll('.companion-message-assistant').length===5");
 check(await evaluate("fixture.posts[4].input.model==='qwen3.5:4b'&&panel.root.querySelector('.companion-message-assistant:last-child small').textContent==='qwen3.5:4b'"),'Qwen used and identified when Gemma lacks RAM');
 // Explicitly selected unavailable vision model must fail, not silently switch.
 await evaluate("(()=>{const s=panel.root.querySelector('.companion-panel-select');s.value='gemma4:e2b-it-q4_K_M';s.dispatchEvent(new Event('change'));return true})()");
 await click('Камера');await until("panel.root.querySelector('.companion-camera-preview').videoWidth>0");await click('Снимок');await until("!panel.root.querySelector('.companion-attachment').hidden");await sendText('Проверь снимок');await until("panel.root.querySelector('.companion-panel-status').textContent.includes('Need 9 GiB RAM')");
 check(await evaluate("fixture.posts.length===5&&!panel.root.querySelector('.companion-attachment').hidden"),'explicit unavailable Gemma blocks send and retains source');
 await evaluate("(()=>{const s=panel.root.querySelector('.companion-panel-select');s.value='auto';s.dispatchEvent(new Event('change'));panel.root.querySelector('.companion-attachment-remove').click();return true})()");
 await click('Камера');await until("panel.root.querySelector('.companion-camera-preview').videoWidth>0");
 await evaluate("fixture.studioBusy=true;true");await click('Наблюдать');await until("fixture.timers.some(t=>t.ms===60000&&!t.cleared)");
 check(await evaluate("fixture.posts.length===5"),'observation does not submit while another job is running');
 await click('Остановить наблюдение');await evaluate("fixture.studioBusy=false;true");
 await click('Наблюдать');await until("fixture.posts.length===6&&fixture.timers.some(t=>t.ms===60000&&!t.cleared)");
 check(await evaluate("panel.root.dataset.observing==='true'&&fixture.posts[5].input.requireVision===true&&fixture.posts[5].input.historyScope==='chat'"),'explicit foreground observation, one frame and 60s post-completion timer');
 await click('Остановить наблюдение');check(await evaluate("panel.root.dataset.observing==='false'&&fixture.timers.every(t=>t.cleared)&&fixture.posts.length===6"),'observation timer cancelled');
 await click('Выключить камеру');await click('Голос');await until("panel.root.dataset.recording==='true'");check(await evaluate("fixture.permissions.at(-1).video===false&&fixture.posts.length===6"),'explicit microphone, no upload during recording');
 await click('Завершить запись');await until("fixture.posts.length===7&&panel.root.querySelector('textarea').value.includes('Проверочная реплика')");
 check(await evaluate("fixture.posts[6].route==='/audio/transcriptions'&&fixture.posts[6].input.ephemeralInput===true&&fixture.posts[6].input.historyScope==='chat'&&fixture.streams.at(-1).tracks.every(t=>t.readyState==='ended')"),'ephemeral ASR and review draft');
 await evaluate("(()=>{panel.root.querySelector('textarea').value='';panel.root.querySelector('textarea').dispatchEvent(new Event('input'));const s=panel.root.querySelectorAll('.companion-panel-select')[1];s.value='en';s.dispatchEvent(new Event('change'));fixture.replyText='Синтетический ответ (voice: en_117) (baya)';return true})()");let permissions=await evaluate("fixture.permissions.length");
 await click('Разговор');check(await evaluate("fixture.permissions.length==="+permissions+"&&panel.root.dataset.call==='true'"),'call activation does not start microphone');
 await click('Записать реплику');await until("panel.root.dataset.recording==='true'");await click('Завершить запись');await until("fixture.posts.length===10&&!!panel.root.querySelector('.companion-reply-audio')");
 check(await evaluate("fixture.posts[7].route==='/audio/transcriptions'&&fixture.posts[8].route==='/chat/completions'&&fixture.posts[9].route==='/audio/speech'&&fixture.posts[9].input.speechEngine==='fast'&&fixture.posts[9].input.language==='auto'&&!fixture.posts[9].input.prompt.includes('(voice:')&&!fixture.posts[9].input.prompt.includes('(baya)')&&fixture.posts[7].input.language==='en'"),'turn-based ASR, reply, Windows TTS sequence');
 await click('Завершить разговор');await evaluate("panel.close();panel.open();true");
 check(await evaluate("JSON.parse(localStorage.getItem('studioAgentCompanionSettings.v1')).language==='en'&&!!panel.root.querySelector('.companion-result-file button:not([hidden])')&&fixture.posts.length===10"),'safe prefs persisted and reply audio remains lazy artifact after reopen');
 await evaluate("panel.root.querySelector('.companion-result-file button:not([hidden])').click();true");await until("!!panel.root.querySelector('.companion-reply-audio')");
 await click('Камера');await until("panel.root.querySelector('.companion-camera-preview').videoWidth>0");await evaluate("Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));true");
 check(await evaluate("panel.root.dataset.camera==='false'&&fixture.streams.at(-1).tracks.every(t=>t.readyState==='ended')"),'visibility change stops camera');await evaluate("delete document.hidden;true");
 await evaluate("fixture.late=true;fixture.lateResolve=null;true");await click('Камера');await until("typeof fixture.lateResolve==='function'");await evaluate("window.dispatchEvent(new Event('blur'));fixture.lateResolve();true");await until("panel.root.dataset.camera==='true'");
 check(await evaluate("fixture.streams.at(-1).tracks.some(t=>t.readyState==='live')"),'permission-dialog focus loss does not defeat valid grant');
 await click('Выключить камеру');await evaluate("fixture.lateResolve=null;true");await click('Камера');await until("typeof fixture.lateResolve==='function'");await evaluate("panel.close();fixture.lateResolve();true");await until("fixture.streams.at(-1).tracks.every(t=>t.readyState==='ended')");
 check(await evaluate("!panel.isOpen()&&panel.root.dataset.camera==='false'"),'late permission result stopped after close');
 await evaluate("fixture.late=false;fixture.hold=true;panel.open();true");await until("panel.isOpen()");await sendText('Тест отмены');await until("fixture.posts.length===11");await evaluate("panel.close();true");await until("fixture.deletes.length===1");
 check(await evaluate("fixture.deletes[0]==='/jobs/'+fixture.posts[10].id&&fixture.posts.length===11"),'exact pending job cancelled without retry');
 await evaluate("panel.dispose();true");check(await evaluate("!document.querySelector('.agent-companion-panel')"),'panel disposed');check(errors.length===0,'no uncaught exceptions '+JSON.stringify(errors));
 console.log(JSON.stringify({passed:true,checks,fixture:'synthetic only',screenshots:temp}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}

