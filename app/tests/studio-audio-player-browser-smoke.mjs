import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-audio-player-smoke-')),profile=path.join(temp,'profile');
import {startFixture} from './studio-browser-fixture.mjs';
const {server,base,setFreeGiB}=await startFixture(root);
let child,ws;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(250)}throw Error('UI timeout: '+expression)}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 const key='audit-fixture';
 await evaluate("sessionStorage.setItem('localAIKey',"+JSON.stringify(key)+");true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");


 const checks=[];
 await evaluate(`(()=>{const root=document.createElement('section');root.id='audio-qa';root.style.cssText='position:fixed;inset:20px;z-index:99999;background:var(--panel);padding:16px;display:grid;align-content:center;gap:12px;max-width:720px;margin:auto;overflow:auto';document.body.append(root);const inherited=document.createElement('style');inherited.textContent='#audio-qa input{min-height:42px;background:var(--field)}';root.append(inherited);const sample=new ArrayBuffer(44+8000*8*2),view=new DataView(sample);for(const [offset,str] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])for(let i=0;i<str.length;i++)view.setUint8(offset+i,str.charCodeAt(i));view.setUint32(4,sample.byteLength-8,true);view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,8000,true);view.setUint32(28,16000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);view.setUint32(40,sample.byteLength-44,true);const url=URL.createObjectURL(new Blob([sample],{type:'audio/wav'}));for(const cls of ['persona-voice-sample-row','studio-media-content','audio-preview','companion-panel-message','agent-dlg-speaking-player','voice-recorder-controls']){const context=document.createElement('div');context.className=cls;const a=document.createElement('audio');a.src=url;a.preload='auto';context.append(StudioAudioPlayer.create(a));root.append(context)}return true})()`);
 await until("Array.from(document.querySelectorAll('#audio-qa audio')).every(a=>a.duration===8)");
 for(const [w,h,mobile] of [[1440,900,false],[390,844,true],[320,680,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});
  for(const light of [false,true]){
   await evaluate("document.documentElement.classList.toggle('light',"+light+");true");await wait(250);
   const geometry=await evaluate(`Array.from(document.querySelectorAll('#audio-qa .studio-audio-player')).map(p=>{const r=p.getBoundingClientRect(),s=p.querySelector('input'),sr=s.getBoundingClientRect(),track=getComputedStyle(s,'::-webkit-slider-runnable-track'),style=getComputedStyle(s);return {width:r.width,height:r.height,rangeHeight:sr.height,trackHeight:track.height,background:style.backgroundImage,scroll:p.scrollWidth,client:p.clientWidth,controls:[...p.querySelectorAll('button,input,span')].map(e=>{const q=e.getBoundingClientRect();return {left:q.left,right:q.right,top:q.top,bottom:q.bottom}}),rect:{left:r.left,right:r.right,top:r.top,bottom:r.bottom}}})`);
   assert.equal(geometry.length,6);for(const x of geometry){assert.ok(x.rangeHeight>=20&&x.rangeHeight<=32&&x.background==='none',JSON.stringify(x));assert.ok(x.scroll<=x.client+1&&x.controls.every(c=>c.right<=x.rect.right+1&&c.left>=x.rect.left-1&&c.top>=x.rect.top-1&&c.bottom<=x.rect.bottom+1),JSON.stringify(x))}
   const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'player-'+w+'-'+(light?'light':'dark')+'.png'),Buffer.from(shot.data,'base64'));
   checks.push({width:w,light,geometry:geometry.map(x=>({rangeHeight:x.rangeHeight,background:x.background,trackHeight:x.trackHeight}))})
  }
 }
 {
  await evaluate("(()=>{const p=document.querySelector('#audio-qa .studio-audio-player'),s=p.querySelector('input');s.value='4';s.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
  assert.equal(await evaluate("document.querySelector('#audio-qa audio').currentTime"),4);
  await evaluate("document.querySelector('#audio-qa input').focus();true");
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
  assert.ok(await evaluate("document.querySelector('#audio-qa audio').currentTime>4"));
  await evaluate("document.querySelector('#audio-qa .studio-audio-volume').click();true");assert.ok(await evaluate("document.querySelector('#audio-qa audio').muted"));
  await evaluate("document.querySelector('#audio-qa .studio-audio-play').click();true");await until("!document.querySelector('#audio-qa audio').paused");
  await evaluate("document.querySelector('#audio-qa .studio-audio-play').click();true");await until("document.querySelector('#audio-qa audio').paused");
  assert.ok(await evaluate("[...document.querySelectorAll('#audio-qa audio')].every(a=>a.hidden&&!a.controls)"));
 }
 console.log(JSON.stringify({passed:true,layouts:checks.length,checks,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}