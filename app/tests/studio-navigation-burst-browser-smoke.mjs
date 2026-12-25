import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-mobile-nav-smoke-')),profile=path.join(temp,'profile');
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



 await send('Page.bringToFront');
 const checks=[];
 const state=()=>evaluate("({page:current,epoch:renderId,rendered:renderedPage,dom:document.querySelector('#shell').dataset.page,active:[...document.querySelectorAll('#nav button[data-page][aria-current=page]')].map(b=>b.dataset.page),pending:pendingNavigation,menu:document.querySelector('#mobile-nav-toggle').getAttribute('aria-expanded'),animations:workspace.getAnimations().filter(a=>a.playState==='running').length,chatViews:workspace.querySelectorAll('.chat-studio').length})");
 const clickPage=p=>evaluate("document.querySelector('#nav button[data-page="+JSON.stringify(p)+"]').click();true");
 const verifyPage=async(p)=>{await until("document.querySelector('#shell').dataset.page==="+JSON.stringify(p)+"&&pendingNavigation===null");const s=await state();assert.equal(s.page,p);assert.equal(s.rendered,p);assert.deepEqual(s.active,[p]);return s};
 for(const [w,h,mobile] of [[1440,900,false],[390,844,true],[320,680,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});
  await send('Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:5});await wait(250);
  if(await evaluate("current!=='home'"))await evaluate("go('home');true");
  await wait(240);
  const start=(await state()).epoch;
  // Actual navigation click handlers, including the open/close of the mobile drawer.
  const burst=await evaluate(`(async()=>{const marks=[];for(const p of ['guide','models','files','agent','workflow','chat']){
   if(${mobile})document.querySelector('#mobile-nav-toggle').click();
   document.querySelector('#nav button[data-page="'+p+'"]').click();marks.push(performance.now());
   await new Promise(r=>setTimeout(r,9));
  }return {span:marks.at(-1)-marks[0],maxGap:Math.max(...marks.slice(1).map((v,i)=>v-marks[i]))}})()`);
  const end=await verifyPage('chat');
  assert.equal(end.epoch-start,1,JSON.stringify({w,burst,start,end}));
  assert.equal(end.chatViews,1);
  assert.equal(end.menu,'false');
  // Double-clicking an already-selected tab cannot rebuild the form or lose draft.
  await evaluate("(()=>{const t=workspace.querySelector('.chat-composer textarea');t.value='Synthetic retained draft';t.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
  const clicked=(await state()).epoch;
  await evaluate(`(()=>{for(let i=0;i<5;i++){if(${mobile})document.querySelector('#mobile-nav-toggle').click();document.querySelector('#nav button[data-page=chat]').click()}return true})()`);
  await wait(180);assert.equal((await state()).epoch,clicked);
  assert.equal(await evaluate("workspace.querySelector('.chat-composer textarea').value"),'Synthetic retained draft');
  // Returning to the currently rendered page cancels queued intermediate routes.
  await evaluate(`(()=>{for(const p of ['guide','models','chat']){if(${mobile})document.querySelector('#mobile-nav-toggle').click();document.querySelector('#nav button[data-page="'+p+'"]').click()}return true})()`);
  await wait(180);assert.equal((await state()).epoch,clicked);assert.equal((await state()).pending,null);
  // A direct intentional command cancels a stale queued click and remains synchronous.
  if(mobile)await evaluate("document.querySelector('#mobile-nav-toggle').click();true");
  await clickPage('guide');assert.equal(await evaluate("go('projects');current"),'projects');
  await wait(180);const direct=await verifyPage('projects');assert.equal(direct.epoch,clicked+1);
  checks.push({w,h,mobile,burstClicks:6,rendered:1,reselectRenders:0,canceledRenders:0,directNavigation:true,burst});
 }
 // Separate stale network response: hold a guide GET while a later chat renders.
 let delayed=0,continued=0;
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.method==='Fetch.requestPaused'){const id=x.params.requestId;delayed++;setTimeout(()=>{void send('Fetch.continueRequest',{requestId:id}).then(()=>continued++).catch(()=>{})},700)}});
 await send('Fetch.enable',{patterns:[{urlPattern:'*/v1/guide*',requestStage:'Request'}]});
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});
 await send('Emulation.setTouchEmulationEnabled',{enabled:false});await wait(250);
 await clickPage('guide');await verifyPage('guide');
 const staleStart=Date.now();while(!delayed&&Date.now()-staleStart<3000)await wait(30);assert.ok(delayed>0,'Expected pending guide GET');
 await clickPage('chat');await verifyPage('chat');const finalEpoch=(await state()).epoch;await wait(950);
 const after=await verifyPage('chat');assert.equal(after.epoch,finalEpoch);assert.equal(after.chatViews,1);assert.equal(continued,delayed);
 await send('Fetch.disable');
 // Repeated clicks on the active internal queue tab should also be no-ops.
 await evaluate("go('jobs');true");const jobEpoch=(await state()).epoch;
 await evaluate("(()=>{const b=workspace.querySelector('.tabs button.active');for(let i=0;i<5;i++)b.click();return true})()");
 assert.equal((await state()).epoch,jobEpoch);
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await clickPage('models');await verifyPage('models');
 assert.equal(await evaluate("pageAnimation===null&&scrollPanelObserver===null&&scrollPanelFrame===0"),true);
 console.log(JSON.stringify({passed:true,checks,lateRequests:delayed,lateResponses:continued,duplicateInternalTabRenders:0,reducedMotion:true}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}