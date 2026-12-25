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
 const key='audit-fixture';
 await evaluate("sessionStorage.setItem('localAIKey',"+JSON.stringify(key)+");true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");


 const results=[],errors=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text||'runtime exception')});
 // Inject synthetic resource telemetry into an isolated browser only. The real server, models,
 // projects and chat histories are not changed. Exercise the exact production refresh() path.
 await until("!refreshing");
 await evaluate("(async()=>{const original=api,base=structuredClone(models),status=await original('/system/status');globalThis.__telemetry={free:3.1,ticks:0};api=async(route,options)=>{if(route==='/system/status')return status;if(route==='/models'){__telemetry.ticks++;const free=__telemetry.free;return {data:base.map(m=>{if(!m.resource)return structuredClone(m);const required=m.resource.requiredGiB;const available=typeof required==='number'&&free>=required;return {...structuredClone(m),resource:{...m.resource,available,freeGiB:free,reason:available?'':'Для модели недостаточно памяти. Освободите ОЗУ или выберите лёгкую модель.'}}})}}return original(route,options)};return true})()");
 const layouts=[{width:1920,height:992,mobile:false,theme:'dark'},{width:1440,height:900,mobile:false,theme:'light'},{width:1024,height:740,mobile:false,theme:'dark'},{width:768,height:900,mobile:false,theme:'light'},{width:390,height:844,mobile:true,theme:'dark'},{width:320,height:680,mobile:true,theme:'light'}];
 for(const screen of layouts){
   await send('Emulation.setDeviceMetricsOverride',{width:screen.width,height:screen.height,deviceScaleFactor:1,mobile:screen.mobile});
   await send('Emulation.setTouchEmulationEnabled',{enabled:screen.mobile,maxTouchPoints:screen.mobile?2:1});
   await evaluate("document.documentElement.classList.toggle('light',"+String(screen.theme==='light')+");document.documentElement.dataset.resolvedTheme="+JSON.stringify(screen.theme)+";go('home');go('models');true");
   await until("catalogView&&document.querySelector('.model-card')");
   await evaluate("(()=>{const q=document.querySelector('.catalog-filters input');q.value='qwen';q.dispatchEvent(new Event('input',{bubbles:true}));window.scrollTo({top:Math.min(480,document.documentElement.scrollHeight-innerHeight-20),behavior:'instant'});q.focus({preventScroll:true});q.setSelectionRange(2,2);return true})()");
   await wait(350);
   const before=await evaluate("(()=>{const q=document.querySelector('.catalog-filters input');const nodes=[...document.querySelectorAll('.model-card')];globalThis.__catalogTest={q,nodes,buttons:nodes.map(n=>n.querySelector('.model-open')),render:renderId,scroll:window.scrollY,positions:nodes.map(n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}),text:nodes[0].querySelector('.catalog-resource-values')?.textContent};return {scroll:scrollY,nodes:nodes.length,render:renderId,text:__catalogTest.text}})()");
   assert.ok(before.nodes>=7,JSON.stringify(before));assert.ok(before.scroll>0);
   let fades=0,maxDelta=0;
   for(const free of [2.4,8.8,13.2,4.7]){
     await until("!refreshing");const state=await evaluate("(async()=>{__telemetry.free="+free+";await refresh();const t=__catalogTest,now=[...document.querySelectorAll('.model-card')],q=document.querySelector('.catalog-filters input'),delta=Math.max(...now.map((n,i)=>{const a=n.getBoundingClientRect(),b=t.positions[i];return Math.max(...[a.x,a.y,a.width,a.height].map((x,j)=>Math.abs(x-b[j])))}));const overlap=[];for(const b of document.querySelectorAll('.catalog-resource-info')){const r=b.getBoundingClientRect(),parts=[...b.children].map(c=>c.getBoundingClientRect());if(parts.some(p=>p.top<r.top-1||p.bottom>r.bottom+1)||parts.some((p,i)=>i>0&&p.top<parts[i-1].bottom-.5))overlap.push({label:b.closest('.model-card').dataset.modelId,heights:parts.map(p=>p.height),box:r.height})}return {sameRender:renderId===t.render,sameNodes:now.every((n,i)=>n===t.nodes[i]),sameButtons:now.every((n,i)=>n.querySelector('.model-open')===t.buttons[i]),sameInput:q===t.q,focus:document.activeElement===q,selection:q.selectionStart,query:q.value,scrollDelta:Math.abs(scrollY-t.scroll),delta,overlap,fades:document.getAnimations().filter(a=>a.id==='studio-catalog-text').length}})()");
     assert.ok(state.sameRender&&state.sameNodes&&state.sameButtons&&state.sameInput,JSON.stringify(state));
     assert.ok(state.focus&&state.selection===2&&state.query==='qwen',JSON.stringify(state));
     assert.ok(state.scrollDelta<=1&&state.delta<=1,JSON.stringify(state));
     assert.deepEqual(state.overlap,[],JSON.stringify(state));fades+=state.fades;maxDelta=Math.max(maxDelta,state.delta);
     await wait(250);
   }
   assert.ok(fades>0,'resource text should softly animate');
   // One automatic polling cycle confirms that the timer, not merely a manual call, follows
   // the same stable component update path.
   if(screen.width===1920){
     const n=await evaluate("(__telemetry.free=6.9,__telemetry.ticks)");await until("__telemetry.ticks>"+n,8500);await until("!refreshing");
     assert.ok(await evaluate("renderId===__catalogTest.render&&window.scrollY===__catalogTest.scroll&&document.querySelectorAll('.model-card')[0]===__catalogTest.nodes[0]"));
   }
   const img=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'catalog-'+screen.width+'-'+screen.theme+'.png'),Buffer.from(img.data,'base64'));
   results.push({width:screen.width,theme:screen.theme,cards:before.nodes,scroll:before.scroll,maxDelta,fades});
   await evaluate("document.querySelector('.catalog-filters input').blur();true");
 }
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await until("!refreshing");const reduced=await evaluate("(async()=>{__telemetry.free=11.2;await refresh();return document.getAnimations().filter(a=>a.id==='studio-catalog-text').length})()");assert.equal(reduced,0);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({results,reduced,errors,screenshots:temp},null,2));

}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}