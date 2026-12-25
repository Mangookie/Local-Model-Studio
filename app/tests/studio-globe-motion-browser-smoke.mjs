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

 const findings=[],issues=[];
 const layouts=[{width:1440,height:900,mobile:false,theme:'dark'},{width:1024,height:740,mobile:false,theme:'light'},{width:390,height:844,mobile:true,theme:'dark'},{width:320,height:680,mobile:true,theme:'light'}];
 for(const screen of layouts){
   await send('Emulation.setDeviceMetricsOverride',{width:screen.width,height:screen.height,deviceScaleFactor:1,mobile:screen.mobile});
   await send('Emulation.setTouchEmulationEnabled',{enabled:screen.mobile,maxTouchPoints:screen.mobile?2:1});
   await evaluate("document.documentElement.classList.toggle('light',"+String(screen.theme==='light')+");document.documentElement.dataset.resolvedTheme="+JSON.stringify(screen.theme)+";true");
   await evaluate("go('chat');go('home');true");
   await until("heroGlobe&&document.querySelector('.particle-canvas')");
   await wait(430);
   const v=await evaluate("(()=>{const h=document.querySelector('.premium-hero'),g=h.querySelector('.particle-globe'),c=g.querySelector('canvas'),s=getComputedStyle(g),p=getComputedStyle(g,'::before'),r=g.getBoundingClientRect();return {size:[r.width,r.height],before:p.display,content:p.content,canvas:getComputedStyle(c).backgroundColor,globe:s.backgroundColor,hero:getComputedStyle(h).backgroundImage,particleCount:heroGlobe.snapshot().points,running:heroGlobe.snapshot().running}})()");
   assert.ok(v.size[0]>140&&v.size[1]>150,JSON.stringify(v));
   assert.ok(v.before==='none'&&v.content==='none',JSON.stringify(v));
   assert.equal(v.canvas,'rgba(0, 0, 0, 0)');
   assert.equal(v.globe,'rgba(0, 0, 0, 0)');
   assert.ok(v.hero.includes('radial-gradient'));
   assert.ok(v.particleCount>=600);
   const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'hero-'+screen.width+'.png'),Buffer.from(shot.data,'base64'));
   if(screen.mobile){await evaluate("document.querySelector('#mobile-nav-toggle').click();true");await wait(300);}
   const button=await evaluate("(()=>{const b=document.querySelector('[data-page=chat]');const r=b.getBoundingClientRect();return {x:r.x+r.width*.65,y:r.y+r.height*.35}})()");
   await evaluate("(()=>{const b=document.querySelector('[data-page=chat]');b.dispatchEvent(new PointerEvent('pointerdown',{button:0,isPrimary:true,bubbles:true,clientX:"+button.x+",clientY:"+button.y+"}));return true})()");
   const ink=await evaluate("(()=>{const i=document.querySelector('[data-page=chat]>.studio-press-ink');if(!i)return null;return {x:i.style.getPropertyValue('--press-x'),y:i.style.getPropertyValue('--press-y'),animation:getComputedStyle(i,'::before').animationName,hidden:i.getAttribute('aria-hidden')}})()");
   assert.ok(ink&&ink.animation==='studioInkPulse'&&ink.hidden==='true',JSON.stringify(ink));
   assert.ok(Math.abs(parseFloat(ink.x)-65)<2&&Math.abs(parseFloat(ink.y)-35)<2,JSON.stringify(ink));
   await evaluate("(()=>{const b=document.querySelector('[data-page=chat]');b.dispatchEvent(new PointerEvent('pointerdown',{button:0,isPrimary:true,bubbles:true,clientX:"+button.x+",clientY:"+button.y+"}));return true})()");
   assert.equal(await evaluate("document.querySelectorAll('[data-page=chat]>.studio-press-ink').length"),1);
   await wait(650);assert.equal(await evaluate("document.querySelectorAll('.studio-press-ink').length"),0);
   const nav=await evaluate("(()=>{go('chat');return workspace.getAnimations().map(a=>a.effect.getTiming().duration)})()");
   assert.ok(nav.includes(290),JSON.stringify(nav));
   findings.push({screen:screen.width,theme:screen.theme,...v,pressOrigin:ink,transition:nav});
 }

 // Interactions are intentionally synthetic, using a local fixture and real production canvas logic.
 const interactions=[];
 for(const mobile of [false,true]){
  const width=mobile?390:1440,height=mobile?844:900;
  await send('Emulation.setDeviceMetricsOverride',{width,height,mobile,deviceScaleFactor:1});
  await send('Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:mobile?2:1});
  await evaluate("go('chat');go('home');document.querySelector('.particle-globe').scrollIntoView({block:'center',behavior:'instant'});true");
  await until("heroGlobe?.snapshot().running&&heroGlobe.snapshot().satellites.length===(heroGlobe.snapshot().width>=390?4:3)");
  const pick=mobile?'touch':'mouse';
  const click=async()=>await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect();for(const t of ['pointerdown','pointerup'])h.dispatchEvent(new PointerEvent(t,{pointerId:72,pointerType:'"+pick+"',isPrimary:true,button:0,bubbles:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2}));return heroGlobe.snapshot().effect})()");
  const first=await click();assert.equal(first.kind,'burst');await wait(400);
  const before=await evaluate("heroGlobe.snapshot().effect");assert.ok(before.amount>0,JSON.stringify(before));
  const repeated=await click();assert.equal(repeated.kind,'burst');assert.ok(repeated.serial>before.serial&&repeated.startAmount>.05,JSON.stringify(repeated));
  const drag=await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect(),s=heroGlobe.snapshot(),x=r.left+s.width/2,y=r.top+s.height/2;const ev=(t,a,b)=>h.dispatchEvent(new PointerEvent(t,{pointerId:73,pointerType:'"+pick+"',isPrimary:true,button:0,bubbles:true,clientX:a,clientY:b}));ev('pointerdown',x,y);ev('pointermove',x+45,y+25);ev('pointerup',x+45,y+25);return {before:s,after:heroGlobe.snapshot()}})()");
  assert.ok(Math.abs(drag.after.targetYaw-drag.before.targetYaw)>.1);
  await wait(350);const orb=await evaluate("heroGlobe.snapshot()");assert.ok(Math.abs(orb.orbitTurn-drag.before.orbitTurn)>.1);assert.ok(Math.abs(orb.orbitPitch-drag.before.orbitPitch)>.03);
  assert.equal(orb.labels.length,orb.width>=390?6:4);assert.ok(orb.labels.every(l=>l.x>=0&&l.y>=0&&l.x+l.w<=orb.width+1&&l.y+l.h<=orb.height+1));
  await evaluate("go('chat');go('home');document.querySelector('.particle-globe').scrollIntoView({block:'center',behavior:'instant'});true");
  await until("heroGlobe?.snapshot().running&&heroGlobe.snapshot().satellites.length===(heroGlobe.snapshot().width>=390?4:3)");
  const rock=await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect(),s=heroGlobe.snapshot(),v=s.satellites.find(a=>Math.hypot(a.x-s.width/2,a.y-s.height/2)>s.radius*.7&&!s.labels.some(l=>a.x>=l.x&&a.x<=l.x+l.w&&a.y>=l.y&&a.y<=l.y+l.h));if(!v)return null;const ev=(t,x,y)=>h.dispatchEvent(new PointerEvent(t,{pointerId:74,pointerType:'"+pick+"',isPrimary:true,button:0,bubbles:true,clientX:r.left+x,clientY:r.top+y}));ev('pointerdown',v.x,v.y);ev('pointermove',v.x+24,v.y+10);ev('pointerup',v.x+24,v.y+10);return {idx:v.index,turn:v.turnYaw,orbit:s.orbitTurn,pitch:s.orbitPitch}})()");
  assert.ok(rock,'a visible unobstructed satellite must be available');await wait(350);
  const afterRock=await evaluate("heroGlobe.snapshot()");const rotated=afterRock.satellites.find(s=>s.index===rock.idx);assert.ok(Math.abs(rotated.turnYaw-rock.turn)>.1,JSON.stringify({rock,rotated}));assert.ok(Math.abs(afterRock.orbitTurn-rock.orbit)<.04&&Math.abs(afterRock.orbitPitch-rock.pitch)<.04);
  interactions.push({width,mobile,repeatedStart:repeated.startAmount,orbitTurn:orb.orbitTurn,orbitPitch:orb.orbitPitch,rockYaw:rotated.turnYaw,orbitUnchanged:afterRock.orbitTurn,drawMeanMs:afterRock.drawAverage,labels:orb.labels.length});
 }
 console.log(JSON.stringify({interactions}));

 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await wait(200);
 const reduced=await evaluate("(()=>{go('home');const b=document.querySelector('[data-page=chat]');b.dispatchEvent(new PointerEvent('pointerdown',{button:0,isPrimary:true,bubbles:true,clientX:5,clientY:5}));return {inks:document.querySelectorAll('.studio-press-ink').length,animations:workspace.getAnimations().length}})()");
 assert.deepEqual(reduced,{inks:0,animations:0});
 console.log(JSON.stringify({findings,reduced,screenshots:temp},null,2));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}