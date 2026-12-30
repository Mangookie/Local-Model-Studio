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
 await until("window.StudioCosmosFullscreen&&document.querySelector('.particle-canvas')");
 const tap=(mobile=false,drag=false)=>evaluate(`(()=>{
   const h=document.querySelector('dialog.studio-cosmos-fullscreen .particle-globe')||document.querySelector('.particle-globe:not(.studio-cosmos-placeholder)');
   const r=h.getBoundingClientRect(),x=r.left+r.width*.025,y=r.top+r.height*.04;
   const opts={bubbles:true,button:0,pointerId:73,isPrimary:true,pointerType:'${mobile?'touch':'mouse'}'};
   h.dispatchEvent(new PointerEvent('pointerdown',{...opts,clientX:x,clientY:y}));
   if(${drag})h.dispatchEvent(new PointerEvent('pointermove',{...opts,clientX:x+60,clientY:y+20}));
   h.dispatchEvent(new PointerEvent('pointerup',{...opts,clientX:x+(${drag}?60:0),clientY:y+(${drag}?20:0)}));return true;
 })()`);
 const escape=async()=>{await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})};
 const assertPure=async()=>{
   const pure=await evaluate("(()=>{const d=document.querySelector('dialog.studio-cosmos-fullscreen');return {labels:heroGlobe.snapshot().labels.length,controls:d.querySelectorAll('button,.studio-cosmos-hint').length,text:d.innerText.trim(),stored:localStorage.getItem('studioCosmosFullscreen')}})()");
   assert.deepEqual(pure,{labels:0,controls:0,text:'',stored:'true'});
 };
 const doubleTap=async mobile=>{await tap(mobile);await tap(mobile)};
 const results=[];
 for(const layout of [{width:1440,height:900,mobile:false},{width:390,height:844,mobile:true}]) {
   await send('Emulation.setDeviceMetricsOverride',{...layout,deviceScaleFactor:1});
   await evaluate("go('chat');go('home');document.querySelector('.particle-globe').scrollIntoView({block:'center',behavior:'instant'});true");
   await until("typeof heroGlobe!=='undefined'&&heroGlobe&&heroGlobe.snapshot().running&&heroGlobe.snapshot().labels.length>0");await wait(300);
   await evaluate("window.originalCosmosCanvas=document.querySelector('.particle-canvas');true");
   const footer=await evaluate("(()=>{const e=document.querySelector('.planet-meta'),r=e.getBoundingClientRect(),a=e.querySelector('.planet-kicker'),b=e.querySelector('.planet-readout'),h=[...e.querySelectorAll('.planet-hint-copy')].find(x=>getComputedStyle(x).display!=='none'),c=h.querySelector('strong'),d=h.querySelector('small'),i=e.querySelector('.planet-hint .line-icon'),box=x=>{const b=x.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height}};return {r:box(e),a:box(a),b:box(b),c:box(c),d:box(d),icon:box(i),overflow:e.scrollWidth>e.clientWidth+1}})()");
   assert.equal(footer.overflow,false,JSON.stringify(footer));
   if(Math.abs(footer.a.y-footer.c.y)<5){assert.ok(Math.abs(footer.a.y-footer.c.y)<1&&Math.abs(footer.b.y-footer.d.y)<1,JSON.stringify(footer));}
   else assert.ok(layout.mobile&&footer.c.y>=footer.b.y+footer.b.h-1,JSON.stringify(footer));
   if(footer.icon.h)assert.ok(Math.abs((footer.icon.y+footer.icon.h/2)-(footer.c.y+(footer.d.y+footer.d.h-footer.c.y)/2))<1,JSON.stringify(footer));
   const normalShot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'cosmos-footer-'+layout.width+'.png'),Buffer.from(normalShot.data,'base64'));
   await tap(layout.mobile,true);
   assert.equal(await evaluate("Boolean(document.querySelector('dialog.studio-cosmos-fullscreen'))"),false,'drag must not expand');
   await tap(layout.mobile);
   assert.equal(await evaluate("Boolean(document.querySelector('dialog.studio-cosmos-fullscreen'))"),false,'one empty tap must not expand');
   await wait(480);
   await tap(layout.mobile);
   assert.equal(await evaluate("Boolean(document.querySelector('dialog.studio-cosmos-fullscreen'))"),false,'separated empty taps must not expand');
   await tap(layout.mobile);
   await until("document.querySelector('dialog.studio-cosmos-fullscreen.is-expanded')");
   await wait(660);
   const expanded=await evaluate("(()=>{const d=document.querySelector('dialog.studio-cosmos-fullscreen'),h=d.querySelector('.particle-globe'),r=h.getBoundingClientRect();return {width:r.width,height:r.height,viewport:[innerWidth,innerHeight],same:document.querySelector('.particle-canvas')===originalCosmosCanvas,canvasCount:document.querySelectorAll('.particle-canvas').length,dialog:d.open,frames:heroGlobe.snapshot().frames}})()");
   assert.ok(expanded.same&&expanded.dialog&&expanded.canvasCount===1,JSON.stringify(expanded));
   assert.ok(Math.abs(expanded.width-expanded.viewport[0])<2&&Math.abs(expanded.height-expanded.viewport[1])<2,JSON.stringify(expanded));
   await assertPure();
   await evaluate("(()=>{const c=document.querySelector('.particle-canvas').getContext('2d'),original=c.fillText;window.cosmosTextPaints=0;c.fillText=function(...args){window.cosmosTextPaints++;return original.apply(this,args)};return true})()");
   await wait(180);assert.equal(await evaluate('cosmosTextPaints'),0,'fullscreen must not paint any text on the canvas');
   const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'cosmos-'+layout.width+'.png'),Buffer.from(shot.data,'base64'));
   await tap(layout.mobile);
   assert.ok(await evaluate("Boolean(document.querySelector('dialog.studio-cosmos-fullscreen'))"),'first empty-space click must remain expanded');
   await tap(layout.mobile);
   await until("!document.querySelector('dialog.studio-cosmos-fullscreen')");
   assert.equal(await evaluate("document.querySelector('.particle-canvas')===originalCosmosCanvas"),true);
   await until("heroGlobe.snapshot().labels.length>0&&cosmosTextPaints>0");
   assert.equal(await evaluate("localStorage.getItem('studioCosmosFullscreen')"),'false');
   await doubleTap(layout.mobile);await until("document.querySelector('dialog.studio-cosmos-fullscreen.is-expanded')");
   await wait(580);
   await send('Page.reload');
   await until("document.querySelector('dialog.studio-cosmos-fullscreen.is-expanded')&&typeof heroGlobe!=='undefined'&&heroGlobe.snapshot().fullProgress===1");await assertPure();
   await evaluate("go('chat');true");await until("!document.querySelector('dialog.studio-cosmos-fullscreen')");
   assert.equal(await evaluate("localStorage.getItem('studioCosmosFullscreen')"),'true','leaving Home must not clear view preference');
   await evaluate("go('home');true");await until("document.querySelector('dialog.studio-cosmos-fullscreen.is-expanded')&&heroGlobe.snapshot().fullProgress===1");await assertPure();
   await evaluate("window.originalCosmosCanvas=document.querySelector('.particle-canvas');true");
   await escape();
   await until("!document.querySelector('dialog.studio-cosmos-fullscreen')");
   assert.equal(await evaluate("document.querySelector('.particle-canvas')===originalCosmosCanvas"),true);
   assert.equal(await evaluate("localStorage.getItem('studioCosmosFullscreen')"),'false');
   await send('Page.reload');await until("typeof heroGlobe!=='undefined'&&heroGlobe&&heroGlobe.snapshot().running&&heroGlobe.snapshot().labels.length>0");
   assert.equal(await evaluate("Boolean(document.querySelector('dialog.studio-cosmos-fullscreen'))"),false,'normal choice must survive reload');
   results.push({layout,expanded,persisted:true,pure:true,footer,doubleTapOnly:true});
 }
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await evaluate("window.originalCosmosCanvas=document.querySelector('.particle-canvas');true");
 await tap(true);assert.equal(await evaluate("Boolean(document.querySelector('dialog.studio-cosmos-fullscreen'))"),false);await tap(true);
 await until("document.querySelector('dialog.studio-cosmos-fullscreen.is-expanded')");
 await assertPure();await escape();
 await until("!document.querySelector('dialog.studio-cosmos-fullscreen')");
 assert.equal(await evaluate("document.querySelector('.particle-canvas')===originalCosmosCanvas"),true);
 console.log(JSON.stringify({results,reducedMotion:true,screenshots:temp},null,2));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
