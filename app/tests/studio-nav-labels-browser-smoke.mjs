import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {startFixture} from './studio-browser-fixture.mjs';

const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-nav-labels-')),profile=path.join(temp,'profile');
const {server,base}=await startFixture(root);
let child,ws;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
async function openMobile(){if(await evaluate("matchMedia('(max-width:760px)').matches&&document.querySelector('#mobile-nav-toggle').getAttribute('aria-expanded')!=='true'")){await evaluate("document.querySelector('#mobile-nav-toggle').click();true");await wait(200)}}
function groupState(id){return evaluate("(()=>{const g=document.querySelector('[data-nav-group="+id+"]'),b=g.querySelector('.studio-nav-group-toggle'),p=g.querySelector('.studio-nav-group-panel'),l=g.querySelector('.studio-nav-group-current'),children=[...p.querySelectorAll('button[data-page]')],r=p.getBoundingClientRect();return {collapsed:g.classList.contains('is-collapsed'),current:g.classList.contains('contains-current-page'),aria:b.getAttribute('aria-label'),title:b.title,display:getComputedStyle(l).display,labelWidth:l.getBoundingClientRect().width,labelHeight:l.getBoundingClientRect().height,clip:getComputedStyle(p).overflow,visibility:getComputedStyle(p).visibility,panelHeight:r.height,opacity:getComputedStyle(p).opacity,inert:p.inert,hidden:p.getAttribute('aria-hidden'),controls:children.length,visibleLabels:children.filter(c=>c.offsetHeight>0&&c.getBoundingClientRect().bottom<=r.bottom+1).length}})()")}
async function toggle(id){await evaluate("document.querySelector('#studio-nav-group-"+id+"').click();true")}
const checks=[];
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");
 for(const [w,h,mobile] of [[1440,900,false],[768,900,false],[390,844,true],[320,680,true]]){
   await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});
   await send('Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:5});await wait(150);
   for(const theme of ['dark','light']){
     await evaluate("document.documentElement.classList.toggle('light',"+(theme==='light')+");true");
     for(const [id,page,label] of [['media','interpolate','Плавность видео'],['work','handoff','ChatGPT / Codex'],['system','jobs','Очередь и ПК']]){
       await openMobile();
       await evaluate("document.querySelector('#nav button[data-page="+page+"]').click();true");
       await until("document.querySelector('#shell').dataset.page==="+JSON.stringify(page));
       await openMobile();
       if((await groupState(id)).collapsed){await toggle(id);await wait(330)}
       await toggle(id);
       // The current page label must not appear even in the middle of collapse.
       const during=await groupState(id);
       assert.equal(during.display,'none',JSON.stringify({w,theme,page,...during}));
       assert.equal(during.labelWidth,0);
       assert.equal(during.labelHeight,0);
       assert.equal(during.clip,'hidden');
       await wait(340);
       const closed=await groupState(id);
       assert.ok(closed.collapsed&&closed.current&&closed.inert&&closed.hidden==='true'&&closed.panelHeight===0&&closed.opacity==='0'&&closed.visibility==='hidden',JSON.stringify({w,theme,page,...closed}));
       assert.ok(closed.aria.includes(label)&&closed.title.includes(label),JSON.stringify(closed));
       // Rapid reopen/collapse retains the same single controls and no ghost text.
       await toggle(id);await wait(35);await toggle(id);await wait(340);
       const burst=await groupState(id);
       assert.ok(burst.collapsed&&burst.display==='none'&&burst.visibility==='hidden'&&burst.panelHeight===0,JSON.stringify(burst));
       await toggle(id);await wait(340);
       const opened=await groupState(id);
       assert.ok(!opened.collapsed&&!opened.inert&&opened.panelHeight>0&&opened.opacity==='1'&&opened.visibility==='visible'&&opened.display==='none'&&opened.controls===closed.controls,JSON.stringify(opened));
       checks.push({width:w,theme,page,closedLabelHidden:true,rapidToggle:true,reopened:true});
     }
     assert.equal(await evaluate("document.querySelectorAll('#nav button[data-page]').length"),20);
     assert.ok(await evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth<=1"));
   }
 }
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await openMobile();await toggle('system');await wait(100);
 const reduced=await groupState('system');assert.equal(reduced.visibility,'hidden');assert.equal(reduced.panelHeight,0);
 console.log(JSON.stringify({passed:true,checks:checks.length,details:checks,reducedMotion:true}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
