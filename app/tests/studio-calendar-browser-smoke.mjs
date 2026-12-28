import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-calendar-smoke-')),profile=path.join(temp,'profile');
import {startFixture} from './studio-browser-fixture.mjs';
const {server,base,setFreeGiB}=await startFixture(root);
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


 const dates=[
  [12,31,'winter','',false],[1,1,'newyear','newyear',true],[1,2,'newyear','newyear',false],[1,9,'newyear','newyear',false],[1,10,'winter','',false],
  [2,3,'hearts','hearts',false],[2,23,'fireworks-feb','fireworks-feb',false],[2,24,'winter','',false],
  [3,1,'spring-start','spring-start',false],[3,8,'roses','roses',false],[3,9,'spring','',false],
  [5,9,'fireworks-may','fireworks-may',false],[6,1,'summer','',false],[6,19,'hearts','hearts',false],[6,20,'summer','',false],[9,1,'autumn','',false],[12,1,'winter','',false],[12,21,'world-end','world-end',false],[12,22,'winter','',false]
 ];
 await evaluate("window.NativeDate=Date;window.virtualLocalDate=null;window.virtualStarted=null;window.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:virtualLocalDate===null?[]:[virtualLocalDate+(virtualStarted===null?0:NativeDate.now()-virtualStarted)]))}static now(){return NativeDate.now()}};true");
 const checks=[];
 const showDate=async(month,day,hour=12)=>{await evaluate("window.virtualStarted=null;window.virtualLocalDate=new NativeDate(2027,"+(month-1)+","+day+","+hour+",0,0).getTime();newYearCelebration.sync();go('chat');localStorage.removeItem('studioGlobeSceneV1');go('home');true");await until("heroGlobe?.snapshot().frames>=1");};
 for(const [month,day,theme,event,global] of dates){
   await showDate(month,day);
   const state=await evaluate("({calendar:planetCalendar(),globe:heroGlobe.snapshot(),fireworks:newYearCelebration.snapshot(),overlay:!!document.querySelector('.studio-newyear-fireworks')})");
   assert.equal(state.calendar.theme,theme,month+'/'+day);
   assert.equal(state.globe.theme,theme);assert.equal(state.globe.event,event);assert.equal(state.globe.celestials.sun.calendar.theme,theme);assert.ok(state.globe.celestials.sun.calendar.motifs>=2);assert.equal(state.globe.core.theme,theme);assert.ok(state.globe.core.motifs>=2&&state.globe.core.points>=130);assert.ok(state.globe.satellites.every(s=>s.coreRadius>0&&s.coreTheme===theme));
   assert.equal(state.overlay,global);assert.equal(state.fireworks.active,global);
   await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect(),sun=heroGlobe.snapshot().celestials.sun;for(const t of ['pointerdown','pointerup'])h.dispatchEvent(new PointerEvent(t,{pointerId:97,pointerType:'mouse',isPrimary:true,button:0,bubbles:true,clientX:r.left+sun.x,clientY:r.top+sun.y}));return true})()");
   await until("heroGlobe.snapshot().gravity.amount===1",3500);
   const together=await evaluate("heroGlobe.snapshot()");
   assert.equal(together.theme,theme);assert.equal(together.core.theme,theme);assert.equal(together.celestials.sun.calendar.theme,theme);assert.ok(together.celestials.sun.calendar.motifs>=3);assert.ok(together.core.motifs>=2&&together.satellites.every(s=>s.coreTheme===theme)&&Math.hypot(together.core.x-together.celestials.mainOrbit.bodyX,together.core.y-together.celestials.mainOrbit.bodyY)<1&&Math.hypot(together.celestials.sun.x-together.gravity.homeX,together.celestials.sun.y-together.gravity.homeY)<1);
   if(month===1&&day===1){
    await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect(),s=heroGlobe.snapshot();for(const t of ['pointerdown','pointerup'])h.dispatchEvent(new PointerEvent(t,{pointerId:98,pointerType:'mouse',isPrimary:true,button:0,bubbles:true,clientX:r.left+s.core.x,clientY:r.top+s.core.y}));return true})()");
    await until("heroGlobe.snapshot().gravity.focused&&heroGlobe.snapshot().activeEffects.some(e=>e.kind==='burst')");
    assert.equal(await evaluate("newYearCelebration.snapshot().active"),true);
   }
   checks.push({month,day,theme,global,solarFocusWithCalendar:true,draw:state.globe.drawAverage});
 }
 // Calendar changes blend the same base palette in place, instead of repainting a new globe.
 await showDate(12,31);
 const beforeBlend=await evaluate("heroGlobe.snapshot().frames");
 await evaluate("window.virtualLocalDate=new NativeDate(2027,0,1,0,0,0).getTime();newYearCelebration.sync();true");
 await until("heroGlobe.snapshot().theme==='newyear'&&heroGlobe.snapshot().blendingPalette",3000);
 await until("!heroGlobe.snapshot().blendingPalette&&heroGlobe.snapshot().frames>"+beforeBlend,4000);
 assert.ok(await evaluate("(()=>{const all=Object.keys(PLANET_SEASONS);return all.every(k=>[false,true].every(light=>{const base=PLANET_BASE[light?'light':'dark'],p=blendedPlanetPalette(k,light);return p.length===8&&p.every((rgb,i)=>rgb.some((v,j)=>v!==base[i][j])&&rgb.every((v,j)=>Math.abs(v-base[i][j])<=Math.ceil(Math.abs(PLANET_SEASONS[k][light?'light':'dark'][i][j]-base[i][j])*.47)+1))}))})()"));
 // Simulated local-midnight transition, independent of server and UTC.

 // The local midnight timer must activate without a manual refresh.
 await evaluate("window.virtualLocalDate=new NativeDate(2027,11,31,23,59,59,350).getTime();window.virtualStarted=NativeDate.now();newYearCelebration.sync();go('home');true");
 await until("planetCalendar().globalFireworks&&newYearCelebration.snapshot().active&&heroGlobe.snapshot().theme==='newyear'",5000);
 await showDate(1,1,0);
 await until("newYearCelebration.snapshot().bursts>=1&&newYearCelebration.snapshot().particles>0");
 const layer=await evaluate("(()=>{const c=document.querySelector('.studio-newyear-fireworks'),r=c.getBoundingClientRect();return {pointer:getComputedStyle(c).pointerEvents,hidden:c.getAttribute('aria-hidden'),fit:Math.abs(r.width-document.documentElement.clientWidth)<=1&&Math.abs(r.height-innerHeight)<=1,active:newYearCelebration.snapshot().active}})()");
 assert.deepEqual(layer,{pointer:'none',hidden:'true',fit:true,active:true});
 await evaluate("go('chat');true");await until("document.querySelector('.chat-composer textarea')");assert.equal(await evaluate("newYearCelebration.snapshot().active"),true);
 await evaluate("const p=document.querySelector('.chat-composer textarea');p.focus();p.value='Праздничный тест';p.dispatchEvent(new Event('input',{bubbles:true}));true");assert.equal(await evaluate("document.activeElement.value"),'Праздничный тест');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await until("!document.querySelector('.studio-newyear-fireworks')");
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});await until("!!document.querySelector('.studio-newyear-fireworks')");
 await showDate(1,2,0);assert.equal(await evaluate("newYearCelebration.snapshot().active"),false);
 // Screenshots of the actual production canvas in both themes and representative events.
 const scenes=[[12,27,'winter'],[1,1,'newyear'],[2,3,'hearts'],[2,23,'fireworks-feb'],[3,1,'spring-start'],[3,8,'roses'],[4,15,'spring'],[5,9,'fireworks-may'],[7,15,'summer'],[10,15,'autumn']];
 for(const [w,h,mobile] of [[1440,900,false],[390,844,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});
  for(const [m,d,theme] of scenes){
   await evaluate("document.documentElement.classList.toggle('light',"+mobile+");true");await showDate(m,d);await wait(theme==='newyear'?950:350);
   const snap=await evaluate("heroGlobe.snapshot()");assert.equal(snap.theme,theme);assert.ok(snap.frames>1&&snap.drawAverage<25);
   const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,theme+'-'+w+'.png'),Buffer.from(shot.data,'base64'));
  }
 }
 console.log(JSON.stringify({passed:true,checks,globalOnAllPages:true,localMidnight:true,reducedMotion:true,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}