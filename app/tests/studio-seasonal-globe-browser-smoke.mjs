// Device-calendar and rendering smoke test on synthetic HTTP fixture.
import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {startFixture} from './studio-browser-fixture.mjs';
const root=studioPath(new URL('../../',import.meta.url));
const chrome=process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-seasonal-globe-')),profile=path.join(temp,'profile');
const {server,base}=await startFixture(root);
let child,ws;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(180)}throw Error('UI timeout: '+expression)}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 const errors=[];
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}else if(x.method==='Runtime.exceptionThrown')errors.push(x.params.exceptionDetails.exception?.description||x.params.exceptionDetails.text)});
 await send('Page.enable');await send('Runtime.enable');
 // Newer app versions require a persisted owner choice; mock only this fixture endpoint.
 await send('Page.addScriptToEvaluateOnNewDocument',{source:"(()=>{const original=window.fetch;window.fetch=(input,init)=>String(input).includes('/v1/language')?Promise.resolve(new Response(JSON.stringify({language:'ru',configured:true,canChoose:false,default:'en'}),{headers:{'Content-Type':'application/json'}})):original(input,init)})()"});
 await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");
 await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");
 await until("typeof heroGlobe!=='undefined'&&heroGlobe?.snapshot().frames>1");
 await evaluate("window.studioFixtureCalendar=planetCalendar;true");
 const cases=[
   ['winter',2026,12,28],['spring',2026,4,10],['summer',2026,7,10],['autumn',2026,10,10],
   ['newyear',2027,1,1],['hearts',2027,2,3],['hearts',2027,6,19],
   ['fireworks-feb',2027,2,23],['spring-start',2027,3,1],['roses',2027,3,8],['fireworks-may',2027,5,9],['world-end',2027,12,21]
 ];
 const titleRu={winter:'ЗИМНЯЯ ВСЕЛЕННАЯ',spring:'ВЕСЕННЯЯ ВСЕЛЕННАЯ',summer:'ЛЕТНЯЯ ВСЕЛЕННАЯ',autumn:'ОСЕННЯЯ ВСЕЛЕННАЯ',newyear:'НОВОГОДНЯЯ ВСЕЛЕННАЯ',hearts:'ВСЕЛЕННАЯ С ТЕПЛОМ','fireworks-feb':'ВСЕЛЕННАЯ МУЖЕСТВА','spring-start':'ПРОБУЖДЕНИЕ ВЕСНЫ',roses:'ЦВЕТУЩАЯ ВСЕЛЕННАЯ','fireworks-may':'ВСЕЛЕННАЯ ПОБЕДЫ','world-end':'КОСМИЧЕСКОЕ ВОЗРОЖДЕНИЕ'};
 const titleEn={winter:'WINTER UNIVERSE',spring:'SPRING UNIVERSE',summer:'SUMMER UNIVERSE',autumn:'AUTUMN UNIVERSE',newyear:'NEW YEAR UNIVERSE',hearts:'A UNIVERSE OF WARMTH','fireworks-feb':'UNIVERSE OF COURAGE','spring-start':'SPRING AWAKENING',roses:'BLOOMING UNIVERSE','fireworks-may':'VICTORY UNIVERSE','world-end':'COSMIC REBIRTH'};
 const results=[];
 for(const [theme,y,m,d] of cases){
   // Date is passed to the production calendar; only the browser fixture changes.
   await evaluate("go('chat');localStorage.removeItem('studioGlobeSceneV1');planetCalendar=(date=new Date("+y+","+(m-1)+","+d+",12,0))=>studioFixtureCalendar(date);go('home');true");
   await until("heroGlobe?.snapshot().theme==="+JSON.stringify(theme)+"&&heroGlobe.snapshot().frames>=3");
   await wait(350);
   assert.equal(await evaluate("document.querySelector('.planet-kicker').textContent"),titleRu[theme]);
   const v=await evaluate("(()=>{const s=heroGlobe.snapshot(),c=document.querySelector('.particle-canvas'),p=blendedPlanetPalette(s.theme,false);return {theme:s.theme,season:s.season,core:s.core.theme,sun:s.celestials.sun.calendar.theme,coreMotifs:s.core.motifs,sunMotifs:s.celestials.sun.calendar.motifs,drawAverage:s.drawAverage,points:s.points,frames:s.frames,palette:p,nonblank:c.toDataURL().length>15000}})()");
   assert.ok(v.theme===theme&&v.core===theme&&v.sun===theme&&v.coreMotifs>0&&v.sunMotifs>0&&v.points>=600&&v.nonblank,JSON.stringify(v));
   assert.ok(v.drawAverage<45,'canvas average too slow: '+JSON.stringify(v));
   if(['winter','spring','summer','autumn','newyear','roses'].includes(theme)){
     const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,theme+'-dark.png'),Buffer.from(shot.data,'base64'));
   }
   if(['winter','newyear'].includes(theme)){
     const click=await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect(),sun=heroGlobe.snapshot().celestials.sun;for(const t of ['pointerdown','pointerup'])h.dispatchEvent(new PointerEvent(t,{pointerId:78,pointerType:'mouse',isPrimary:true,button:0,bubbles:true,clientX:r.left+sun.x,clientY:r.top+sun.y}));return heroGlobe.snapshot().effect?.kind})()");
     assert.equal(click,'gravity');await until("heroGlobe.snapshot().gravity.focused&&heroGlobe.snapshot().gravity.amount>.99");
     const zoom=await evaluate("(()=>{const s=heroGlobe.snapshot();return {theme:s.theme,sun:s.celestials.sun.calendar.theme,motifs:s.celestials.sun.calendar.motifs,drawAverage:s.drawAverage}})()");
     assert.ok(zoom.theme===theme&&zoom.sun===theme&&zoom.motifs>=10&&zoom.drawAverage<45,JSON.stringify(zoom));
     const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,theme+'-sun.png'),Buffer.from(shot.data,'base64'));
   }
   results.push(v);
 }
 assert.equal(new Set(results.slice(0,5).map(v=>JSON.stringify(v.palette))).size,5);
 // No page reload or navigation: accelerate only the production 30s calendar interval in this fixture.
 await evaluate("(()=>{const original=window.setInterval;window.setInterval=(cb,delay,...args)=>original(cb,delay===30000&&String(cb).includes('next=planetCalendar()')?250:delay,...args);go('chat');localStorage.removeItem('studioGlobeSceneV1');planetCalendar=(date=new Date(2026,11,31,23,59))=>studioFixtureCalendar(date);go('home');return true})()");
 await until("heroGlobe?.snapshot().theme==='winter'&&document.querySelector('.planet-kicker').textContent==='ЗИМНЯЯ ВСЕЛЕННАЯ'");
 const prior=await evaluate("window.studioFixtureOldGlobe=heroGlobe;true");
 await evaluate("planetCalendar=(date=new Date(2027,0,1,0,1))=>studioFixtureCalendar(date);true");
 await until("heroGlobe===studioFixtureOldGlobe&&heroGlobe.snapshot().theme==='newyear'&&document.querySelector('.planet-kicker').textContent==='НОВОГОДНЯЯ ВСЕЛЕННАЯ'");
 await evaluate("StudioI18n.initialize(async()=>({configured:true,language:'en'}))");
 for(const [theme,title] of Object.entries(titleEn))assert.equal(await evaluate("planetSceneTitle("+JSON.stringify(theme)+")"),title);
 await evaluate("go('chat');localStorage.removeItem('studioGlobeSceneV1');planetCalendar=(date=new Date(2027,4,9,12))=>studioFixtureCalendar(date);go('home');true");
 await until("heroGlobe?.snapshot().theme==='fireworks-may'&&document.querySelector('.planet-kicker').textContent==='VICTORY UNIVERSE'");
 await evaluate("StudioI18n.initialize(async()=>({configured:true,language:'ru'}))");

 await evaluate("go('chat');localStorage.removeItem('studioGlobeSceneV1');planetCalendar=(date=new Date(2026,11,28,12,0))=>studioFixtureCalendar(date);go('home');document.documentElement.classList.add('light');true");
 await until("heroGlobe?.snapshot().palette==='light'&&heroGlobe.snapshot().theme==='winter'&&heroGlobe.snapshot().frames>3");
 {const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'winter-light.png'),Buffer.from(shot.data,'base64'))}
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});
 await wait(400);{const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'winter-mobile.png'),Buffer.from(shot.data,'base64'))}
 assert.ok(await evaluate("heroGlobe.snapshot().width>100"));
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await until("!heroGlobe.snapshot().running");
 assert.ok(!errors.some(x=>/Canvas|drawSeasonAtmosphere|drawSphere|drawFestiveGarlands|planetSnowflake|planetLeaf|planetBlossom/.test(x)),JSON.stringify(errors));
 console.log(JSON.stringify({passed:true,dates:results.length,drawAverages:results.map(v=>[v.theme,+v.drawAverage.toFixed(2)]),screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
