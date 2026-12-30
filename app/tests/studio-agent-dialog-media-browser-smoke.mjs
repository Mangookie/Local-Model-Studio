// Foreground capture smoke test. All media devices, ASR jobs and transcripts are synthetic.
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
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-agent-dialog-media-smoke-')),profile=path.join(temp,'profile');
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/agent-dialog-media.css"><style>body{margin:0;background:#211c19;color:#f8eadd;font:14px system-ui;--text:#f8eadd;--panel:#302720;--muted:#c0aa98;--accent:#dda78d;--border:#5a483e}button{font:inherit}</style></head><body><main id="host"></main><script src="/agent-dialog-media.js"></script></body></html>';
const server=createServer(async(req,res)=>{const p=new URL(req.url,'http://127.0.0.1').pathname;if(p==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html)}if(!['/agent-dialog-media.js','/agent-dialog-media.css'].includes(p)){res.writeHead(404);return res.end()}res.writeHead(200,{'Content-Type':p.endsWith('.js')?'text/javascript; charset=utf-8':'text/css'});res.end(await fs.readFile(path.join(publicDir,p.slice(1))))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let child,ws,sequence=0,checks=0;const pending=new Map(),errors=[];
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text));return r.result.value;}
async function until(expression,timeout=10000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
function check(condition,label){assert.ok(condition,label);checks++;console.log('PASS '+label)}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}if(x.method==='Runtime.exceptionThrown')errors.push(x.params.exceptionDetails.text)});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 await until("typeof window.StudioAgentDialogMedia==='object'");
 await evaluate("("+function(){
  const f=window.fixture={calls:[],streams:[],posts:[],deletes:[],texts:[],images:[],states:[],focus:true,hidden:false,lateASR:false,lateScreen:false};
  Object.defineProperty(document,'hasFocus',{value:()=>f.focus});
  Object.defineProperty(document,'hidden',{get:()=>f.hidden});
  const create=(kind,c)=>{let stream;if(c.video){const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;const ctx=canvas.getContext('2d');ctx.fillStyle='#ddaa77';ctx.fillRect(0,0,1920,1080);ctx.fillStyle='#325f85';ctx.fillRect(30,40,120,100);stream=canvas.captureStream(10);setTimeout(()=>ctx.fillRect(55,40,120,100),100)}else{const track=new EventTarget();track.readyState='live';track.stop=()=>track.readyState='ended';stream={getTracks:()=>[track]}};f.streams.push({kind,stream,tracks:stream.getTracks()});return stream};
  Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async c=>{f.calls.push({kind:'user',c});return create('user',c)},getDisplayMedia:async c=>{f.calls.push({kind:'screen',c});if(f.lateScreen)return new Promise(r=>f.screenResolve=()=>r(create('screen',c)));return create('screen',c)}}});
  window.MediaRecorder=class{static isTypeSupported(){return true}constructor(s,opts){this.mimeType=opts.mimeType;this.state='inactive'}start(){this.state='recording'}stop(){this.state='inactive';setTimeout(()=>{this.ondataavailable?.({data:new Blob(['mock-audio'],{type:this.mimeType})});this.onstop?.()},0)}};
  let id='11111111-1111-4111-8111-111111111111';
  const api=async(route,opts={})=>{if(route==='/audio/transcriptions'){const input=JSON.parse(opts.body);if(!/^data:[^;,]+;base64,([A-Za-z0-9+/=]+)$/.test(input.file))throw Error('server strict MIME rejection');f.posts.push(input);if(f.lateASR)return new Promise(r=>f.asrResolve=()=>r({id,state:'queued'}));return {id,state:'done',result:{text:'synthetic transcript'}}}if(route.startsWith('/jobs/')){if(opts.method==='DELETE'){f.deletes.push(route);return {id,state:'cancelled'}}return {id,state:'done',result:{text:'synthetic transcript'}}}throw Error('unexpected API route')};
  f.mount=()=>window.panel=StudioAgentDialogMedia.mount({host:document.querySelector('#host'),api,onText:t=>f.texts.push(t),onImage:i=>f.images.push(i),onStatus:s=>f.states.push(s),raw:()=>{throw Error('unexpected raw request')}});
  f.mount();
 }.toString()+")()");
 check(await evaluate("fixture.calls.length===0&&fixture.posts.length===0&&fixture.images.length===0"),'mount does not request sensors or start a job');
 const click=name=>evaluate("document.querySelector('[data-media="+name+"]').click();true");
 const ready="document.querySelector('.agent-dialog-media-video').videoWidth>0&&!document.querySelector('[data-media=capture]').disabled";
 await click('camera');await until(ready);
 check(await evaluate("fixture.calls[0].c.audio===false&&fixture.images.length===0&&fixture.posts.length===0"),'camera preview is local, video-only, no upload');
 await click('capture');await until("fixture.images.length===1");
 check(await evaluate("fixture.images[0].name==='camera-snapshot.jpg'&&fixture.images[0].base64.startsWith('/9j/')&&fixture.images[0].base64.length<7000000&&fixture.streams[0].tracks.every(t=>t.readyState==='ended')"),'explicit JPEG attachment, bounded, camera stopped');
 check(await evaluate("(async()=>{const image=new Image();image.src='data:image/jpeg;base64,'+fixture.images[0].base64;await image.decode();return image.naturalWidth===1536&&image.naturalHeight===864})()"),'snapshot downscaled to 1536px');
 await click('screen');await until(ready);
 check(await evaluate("fixture.calls[1].c.audio===false&&fixture.images.length===1"),'monitor sharing never includes system audio or unsolicited capture');
 await evaluate("window.dispatchEvent(new Event('blur'));true");await until("fixture.streams[1].tracks.every(t=>t.readyState==='ended')");
 check(await evaluate("fixture.images.length===1&&document.querySelector('.agent-dialog-media-preview').hidden"),'blur stops preview and produces no frame');
 await click('screen');await until(ready);await click('capture');await until("fixture.images.length===2");
 check(await evaluate("fixture.images[1].name==='screen-snapshot.jpg'&&fixture.streams[2].tracks.every(t=>t.readyState==='ended')"),'explicit monitor snapshot');
 await click('record');await until("document.querySelector('.agent-dialog-media').dataset.state==='recording'");await click('record');await until("fixture.texts.length===1");
 check(await evaluate("fixture.calls[3].c.video===false&&fixture.posts[0].ephemeralInput===true&&fixture.posts[0].historyScope==='chat'&&fixture.posts[0].file.startsWith('data:audio/webm;base64,')&&fixture.texts[0]==='synthetic transcript'&&fixture.streams[3].tracks.every(t=>t.readyState==='ended')"),'voice recording transcribed into draft only and microphone stopped');
 await evaluate("fixture.lateASR=true;true");await click('record');await until("document.querySelector('.agent-dialog-media').dataset.state==='recording'");await click('record');await until("fixture.posts.length===2");await evaluate("panel.stop();fixture.asrResolve();true");await until("fixture.deletes.length===1");
 check(await evaluate("fixture.texts.length===1"),'cancellation deletes a late queued ASR receipt and inserts no text');
 await evaluate("panel.setBusy(true);true");await click('camera');check(await evaluate("fixture.calls.length===5&&document.querySelector('[data-media=camera]').disabled"),'busy mode prevents capture');await evaluate("panel.setBusy(false);true");
 await click('camera');await until(ready);await evaluate("fixture.hidden=true;document.dispatchEvent(new Event('visibilitychange'));true");check(await evaluate("fixture.streams.at(-1).tracks.every(t=>t.readyState==='ended')&&fixture.images.length===2"),'hidden page stops capture');await evaluate("fixture.hidden=false;true");
 await click('screen');await until(ready);await evaluate("fixture.streams.at(-1).tracks[0].dispatchEvent(new Event('ended'));true");check(await evaluate("document.querySelector('.agent-dialog-media-preview').hidden&&fixture.streams.at(-1).tracks.every(t=>t.readyState==='ended')"),'track ended clears preview');
 await evaluate("fixture.lateScreen=true;true");await click('screen');await until("typeof fixture.screenResolve==='function'");await evaluate("panel.dispose();fixture.screenResolve();true");await until("fixture.streams.at(-1).tracks.every(t=>t.readyState==='ended')");
 check(await evaluate("!document.querySelector('.agent-dialog-media')&&fixture.images.length===2"),'late permission after disposal stops stream without attachment');
 await evaluate("fixture.mount();true");for(const [w,h,mobile] of [[1280,800,false],[390,844,true],[320,568,true]]){await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await wait(120);check(await evaluate("document.querySelector('.agent-dialog-media').scrollWidth<=innerWidth+1&&document.querySelector('.agent-dialog-media').getBoundingClientRect().right<=innerWidth+1"),'media toolbar fits '+w)}
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 check(await evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches"),'reduced motion preference recognized');
 check(errors.length===0,'no uncaught browser errors');
 console.log('Agent dialog media: '+checks+' browser checks passed');
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:++sequence,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&!child.killed)child.kill();server.closeAllConnections();server.close();
 if(path.dirname(temp)===os.tmpdir()&&path.basename(temp).startsWith('studio-agent-dialog-media-smoke-'))await fs.rm(temp,{recursive:true,force:true,maxRetries:4,retryDelay:200}).catch(()=>{});
}
