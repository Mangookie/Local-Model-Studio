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



 const checks=[];
 const state=()=>evaluate("(()=>{const n=document.querySelector('#nav');return [...n.querySelectorAll('.studio-nav-group')].map(g=>({id:g.dataset.navGroup,expanded:g.querySelector('.studio-nav-group-toggle').getAttribute('aria-expanded'),h:Math.round(g.querySelector('.studio-nav-group-panel').getBoundingClientRect().height),inert:g.querySelector('.studio-nav-group-panel').inert,current:g.classList.contains('contains-current-page'),currentText:g.querySelector('.studio-nav-group-current').textContent,header:g.querySelector('.studio-nav-group-toggle').getBoundingClientRect().height,links:g.querySelectorAll('button[data-page]').length,focus:document.activeElement?.id,stored:JSON.parse(localStorage.getItem('localAINavCollapsedGroupsV1')||'[]')}))})()");
 const clickGroup=id=>evaluate("document.querySelector('#studio-nav-group-"+id+"').click();true");
 const verify=async(id,open)=>{
  await wait(340);
  const rows=await state(),r=rows.find(x=>x.id===id);
  assert.ok(r.expanded===String(open)&&r.inert===!open&&(open?r.h>0:r.h===0),JSON.stringify(r));
  assert.equal(r.stored.includes(id),!open);
  return r;
 };
 assert.equal((await state()).length,3);assert.equal((await state()).reduce((a,r)=>a+r.links,0),19);assert.equal(await evaluate("document.querySelector('#nav > button[data-page=home]')===document.querySelector('#nav').firstElementChild"),true);
 await verify('media',false);await clickGroup('media');await verify('media',true);
 for(const [w,h,mobile] of [[1440,900,false],[768,900,true],[390,844,true],[320,680,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});
  await send('Emulation.setTouchEmulationEnabled',{enabled:w<=760,maxTouchPoints:5});await wait(250);
  const desktop=w>760;
  for(const theme of ['dark','light']){
   await evaluate("document.documentElement.classList.toggle('light',"+(theme==='light')+");go('home');true");
   if(!desktop)await evaluate("document.querySelector('#mobile-nav-toggle').click();true");
   await wait(200);
   const initial=await state();assert.ok(initial.every(r=>r.expanded==='true'&&r.h>0),JSON.stringify(initial));
   assert.ok(initial.every(r=>r.header>=(desktop?32:44)),JSON.stringify(initial));
   const previousNav=await evaluate("document.querySelector('#mobile-nav-toggle').getAttribute('aria-expanded')");
   // Use actual keyboard activation; the standard buttons must handle Enter.
   await evaluate("document.querySelector('#studio-nav-group-work').focus();true");
   await send('Page.bringToFront');await evaluate("window.navTestKeys=[];for(const t of ['keydown','keyup','keypress','click'])document.querySelector('#studio-nav-group-work').addEventListener(t,e=>window.navTestKeys.push([e.type,e.key,e.defaultPrevented,e.isTrusted]));true");await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',text:'\r',unmodifiedText:'\r',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});
   console.log(await evaluate("({keys:window.navTestKeys,focus:document.hasFocus()})"));const work=await verify('work',false);assert.ok(!work.current&&work.currentText==='');assert.equal(await evaluate("document.querySelector('#nav > button[data-page=home]').getAttribute('aria-current')"),'page');
   assert.equal(await evaluate("document.activeElement.id"),'studio-nav-group-work');
   assert.equal(await evaluate("document.querySelector('#mobile-nav-toggle').getAttribute('aria-expanded')"),previousNav);
   await clickGroup('media');await verify('media',false);await clickGroup('system');await verify('system',false);
   const all=await state();assert.ok(all.every(r=>r.h===0&&r.inert),JSON.stringify(all));
   assert.equal(await evaluate("document.querySelectorAll('#nav button[data-page]').length"),20);
   // All disclosure controls remain visible, and the menu does not overflow.
   const geometry=await evaluate("(()=>{const n=document.querySelector('#nav'),r=n.getBoundingClientRect(),buttons=[...n.querySelectorAll('.studio-nav-group-toggle')];return {fit:buttons.every(b=>b.getBoundingClientRect().left>=r.left-1&&b.getBoundingClientRect().right<=r.right+1&&b.getBoundingClientRect().height>=32),overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth}})()");
   assert.ok(geometry.fit&&geometry.overflow<=1,JSON.stringify(geometry));
   await clickGroup('media');await verify('media',true);
   await evaluate("document.querySelector('#nav button[data-page=image]').click();true");await until("document.querySelector('#shell').dataset.page==='image'");
   if(!desktop)await evaluate("document.querySelector('#mobile-nav-toggle').click();true");
   await clickGroup('media');const active=await verify('media',false);assert.ok(active.current&&active.currentText==='Изображения');
   // Persisted local state must be restored before expansion after reload.
   await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell').dataset.page==='image'&&document.querySelector('#nav').dataset.disclosuresReady==='true'");
   if(!desktop)await evaluate("document.querySelector('#mobile-nav-toggle').click();true");await wait(400);
   const restored=await state();assert.ok(restored.every(r=>r.inert&&r.h===0)&&restored.find(r=>r.id==='media').current,JSON.stringify(restored));
   if(!desktop)assert.equal(await evaluate("document.activeElement.id"),'studio-nav-group-media');
   for(const id of ['work','media','system']){await clickGroup(id);await verify(id,true)}
   if(!desktop)await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));true");
   checks.push({w,h,theme,collapsed:3,restored:true,allFit:true,keyboard:true});
  }
 }
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 if(await evaluate("getComputedStyle(document.querySelector('#nav')).display==='none'"))await evaluate("document.querySelector('#mobile-nav-toggle').click();true");
 assert.equal(await evaluate("getComputedStyle(document.querySelector('.studio-nav-group-panel')).transitionDuration"),'0s');
 console.log(JSON.stringify({passed:true,checks,allPageControls:20,reducedMotion:true}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}