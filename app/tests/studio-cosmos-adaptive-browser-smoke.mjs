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
 const baseline=process.argv.includes('--baseline'),results=[];
 const configurations=[
  {width:1440,height:900,mobile:false,deviceScaleFactor:1},{width:768,height:1024,mobile:true,deviceScaleFactor:2},{width:390,height:844,mobile:true,deviceScaleFactor:3},{width:320,height:680,mobile:true,deviceScaleFactor:2}
 ];
 const configure=async(layout,theme,weak)=>{
  await send('Emulation.setCPUThrottlingRate',{rate:weak?4:1});
  await send('Emulation.setDeviceMetricsOverride',layout);
  await evaluate("go('chat');localStorage.setItem('studioCosmosFullscreen','false');localStorage.removeItem('studioGlobeSceneV1');Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,value:"+(weak?2:12)+"});Object.defineProperty(navigator,'deviceMemory',{configurable:true,value:"+(weak?2:8)+"});document.documentElement.classList.toggle('light',"+(theme==='light')+");go('home');document.querySelector('.particle-globe').scrollIntoView({block:'center',behavior:'instant'});true");
  await until("heroGlobe?.snapshot().running");await wait(700);
 };
 const percentile=(xs,p)=>{const a=xs.slice().sort((x,y)=>x-y);return +(a[Math.min(a.length-1,Math.floor(a.length*p))]||0).toFixed(2)};
 const metric=(a,n)=>a.metrics.find(x=>x.name===n)?.value||0;
 const sample=async(name)=>{
  const before=await evaluate("heroGlobe.snapshot().frames"),cpuBefore=await send('Performance.getMetrics'),start=Date.now();
  await wait(1800);
  const s=await evaluate("(()=>{const s=heroGlobe.snapshot(),c=document.querySelector('.particle-canvas');return {frames:s.frames,samples:s.drawSamples,intervals:s.intervalSamples,dpr:s.dpr,points:s.points,quality:s.quality,core:s.core,celestials:s.celestials,orbits:s.orbits,labels:s.labels.length,width:s.width,height:s.height,backing:[c.width,c.height]}})()");
  const duration=Date.now()-start,cpuAfter=await send('Performance.getMetrics'),count=s.frames-before;
  const draws=Array.from({length:Math.min(count,s.samples.length)},(_,i)=>s.samples[(s.frames-1-i)%120]).filter(Number.isFinite);
  const result={name,frames:count,fps:+(count*1000/duration).toFixed(1),medianMs:percentile(draws,.5),p90Ms:percentile(draws,.9),cpuMs:+((metric(cpuAfter,'TaskDuration')-metric(cpuBefore,'TaskDuration'))*1000).toFixed(1),dpr:s.dpr,points:s.points,quality:s.quality,backing:s.backing};
  results.push(result);assert.ok(count>0&&s.points>=600&&s.core.motifs>0&&s.orbits===4&&s.celestials.sun.r>1&&s.celestials.planets.length>=2,JSON.stringify(result));return result;
 };
 const shot=async(name)=>{const r=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,name+'.png'),Buffer.from(r.data,'base64'))};
 if(!process.argv.includes('--pressure-only'))for(const layout of configurations){
  for(const theme of ['dark','light']){
   await configure(layout,theme,false);await sample(layout.width+' '+theme+' strong idle');
   if(theme==='dark'){await shot('strong-'+layout.width);}
  }
  await configure(layout,'dark',true);await sample(layout.width+' dark weak idle');
  await evaluate("document.querySelector('.particle-canvas').parentElement.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyF',key:'f',bubbles:true}));true");
  await until("heroGlobe.snapshot().fullProgress===1",16000);await wait(400);
  const weak=await sample(layout.width+' dark weak fullscreen');await shot('weak-full-'+layout.width);
  if(!baseline){assert.ok(['low','very-light'].includes(weak.quality?.tier));assert.ok(weak.fps>=6,JSON.stringify(weak));}
  if(!baseline&&layout.width===768){
   await wait(3200);await sample(layout.width+' dark weak sustained fullscreen');await shot('weak-sustained-'+layout.width);
  }
  await evaluate("document.querySelector('.particle-canvas').parentElement.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyG',key:'g',bubbles:true}));true");await wait(2400);
  const zoom=await evaluate("(()=>{const s=heroGlobe.snapshot();return {focused:s.gravity.focused,amount:s.gravity.amount,motifs:s.celestials.sun.calendar.motifs,planets:s.celestials.planets.length}})()");assert.ok(zoom.focused&&zoom.motifs>0&&zoom.planets>=2,JSON.stringify(zoom));
  await evaluate("document.querySelector('.particle-canvas').parentElement.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyF',key:'f',bubbles:true}));true");await until("!document.querySelector('dialog.studio-cosmos-fullscreen')");
  await evaluate("go('chat');true");
 }
 if(!baseline){
  await configure(configurations[0],'dark',false);
  assert.equal(await evaluate("heroGlobe.snapshot().quality.tier"),'high');
  await send('Emulation.setCPUThrottlingRate',{rate:6});
  await until("heroGlobe.snapshot().quality.tier!=='high'",16000);
  const reduced=await sample('1440 runtime pressure, strong hardware hints');
  assert.notEqual(reduced.quality.tier,'high');
  await send('Emulation.setCPUThrottlingRate',{rate:1});
  await until("heroGlobe.snapshot().quality.tier==='high'",30000);
  await sample('1440 recovered quality');
  await evaluate("go('chat');true");
 }
 await send('Emulation.setCPUThrottlingRate',{rate:1});
 console.log(JSON.stringify({results,screenshots:temp},null,2));

}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
