import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-layout-smoke-')),profile=path.join(temp,'profile');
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
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:'http://127.0.0.1:8787/'});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 const key=(await fs.readFile(path.join(root,'data','access-token.txt'),'utf8')).trim();
 await evaluate("sessionStorage.setItem('localAIKey',"+JSON.stringify(key)+");true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");



 const result=[];
 const snap=()=>evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect();return {...heroGlobe.snapshot(),rect:{x:r.x,y:r.y,w:r.width,h:r.height}}})()");
 async function drag(x,y,dx,dy,mobile){
   if(mobile){await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:9}]});for(let i=1;i<=5;i++){await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/5,y:y+dy*i/5,id:9}]});await wait(32)}await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
   else{await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});for(let i=1;i<=5;i++){await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x+dx*i/5,y:y+dy*i/5,buttons:1,button:'left'});await wait(32)}await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x+dx,y:y+dy,button:'left',clickCount:1})}
 }
 const errors=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text||'runtime exception')});
 for(const screen of [{width:1440,height:900,mobile:false},{width:390,height:844,mobile:true},{width:320,height:680,mobile:true}]){
   await send('Emulation.setDeviceMetricsOverride',{...screen,deviceScaleFactor:1});
   await send('Emulation.setTouchEmulationEnabled',{enabled:screen.mobile,maxTouchPoints:screen.mobile?2:1});
   await evaluate("go('chat');go('home');document.querySelector('.particle-globe').scrollIntoView({block:'center',behavior:'instant'});true");
   await until("heroGlobe&&heroGlobe.snapshot().running&&heroGlobe.snapshot().frames>4");
   const before=await snap(),r=before.rect;
   await drag(r.x+r.w/2,r.y+r.h/2,screen.mobile?40:65,screen.mobile?26:44,screen.mobile);
   await wait(850);const after=await snap();
   assert.ok(Math.abs(after.orbitTurn-before.orbitTurn)>.2);
   assert.ok(Math.abs(after.orbitGeometry[0].angle-before.orbitGeometry[0].angle)>.06);
   const shift=after.labels.map(n=>{const old=before.labels.find(p=>p.name===n.name);return Math.hypot(n.anchorX-old.anchorX,n.anchorY-old.anchorY)});
   assert.ok(Math.max(...shift)>7,JSON.stringify(shift));
   // Wait for global inertia to decay, then drag a clearly hittable satellite.
   await wait(2000);let state,rock;
   for(let i=0;i<20;i++){state=await snap();rock=state.satellites.find(o=>Math.hypot(o.x-state.width/2,o.y-state.height/2)>state.radius*.72&&!state.labels.some(n=>o.x>=n.x-4&&o.x<=n.x+n.w+4&&o.y>=n.y-4&&o.y<=n.y+n.h+4));if(rock)break;await wait(140)}
   assert.ok(rock,'visible unobstructed rock');
   await drag(state.rect.x+rock.x,state.rect.y+rock.y,rock.x>state.width/2?-24:24,12,screen.mobile);
   await wait(450);const end=await snap(),turned=end.satellites.find(o=>o.index===rock.index);
   assert.ok(Math.abs(turned.turnYaw-rock.turnYaw)>.4,JSON.stringify({old:rock,new:turned}));
   assert.ok(Math.abs(end.orbitTurn-state.orbitTurn)<.04,JSON.stringify({before:state.orbitTurn,after:end.orbitTurn}));
   assert.ok(Math.abs(end.orbitPitch-state.orbitPitch)<.03);assert.ok(!end.activeEffects.some(e=>e.kind==='burst'||e.kind==='crush'));
   assert.ok(end.satellites.filter(o=>o.index!==rock.index).every(o=>Math.abs(o.turnYaw-state.satellites.find(p=>p.index===o.index).turnYaw)<.01));
   await evaluate("go('online');true");await until("document.querySelectorAll('.oa-web-tile').length===10");
   const online=await evaluate("(()=>({overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,links:[...document.querySelectorAll('.oa-web-tile')].map(a=>({url:a.href,target:a.target,rel:a.rel,w:a.getBoundingClientRect().width,h:a.getBoundingClientRect().height})),api:!!document.querySelector('input[type=password]')}))()");
   assert.ok(online.overflow<=1&&online.api&&online.links.every(a=>a.target==='_blank'&&a.rel.includes('noopener')&&a.h>=44&&a.w>80),JSON.stringify(online));
   assert.ok(online.links.some(a=>a.url.includes('qwen.ai'))&&online.links.some(a=>a.url.includes('kimi.com'))&&online.links.some(a=>a.url.includes('deepseek.com')));
   await evaluate("go('handoff');true");await until("document.querySelectorAll('.oa-service').length===10");
   result.push({width:screen.width,orbitTurn:+after.orbitTurn.toFixed(2),labelShift:+Math.max(...shift).toFixed(1),localRockTurn:+(turned.turnYaw-rock.turnYaw).toFixed(2),orbitalChangeWhileRockDragged:+(end.orbitTurn-state.orbitTurn).toFixed(4),webLinks:online.links.length,handoff:10,overflow:online.overflow});
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({result,errors},null,2));

}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}