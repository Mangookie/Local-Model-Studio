import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-cosmos-smoke-')),profile=path.join(temp,'profile');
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


 const fixedDate=day=>"(()=>{const Native=Date,instant=new Native(2027,11,"+day+",12,0,0).getTime();window.Date=class extends Native{constructor(...a){super(...(a.length?a:[instant]))}static now(){return Native.now()}}})()";
 await evaluate("go('home');true");await until("heroGlobe.snapshot().celestials.sun!==null");
 const initial=await evaluate("heroGlobe.snapshot().celestials");assert.ok(initial.sun.r>5&&initial.sun.style==='particles'&&initial.sun.points>=90&&initial.planets.length===3&&initial.planets.every(p=>p.r>4&&p.style==='particles'&&p.points>=40));
 await wait(650);const moved=await evaluate("heroGlobe.snapshot().celestials.planets");assert.ok(moved.some((p,i)=>Math.hypot(p.x-initial.planets[i].x,p.y-initial.planets[i].y)>1));
 const normalShot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'cosmos-normal.png'),Buffer.from(normalShot.data,'base64'));
 const injection=await send('Page.addScriptToEvaluateOnNewDocument',{source:fixedDate(21)});
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&planetCalendar().worldEnd&&cosmicIntro.snapshot().active");
 await until("heroGlobe?.snapshot().celestials.phase==='burst'&&heroGlobe.snapshot().celestials.fragments>0&&heroGlobe.snapshot().effect?.kind==='burst'",5000);
 assert.ok(await evaluate("getComputedStyle(document.querySelector('.studio-cosmic-intro')).pointerEvents==='none'&&document.querySelector('.studio-cosmic-intro').getAttribute('aria-hidden')==='true'"));
 const blastShot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'cosmos-dec21.png'),Buffer.from(blastShot.data,'base64'));
 await evaluate("go('chat');true");await until("!!document.querySelector('.chat-composer textarea')");assert.equal(await evaluate("cosmicIntro.snapshot().active"),true);
 await until("!cosmicIntro.snapshot().active",10000);await evaluate("go('home');true");await until("heroGlobe.snapshot().celestials.sun!==null");assert.equal(await evaluate("heroGlobe.snapshot().celestials.phase"),'idle');assert.equal(await evaluate("cosmicIntro.startIfDue()"),false);
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&cosmicIntro.snapshot().active");assert.equal(await evaluate("cosmicIntro.snapshot().played"),true);
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await until("!cosmicIntro.snapshot().active");
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&!!heroGlobe");assert.equal(await evaluate("cosmicIntro.snapshot().active"),false);
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:injection.identifier});await send('Page.addScriptToEvaluateOnNewDocument',{source:fixedDate(22)});
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&planetCalendar().theme==='winter'&&heroGlobe.snapshot().celestials.sun!==null");assert.equal(await evaluate("cosmicIntro.snapshot().active"),false);
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});await evaluate("document.documentElement.classList.add('light');go('home');true");await until("heroGlobe.snapshot().celestials.planets.length===2");await wait(300);
 const m=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'cosmos-mobile.png'),Buffer.from(m.data,'base64'));
 console.log(JSON.stringify({passed:true,normalSky:true,day21Visit:true,oncePerVisit:true,reloadReplays:true,day22Off:true,reducedMotion:true,allPages:true,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}