import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-layout-smoke-')),profile=path.join(temp,'profile');
import {startFixture} from './studio-browser-fixture.mjs';
const {server,base}=await startFixture(root);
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
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')");
 await send('Performance.enable');
 const results=[];
 const sample=async(name,active=false)=>{
   const before=await evaluate("heroGlobe.snapshot().frames"),cpuBefore=await send('Performance.getMetrics');
   if(active)await evaluate("(()=>{const h=document.querySelector('.particle-canvas').parentElement,r=h.getBoundingClientRect();h.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',clientX:r.left+r.width*.5,clientY:r.top+r.height*.5}));return true})()");
   await wait(1400);
   const v=await evaluate("(()=>{const s=heroGlobe.snapshot(),c=document.querySelector('.particle-canvas');return {frames:s.frames,samples:s.drawSamples,intervals:s.intervalSamples,dpr:s.dpr,points:s.points,width:s.width,height:s.height,backing:[c.width,c.height]}})()");
   const cpuAfter=await send('Performance.getMetrics'),metric=(a,n)=>a.metrics.find(x=>x.name===n)?.value||0;
   const sorted=v.samples.slice().sort((a,b)=>a-b),p90=sorted[Math.min(sorted.length-1,Math.floor(sorted.length*.9))],mean=sorted.reduce((a,b)=>a+b,0)/sorted.length;
   results.push({name,frames:v.frames-before,meanMs:+mean.toFixed(2),p90Ms:+p90.toFixed(2),cpuMs:+((metric(cpuAfter,'TaskDuration')-metric(cpuBefore,'TaskDuration'))*1000).toFixed(1),dpr:v.dpr,points:v.points,size:[v.width,v.height],backing:v.backing});
   assert.ok(v.frames>before&&v.points>=600);
 };
 for(const layout of [{width:1440,height:900,mobile:false,deviceScaleFactor:1},{width:390,height:844,mobile:true,deviceScaleFactor:3}]){
   await send('Emulation.setDeviceMetricsOverride',layout);
   await evaluate("go('chat');localStorage.setItem('studioCosmosFullscreen','false');localStorage.removeItem('studioGlobeSceneV1');go('home');document.querySelector('.particle-globe').scrollIntoView({block:'center',behavior:'instant'});true");
   await until("typeof heroGlobe!=='undefined'&&heroGlobe?.snapshot().running");await wait(400);
   await sample(layout.width+' normal idle');await sample(layout.width+' normal hover',true);
   await evaluate("document.querySelector('.particle-canvas').parentElement.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyF',key:'f',bubbles:true}));true");
   await until("document.querySelector('dialog.studio-cosmos-fullscreen.is-expanded')&&heroGlobe.snapshot().fullProgress===1");await wait(300);
   await sample(layout.width+' fullscreen idle');await sample(layout.width+' fullscreen hover',true);
   const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'perf-'+layout.width+'.png'),Buffer.from(shot.data,'base64'));
   await evaluate("document.querySelector('.particle-canvas').parentElement.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyG',key:'g',bubbles:true}));true");await wait(1850);
   await sample(layout.width+' fullscreen sun',true);
   await evaluate("document.querySelector('.particle-canvas').parentElement.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyF',key:'f',bubbles:true}));true");await until("!document.querySelector('dialog.studio-cosmos-fullscreen')");
   await evaluate("go('chat');true");
 }
 console.log(JSON.stringify({results,screenshots:temp},null,2));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
