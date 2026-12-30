// Synthetic browser checks for intrinsic disclosure animations and accessible rapid reversal.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {startFixture} from './studio-browser-fixture.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const chrome=process.env.STUDIO_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-disclosure-motion-')),profile=path.join(temp,'profile');
const fixture=await startFixture(root,{testHistory:true});
const {server,base}=fixture;
fixture.setProjects([{id:'fixture-math',name:'Mathematics'}]);
let child,ws,sequence=0;const pending=new Map();
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
async function screenshot(name){await fs.writeFile(path.join(temp,name),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'))}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'");
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'");await evaluate("go('chat');true");

 await until("document.querySelector('.px-sidebar-select[data-project=fixture-math]')");
 await evaluate("document.querySelector('.px-sidebar-select[data-project=fixture-math]').click();true");
 await until("document.querySelector('.px-sidebar-chat-toggle')?.getAttribute('aria-expanded')==='true'&&currentChat().projectId==='fixture-math'");
 const checks=[];
 // Sample every rendered frame of the real panel, rather than only testing
 // its final visibility. No model or user files are used by the fixture.
 const measure=selector=>evaluate("new Promise(resolve=>{const el=document.querySelector("+JSON.stringify(selector)+"),isDetails=el.tagName==='DETAILS',panel=isDetails?el:el.querySelector('.px-sidebar-chat-fold,.studio-nav-group-panel'),toggle=isDetails?el.querySelector(':scope > summary'):el.querySelector('.px-sidebar-chat-toggle,.studio-nav-group-toggle');const start=panel.getBoundingClientRect().height,values=[start],t0=performance.now();toggle.click();function frame(t){values.push(panel.getBoundingClientRect().height);if(t-t0<420)requestAnimationFrame(frame);else resolve({values:values.map(x=>Math.round(x*10)/10),start,end:values.at(-1),expanded:isDetails?el.open:toggle.getAttribute('aria-expanded')==='true',duration:isDetails?getComputedStyle(el,'::details-content').transitionDuration:getComputedStyle(panel).transitionDuration})}requestAnimationFrame(frame)})");
 const smooth=(x,open)=>{
  assert.equal(x.expanded,open,JSON.stringify(x));
  assert.ok(Math.abs(x.end-x.start)>8,JSON.stringify(x));
  const lo=Math.min(x.start,x.end),hi=Math.max(x.start,x.end);
  assert.ok(x.values.some(v=>v>lo+3&&v<hi-3),JSON.stringify(x));
 };
 for(const [w,h,mobile] of [[1440,900,false],[390,844,true]]){
   await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});
   await send('Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:3});await wait(300);
   if(mobile){await evaluate("document.querySelector('.chat-history-toggle').click();true");await until("document.querySelector('.chat-history-dialog[open] .px-sidebar-projects')");await wait(450)}
   const rootSelector='.px-sidebar-projects',subSelector='.px-sidebar-project-entry';
   if(await evaluate("!document.querySelector('.px-sidebar-projects').open")){await evaluate("document.querySelector('.px-sidebar-projects > summary').click();true");await wait(400)}
   const closed=await measure(rootSelector),opened=await measure(rootSelector);smooth(closed,false);smooth(opened,true);
   const childClosed=await measure(subSelector),childOpen=await measure(subSelector);smooth(childClosed,false);smooth(childOpen,true);
   assert.equal(await evaluate("document.querySelector('.px-sidebar-chat-inner').inert"),false);
   assert.equal(await evaluate("document.querySelector('.px-sidebar-chat-toggle').getAttribute('aria-controls')===document.querySelector('.px-sidebar-chat-inner').id"),true);
   // Rapid reversal must settle at the requested state, never leave a ghost.
   await evaluate("new Promise(resolve=>{const d=document.querySelector('.px-sidebar-projects'),s=d.querySelector(':scope > summary');s.click();setTimeout(()=>{s.click();setTimeout(()=>{s.click();resolve(true)},55)},55)})");
   await wait(380);
   assert.equal(await evaluate("document.querySelector('.px-sidebar-projects').open"),false);
   const closedHeight=await evaluate("document.querySelector('.px-sidebar-projects').getBoundingClientRect().height");
   assert.ok(Math.abs(closedHeight-closed.end)<2);
   if(mobile){
     const point=await evaluate("(()=>{const r=document.querySelector('.px-sidebar-projects>summary').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()");
     await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point[0],y:point[1]}]});
     await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   }else{
     await evaluate("document.querySelector('.px-sidebar-projects > summary').focus();true");
     await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',text:'\r',windowsVirtualKeyCode:13});
     await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
   }
   await until("document.querySelector('.px-sidebar-projects').open");await wait(380);
   const overflow=await evaluate("document.documentElement.scrollWidth-innerWidth");assert.ok(overflow<=1,JSON.stringify({w,overflow}));
   await screenshot('projects-'+w+'.png');
   checks.push({w,root:{close:closed.values,open:opened.values},projectChats:childOpen.values,rapid:true,input:mobile?'touch':'keyboard'});
   if(mobile)await evaluate("document.querySelector('.chat-history-dialog').close();true");
 }
 // Other existing details on the projects workspace, not a synthetic DOM.
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});await send('Emulation.setTouchEmulationEnabled',{enabled:false});
 await evaluate("go('projects');true");await until("document.querySelector('.px-link-box')");await wait(300);
 await evaluate("document.querySelectorAll('.px-create-mode')[1].click();true");await until("!document.querySelector('.px-link-box').hidden");await evaluate("document.querySelectorAll('.px-create-mode')[0].click();true");await until("document.querySelector('.px-link-box').hidden");
 const linkOpen=await measure('.px-semantic'),linkClosed=await measure('.px-semantic');smooth(linkOpen,true);smooth(linkClosed,false);
 await evaluate("go('home');true");await wait(300);
 const navSelector='.studio-nav-group[data-nav-group=work]';
 if(await evaluate("document.querySelector('#studio-nav-group-work').getAttribute('aria-expanded')==='false'")){await evaluate("document.querySelector('#studio-nav-group-work').click();true");await wait(380)}
 const navClose=await measure(navSelector),navOpen=await measure(navSelector);smooth(navClose,false);smooth(navOpen,true);
 // OS-level reduced motion must bypass all transition intervals.
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await evaluate("go('chat');true");await until("document.querySelector('.px-sidebar-projects')");
 assert.equal(await evaluate("getComputedStyle(document.querySelector('.px-sidebar-projects'),'::details-content').transitionDuration"),'0s');
 const now=await evaluate("(()=>{const d=document.querySelector('.px-sidebar-projects'),h=d.getBoundingClientRect().height;d.querySelector(':scope > summary').click();return {old:h,new:d.getBoundingClientRect().height,open:d.open}})()");
 assert.ok(Math.abs(now.old-now.new)>8,JSON.stringify(now));
 assert.equal(await evaluate("getComputedStyle(document.querySelector('.studio-nav-group-panel')).transitionDuration"),'0s');
 console.log(JSON.stringify({passed:true,checks,link:linkOpen.values,nav:navOpen.values,reducedMotion:true,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(650);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
