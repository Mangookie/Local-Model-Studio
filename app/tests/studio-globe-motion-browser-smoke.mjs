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
   await evaluate("go('chat');localStorage.removeItem('studioGlobeSceneV1');go('home');true");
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
   assert.ok(nav.includes(190),JSON.stringify(nav));
   findings.push({screen:screen.width,theme:screen.theme,...v,pressOrigin:ink,transition:nav});
 }

 // Interactions are intentionally synthetic, using a local fixture and real production canvas logic.
 const interactions=[];
 for(const mobile of [false,true]){
  const width=mobile?390:1440,height=mobile?844:900;
  await send('Emulation.setDeviceMetricsOverride',{width,height,mobile,deviceScaleFactor:1});
  await send('Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:mobile?2:1});
  await evaluate("go('chat');localStorage.removeItem('studioGlobeSceneV1');go('home');document.querySelector('.particle-globe').scrollIntoView({block:'center',behavior:'instant'});true");
  await until("heroGlobe?.snapshot().running&&heroGlobe.snapshot().satellites.length===(heroGlobe.snapshot().width>=390?4:3)");
  const pick=mobile?'touch':'mouse';
  const homeCenter=await evaluate("heroGlobe.snapshot().gravity");assert.ok(mobile?homeCenter.shift===0:homeCenter.shift>20);const coreBefore=await evaluate("heroGlobe.snapshot().core");assert.ok(coreBefore.points>=130&&coreBefore.radius>0&&Math.abs(coreBefore.scale-1)<.085);
  const click=async()=>await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect();for(const t of ['pointerdown','pointerup'])h.dispatchEvent(new PointerEvent(t,{pointerId:72,pointerType:'"+pick+"',isPrimary:true,button:0,bubbles:true,clientX:r.left+heroGlobe.snapshot().gravity.homeX,clientY:r.top+heroGlobe.snapshot().gravity.homeY}));return heroGlobe.snapshot().effect})()");
  const first=await click();assert.equal(first.kind,'burst');await wait(400);
  const before=await evaluate("heroGlobe.snapshot().effect");assert.ok(before.amount>0,JSON.stringify(before));
  const coreExpanded=await evaluate("heroGlobe.snapshot().core");assert.ok(coreExpanded.radius>coreBefore.radius*1.07&&coreExpanded.scale>1.08&&coreExpanded.scale<1.3,JSON.stringify({coreBefore,coreExpanded}));
  const repeated=await click();assert.equal(repeated.kind,'burst');assert.ok(repeated.serial>before.serial&&repeated.startAmount>.05,JSON.stringify(repeated));
  const drag=await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect(),s=heroGlobe.snapshot(),x=r.left+s.gravity.homeX,y=r.top+s.gravity.homeY;const ev=(t,a,b)=>h.dispatchEvent(new PointerEvent(t,{pointerId:73,pointerType:'"+pick+"',isPrimary:true,button:0,bubbles:true,clientX:a,clientY:b}));ev('pointerdown',x,y);ev('pointermove',x+45,y+25);ev('pointerup',x+45,y+25);return {before:s,after:heroGlobe.snapshot()}})()");
  assert.ok(Math.abs(drag.after.targetYaw-drag.before.targetYaw)>.1);
  await wait(350);const orb=await evaluate("heroGlobe.snapshot()");assert.ok(Math.abs(orb.orbitTurn-drag.before.orbitTurn)>.1);assert.ok(Math.abs(orb.orbitPitch-drag.before.orbitPitch)>.03);
  assert.equal(orb.labels.length,orb.width>=390?6:4);assert.ok(orb.labels.every(l=>l.x>=0&&l.y>=0&&l.x+l.w<=orb.width+1&&l.y+l.h<=orb.height+1));
  await until("!heroGlobe.snapshot().effect&&Math.abs(heroGlobe.snapshot().core.scale-1)<.085",5000);
  const coreSettled=await evaluate("heroGlobe.snapshot().core");assert.ok(Math.abs(coreSettled.radius-coreBefore.radius)<coreBefore.radius*.10);
  // A safe point along the edge selects the existing crush gesture, not a label.
  const crush=await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect(),s=heroGlobe.snapshot();const candidate=Array.from({length:24},(_,i)=>({x:s.gravity.homeX+Math.cos(i*Math.PI/12)*s.radius*.92,y:s.gravity.homeY+Math.sin(i*Math.PI/12)*s.radius*.92})).find(p=>!s.labels.some(l=>p.x>=l.x&&p.x<=l.x+l.w&&p.y>=l.y&&p.y<=l.y+l.h)&&!s.satellites.some(v=>Math.hypot(v.x-p.x,v.y-p.y)<=v.r));if(!candidate)return null;for(const t of ['pointerdown','pointerup'])h.dispatchEvent(new PointerEvent(t,{pointerId:77,pointerType:'"+pick+"',isPrimary:true,button:0,bubbles:true,clientX:r.left+candidate.x,clientY:r.top+candidate.y}));return {effect:heroGlobe.snapshot().effect,core:s.core,target:candidate}})()");
  assert.equal(crush?.effect?.kind,'crush');await wait(400);
  const compressionState=await evaluate("heroGlobe.snapshot()"),coreCompressed=compressionState.core;
  assert.ok(coreCompressed.radius<crush.core.radius*.80&&coreCompressed.scale<.85,JSON.stringify({crush,coreCompressed}));
  const dx=coreCompressed.x-crush.core.x,dy=coreCompressed.y-crush.core.y,tx=crush.target.x-crush.core.x,ty=crush.target.y-crush.core.y;
  assert.ok(Math.hypot(dx,dy)>crush.core.radius*.25&&(dx*tx+dy*ty)/(Math.hypot(dx,dy)*Math.hypot(tx,ty))>.8,JSON.stringify({dx,dy,tx,ty}));
  const attraction=compressionState.satellites.map(v=>({index:v.index,pull:v.attraction,rest:Math.hypot(v.restX-v.targetX,v.restY-v.targetY),actual:Math.hypot(v.x-v.targetX,v.y-v.targetY)}));
  assert.ok(attraction.every(v=>v.pull>.15)&&attraction.reduce((n,v)=>n+v.actual,0)<attraction.reduce((n,v)=>n+v.rest,0)*.83,JSON.stringify(attraction));
  assert.ok(compressionState.orbitGeometry.every(g=>g.pull>.15&&g.rx<g.baseRx*.85&&g.ry<g.baseRy*.85&&(g.cx-crush.core.x)*tx+(g.cy-crush.core.y)*ty>0));
  const labelsDuring=compressionState.labels,dist=(a,b)=>Math.hypot(a,b);
  const labelAttraction=labelsDuring.map(l=>({name:l.name,rest:dist(l.restAnchorX+l.w/2-l.targetX,l.restAnchorY+l.h/2-l.targetY),anchor:dist(l.anchorX+l.w/2-l.targetX,l.anchorY+l.h/2-l.targetY),actual:dist(l.x+l.w/2-l.targetX,l.y+l.h/2-l.targetY)}));
  assert.ok(labelAttraction.reduce((n,l)=>n+l.anchor,0)<labelAttraction.reduce((n,l)=>n+l.rest,0)*.85&&labelAttraction.reduce((n,l)=>n+l.actual,0)<labelAttraction.reduce((n,l)=>n+l.rest,0)*.94,JSON.stringify(labelAttraction));
  assert.ok(labelsDuring.every((a,i)=>a.x>=0&&a.y>=0&&a.x+a.w<=compressionState.width+1&&a.y+a.h<=compressionState.height+1&&!labelsDuring.slice(i+1).some(b=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y)));
  const compressionShot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'compression-'+width+'.png'),Buffer.from(compressionShot.data,'base64'));
  await until("!heroGlobe.snapshot().effect&&Math.abs(heroGlobe.snapshot().core.scale-1)<.085",5000);
  await until("heroGlobe.snapshot().satellites.every(v=>v.attraction===0)&&heroGlobe.snapshot().labels.every(v=>v.pull===0)",2000);
  const centeredScene=await evaluate("heroGlobe.snapshot()"),centered=centeredScene.core;assert.ok(Math.hypot(centered.x-centeredScene.gravity.homeX-centeredScene.gravity.x,centered.y-centeredScene.gravity.homeY-centeredScene.gravity.y)<1);assert.ok(centeredScene.satellites.every(v=>v.attraction===0&&Math.hypot(v.x-v.restX,v.y-v.restY)<1));assert.ok(centeredScene.orbitGeometry.every(g=>g.pull===0&&g.rx===g.baseRx&&g.ry===g.baseRy)&&centeredScene.labels.every(l=>l.pull===0&&Math.hypot(l.anchorX-l.restAnchorX,l.anchorY-l.restAnchorY)<1));
  await evaluate("go('chat');localStorage.removeItem('studioGlobeSceneV1');go('home');document.querySelector('.particle-globe').scrollIntoView({block:'center',behavior:'instant'});true");
  await until("heroGlobe?.snapshot().running&&heroGlobe.snapshot().satellites.length===(heroGlobe.snapshot().width>=390?4:3)");
  const rock=await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect(),s=heroGlobe.snapshot(),v=s.satellites.find(a=>Math.hypot(a.x-s.gravity.homeX,a.y-s.gravity.homeY)>s.radius*.7&&!s.labels.some(l=>a.x>=l.x&&a.x<=l.x+l.w&&a.y>=l.y&&a.y<=l.y+l.h));if(!v)return null;const ev=(t,x,y)=>h.dispatchEvent(new PointerEvent(t,{pointerId:74,pointerType:'"+pick+"',isPrimary:true,button:0,bubbles:true,clientX:r.left+x,clientY:r.top+y}));ev('pointerdown',v.x,v.y);ev('pointermove',v.x+24,v.y+10);ev('pointerup',v.x+24,v.y+10);return {idx:v.index,turn:v.turnYaw,orbit:s.orbitTurn,pitch:s.orbitPitch}})()");
  assert.ok(rock,'a visible unobstructed satellite must be available');await wait(350);
  const afterRock=await evaluate("heroGlobe.snapshot()");const rotated=afterRock.satellites.find(s=>s.index===rock.idx);assert.ok(Math.abs(rotated.turnYaw-rock.turn)>.1,JSON.stringify({rock,rotated}));assert.ok(Math.abs(afterRock.orbitTurn-rock.orbit)<.04&&Math.abs(afterRock.orbitPitch-rock.pitch)<.04);
  const mini=await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect(),s=heroGlobe.snapshot(),v=s.satellites.find(a=>Math.hypot(a.x-s.gravity.homeX,a.y-s.gravity.homeY)>s.radius*.7&&!s.labels.some(l=>a.x>=l.x&&a.x<=l.x+l.w&&a.y>=l.y&&a.y<=l.y+l.h));if(!v)return null;for(const t of ['pointerdown','pointerup'])h.dispatchEvent(new PointerEvent(t,{pointerId:75,pointerType:'"+pick+"',isPrimary:true,button:0,bubbles:true,clientX:r.left+v.x,clientY:r.top+v.y}));return {index:v.index,radius:v.coreRadius,central:s.core.scale,effect:heroGlobe.snapshot().effect}})()");
  assert.ok(mini?.radius>0&&mini.effect?.kind==='rock',JSON.stringify(mini));await wait(400);
  const miniAfter=await evaluate("heroGlobe.snapshot()");
  const miniExpanded=miniAfter.satellites.find(s=>s.index===mini.index).coreRadius;
  assert.ok(miniExpanded>mini.radius*1.07&&Math.abs(miniAfter.core.scale-mini.central)<.085,JSON.stringify({mini,miniExpanded,main:miniAfter.core.scale}));
  await until("!heroGlobe.snapshot().effect",5000);
  const solarBefore=await evaluate("heroGlobe.snapshot()");
  const sunClick=await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect(),sun=heroGlobe.snapshot().celestials.sun;for(const t of ['pointerdown','pointerup'])h.dispatchEvent(new PointerEvent(t,{pointerId:78,pointerType:'"+pick+"',isPrimary:true,button:0,bubbles:true,clientX:r.left+sun.x,clientY:r.top+sun.y}));return heroGlobe.snapshot().effect})()");
  assert.equal(sunClick.kind,'gravity');
  await until("heroGlobe.snapshot().gravity.amount===1&&!heroGlobe.snapshot().gravity.transitioning",4500);
  const solarAfter=await evaluate("heroGlobe.snapshot()"),sun=solarAfter.celestials.sun,grav=solarAfter.gravity;
  assert.ok(Math.hypot(sun.x-solarBefore.gravity.homeX,sun.y-solarBefore.gravity.homeY)<1);
  const main=solarAfter.celestials.mainOrbit,orbitPoint=(o,a)=>({x:o.cx+Math.cos(a)*o.rx*Math.cos(o.rotation)-Math.sin(a)*o.ry*Math.sin(o.rotation),y:o.cy+Math.cos(a)*o.rx*Math.sin(o.rotation)+Math.sin(a)*o.ry*Math.cos(o.rotation)});
  const onOrbit=orbitPoint(main,main.phase);assert.ok(Math.hypot(solarAfter.core.x-onOrbit.x,solarAfter.core.y-onOrbit.y)<1);
  assert.ok(main.cx===sun.x&&main.cy===sun.y&&main.rx>main.ry&&main.ry>sun.r+solarAfter.radius);
  assert.ok(Math.abs(solarAfter.radius-Math.min(solarBefore.radius*.32,solarBefore.width*.14*.53,solarBefore.height*.15*.54)/3)<.01&&sun.r>solarBefore.celestials.sun.r*2&&sun.points>100);
  assert.equal(sun.layers.length,3);assert.ok(sun.layers.every((l,i)=>l.radius>0&&l.radius<sun.r&&(i===0||l.radius<sun.layers[i-1].radius)));
  for(const state of [solarBefore,solarAfter])assert.ok(state.celestials.planets.every(p=>p.orbit.distanceScale===5.5&&p.orbit.worldRx>=p.orbit.rx&&p.orbit.worldRy>=p.orbit.ry&&p.orbit.cx===state.celestials.sun.x&&p.orbit.cy===state.celestials.sun.y&&Math.hypot(p.x-orbitPoint(p.orbit,p.orbit.angle).x,p.y-orbitPoint(p.orbit,p.orbit.angle).y)<1));
  assert.ok(solarAfter.orbitGeometry.every(g=>Math.hypot(g.cx-solarAfter.core.x,g.cy-solarAfter.core.y)<1));
  assert.ok(solarAfter.celestials.planets.every((p,i)=>p.r===solarBefore.celestials.planets[i].r&&p.orbit.rx===solarBefore.celestials.planets[i].orbit.rx&&p.orbit.ry===solarBefore.celestials.planets[i].orbit.ry&&p.orbit.rotation===solarBefore.celestials.planets[i].orbit.rotation));
  assert.ok(solarAfter.celestials.planets.every(p=>p.visible));
  assert.ok(new Set(solarAfter.celestials.planets.map(p=>p.r)).size===solarAfter.celestials.planets.length&&new Set(solarAfter.celestials.planets.map(p=>p.orbit.rotation)).size===solarAfter.celestials.planets.length);

  assert.ok(solarAfter.labels.every(l=>l.x>=0&&l.y>=0&&l.x+l.w<=solarAfter.width&&l.y+l.h<=solarAfter.height));
  const swapShot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'solar-focus-'+width+'.png'),Buffer.from(swapShot.data,'base64'));
  // More than the old auto-return duration: the view must remain on the Sun.
  await wait(5700);assert.equal(await evaluate("heroGlobe.snapshot().gravity.amount"),1);
  const travelled=await evaluate("heroGlobe.snapshot()"),at=orbitPoint(travelled.celestials.mainOrbit,travelled.celestials.mainOrbit.phase);
  assert.ok(Math.hypot(travelled.core.x-at.x,travelled.core.y-at.y)<1&&Math.hypot(travelled.core.x-solarAfter.core.x,travelled.core.y-solarAfter.core.y)>8);
  const tapBody=async(body)=>await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect(),s=heroGlobe.snapshot(),v="+(body==='sun'?'s.celestials.sun':'s.core')+";for(const t of ['pointerdown','pointerup'])h.dispatchEvent(new PointerEvent(t,{pointerId:79,pointerType:'"+pick+"',isPrimary:true,button:0,bubbles:true,clientX:r.left+v.x,clientY:r.top+v.y}));return heroGlobe.snapshot().gravity})()");
  const calm=await evaluate("heroGlobe.snapshot()");await tapBody('sun');await wait(420);
  const flare=await evaluate("heroGlobe.snapshot()");assert.equal(flare.gravity.amount,1);assert.equal(flare.effect.kind,'sun-burst');assert.ok(flare.celestials.sun.burst>.3&&flare.celestials.sun.layers.every((l,i)=>l.radius>calm.celestials.sun.layers[i].radius*1.06));assert.ok(Math.abs(flare.core.scale-calm.core.scale)<.08);
  await until("!heroGlobe.snapshot().activeEffects.some(e=>e.kind==='sun-burst')",4000);
  const sunRest=await evaluate("heroGlobe.snapshot()");
  const edge=await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect(),s=heroGlobe.snapshot().celestials.sun;for(const t of ['pointerdown','pointerup'])h.dispatchEvent(new PointerEvent(t,{pointerId:84,pointerType:'"+pick+"',isPrimary:true,button:0,bubbles:true,clientX:r.left+s.x+s.baseR*.9,clientY:r.top+s.y}));return heroGlobe.snapshot().effect})()");
  assert.equal(edge.kind,'sun-crush');await wait(420);
  const compressedSun=await evaluate("heroGlobe.snapshot()"),body=compressedSun.celestials.sun;
  assert.ok(body.crush>.3&&body.r<sunRest.celestials.sun.r*.84&&body.x>body.restX+body.baseR*.08&&body.layers.every((l,i)=>l.radius<sunRest.celestials.sun.layers[i].radius*.85&&l.x===body.x));
  assert.ok(compressedSun.celestials.planets.every((p,i)=>p.orbit.rx===sunRest.celestials.planets[i].orbit.rx&&p.orbit.ry===sunRest.celestials.planets[i].orbit.ry&&p.orbit.cx===sunRest.celestials.planets[i].orbit.cx&&p.orbit.cy===sunRest.celestials.planets[i].orbit.cy));assert.ok(compressedSun.celestials.mainOrbit.rx===sunRest.celestials.mainOrbit.rx&&compressedSun.celestials.mainOrbit.ry===sunRest.celestials.mainOrbit.ry&&compressedSun.celestials.mainOrbit.cx===sunRest.celestials.mainOrbit.cx&&compressedSun.celestials.mainOrbit.cy===sunRest.celestials.mainOrbit.cy);
  const sunShot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'sun-crush-'+width+'.png'),Buffer.from(sunShot.data,'base64'));
  await until("!heroGlobe.snapshot().activeEffects.some(e=>e.kind==='sun-crush')",4000);
  assert.equal(await evaluate("heroGlobe.snapshot().gravity.amount"),1);
  await tapBody('planet');await wait(600);assert.equal(await evaluate("heroGlobe.snapshot().gravity.amount"),1);
  await tapBody('planet');await wait(100);await tapBody('planet');
  await until("heroGlobe.snapshot().gravity.amount===0&&!heroGlobe.snapshot().gravity.transitioning",4500);
  const solarSettled=await evaluate("heroGlobe.snapshot()");assert.ok(Math.hypot(solarSettled.gravity.x,solarSettled.gravity.y)<1&&Math.abs(solarSettled.radius-solarBefore.radius)<1);
  assert.ok(Math.hypot(solarSettled.celestials.sun.x-solarBefore.celestials.sun.x,solarSettled.celestials.sun.y-solarBefore.celestials.sun.y)<1);
  await until("(()=>{const s=heroGlobe.snapshot();return s.labels.length>0&&s.labels.every((a,i)=>Math.hypot(a.x-a.anchorX,a.y-a.anchorY)<60&&!s.labels.slice(i+1).some(b=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y))})()",4500);
  const returnShot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'solar-return-'+width+'.png'),Buffer.from(returnShot.data,'base64'));
  interactions.push({width,mobile,gravity:grav,coreBefore,coreExpanded,coreSettled,coreCompressed,attraction,labelAttraction,miniCoreBefore:mini.radius,miniCoreExpanded:miniExpanded,repeatedStart:repeated.startAmount,orbitTurn:orb.orbitTurn,orbitPitch:orb.orbitPitch,rockYaw:rotated.turnYaw,orbitUnchanged:afterRock.orbitTurn,drawMeanMs:afterRock.drawAverage,labels:orb.labels.length});
 }
 console.log(JSON.stringify({interactions}));

 // Refresh both during and after an exchange, preserve the selected view,
 // independent world definitions and orbital phase across reload and navigation.
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});
 await evaluate("go('chat');localStorage.removeItem('studioGlobeSceneV1');go('home');true");
 await until("heroGlobe?.snapshot().running");
 const switchView=()=>evaluate("(()=>{const h=document.querySelector('.particle-globe');h.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyG',key:'g',bubbles:true}));return heroGlobe.snapshot().gravity})()");
 const reloadHome=async()=>{
   await send('Page.reload');await wait(500);
   const end=Date.now()+12000;while(Date.now()<end){try{if(await evaluate("document.readyState==='complete'&&typeof heroGlobe!=='undefined'&&heroGlobe?.snapshot().running&&heroGlobe.snapshot().frames>=1"))return}catch{}await wait(200)}throw Error('home did not reload');
 };
 await switchView();await reloadHome();
 let restored=await evaluate("heroGlobe.snapshot()");assert.equal(restored.gravity.focused,true);assert.equal(restored.gravity.amount,1);assert.equal(restored.gravity.transitioning,false);
 await wait(900);
 const beforeReload=await evaluate("heroGlobe.snapshot()");
 await reloadHome();
 restored=await evaluate("heroGlobe.snapshot()");
 assert.equal(restored.gravity.focused,true);assert.equal(restored.gravity.amount,1);
 assert.ok(Math.abs(restored.celestials.mainOrbit.phase-beforeReload.celestials.mainOrbit.phase)<.16);
 assert.deepEqual(restored.celestials.planets.map(p=>[p.r,p.orbit.rx,p.orbit.ry,p.orbit.rotation]),beforeReload.celestials.planets.map(p=>[p.r,p.orbit.rx,p.orbit.ry,p.orbit.rotation]));
 assert.ok(restored.celestials.planets.every((p,i)=>Math.abs(p.orbit.angle-beforeReload.celestials.planets[i].orbit.angle)<.15));
 await evaluate("go('chat');go('home');true");await until("heroGlobe?.snapshot().running&&heroGlobe.snapshot().gravity.amount===1");
 await switchView();await reloadHome();assert.equal(await evaluate("heroGlobe.snapshot().gravity.focused"),false);assert.equal(await evaluate("heroGlobe.snapshot().gravity.amount"),0);
 await evaluate("go('chat');localStorage.setItem('studioGlobeSceneV1','not valid JSON');go('home');true");
 await until("heroGlobe?.snapshot().running");assert.equal(await evaluate("heroGlobe.snapshot().gravity.focused"),false);
 console.log('scene persistence: immediate reload; settled sun; preserved phase and worlds; navigation; return; invalid data passed');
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