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


 const results=[],errors=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text||'runtime exception')});
 const layouts=[{width:1440,height:900,mobile:false,theme:'dark'},{width:1024,height:740,mobile:false,theme:'light'},{width:768,height:900,mobile:false,theme:'dark'},{width:430,height:932,mobile:true,theme:'light'},{width:390,height:844,mobile:true,theme:'dark'},{width:320,height:680,mobile:true,theme:'light'}];
 async function snapshot(){return await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect(),s=heroGlobe.snapshot();return {...s,rect:{x:r.x,y:r.y,w:r.width,h:r.height},overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,scroll:scrollY}})()")}
 async function tap(x,y,mobile){
   if(mobile){await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});await wait(30);await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
   else{await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await wait(30);await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1})}
 }
 const angle=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
 async function shot(name){
   const b=await evaluate("(()=>{const el=document.querySelector('.particle-visual'),r=el.getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()");
   const img=await send('Page.captureScreenshot',{format:'png',clip:b,captureBeyondViewport:true});await fs.writeFile(path.join(temp,name+'.png'),Buffer.from(img.data,'base64'));
 }
 for(const screen of layouts){
   await send('Emulation.setDeviceMetricsOverride',{width:screen.width,height:screen.height,deviceScaleFactor:1,mobile:screen.mobile});
   await send('Emulation.setTouchEmulationEnabled',{enabled:screen.mobile,maxTouchPoints:screen.mobile?2:1});
   await evaluate("document.documentElement.classList.toggle('light',"+String(screen.theme==='light')+");document.documentElement.dataset.resolvedTheme="+JSON.stringify(screen.theme)+";go('chat');go('home');true");
   await until("heroGlobe&&document.querySelector('.particle-canvas')");
   await evaluate("document.querySelector('.particle-globe').scrollIntoView({block:'center',behavior:'instant'});true");
   await until("heroGlobe.snapshot().running&&heroGlobe.snapshot().frames>3");
   const s=await snapshot(),r=s.rect,x=r.x+r.w/2,y=r.y+r.h/2;
   assert.ok(s.labels.length>=4);assert.ok(s.overflow<=1);
   const meta=await evaluate("(()=>{const m=document.querySelector('.planet-meta'),r=m.getBoundingClientRect();const visible=[...m.querySelectorAll('.planet-count,.planet-hint,.planet-hint-copy strong,.planet-hint-copy small')].filter(e=>e.getClientRects().length&&getComputedStyle(e).display!=='none'&&e.getBoundingClientRect().width>0);return {layout:visible.map(e=>{const b=e.getBoundingClientRect();return {text:e.textContent,x:b.left,width:b.width,top:b.top,bottom:b.bottom,inside:b.left>=r.left-1&&b.right<=r.right+1&&b.top>=r.top-1&&b.bottom<=r.bottom+1}}),overflow:m.scrollWidth-m.clientWidth}})()");
   assert.ok(meta.overflow<=1&&meta.layout.every(e=>e.inside),JSON.stringify(meta));
   await shot('orbit-'+screen.width+'-'+screen.theme);
   // Measure rendered label trajectories during normal movement and during overlapping effects.
   await evaluate("(()=>{const globe=heroGlobe,trace={last:null,steps:0,maxStep:0,missing:0,overlap:0,encounters:0,nearNames:[],done:false};globalThis.__orbitTrace=trace;function tick(){if(trace.done||globe.snapshot().disposed)return;const s=globe.snapshot();if(trace.last&&trace.last.frames!==s.frames){const old=new Map(trace.last.labels.map(n=>[n.name,n]));for(const n of s.labels){const p=old.get(n.name);if(p){const jump=Math.hypot(n.x-p.x,n.y-p.y);if(jump>trace.maxStep){trace.maxStep=jump;trace.maxDetail={name:n.name,old:[p.x,p.y,p.anchorX,p.anchorY],next:[n.x,n.y,n.anchorX,n.anchorY],oldSize:[trace.last.width,trace.last.height],size:[s.width,s.height]}}}else trace.missing++;if(s.satellites.some(o=>Math.hypot(Math.max(n.x,Math.min(o.x,n.x+n.w))-o.x,Math.max(n.y,Math.min(o.y,n.y+n.h))-o.y)<o.r+18)){trace.encounters++;if(!trace.nearNames.includes(n.name))trace.nearNames.push(n.name)}}if(s.labels.length!==trace.last.labels.length)trace.missing++;for(let i=0;i<s.labels.length;i++)for(let j=i+1;j<s.labels.length;j++){const a=s.labels[i],b=s.labels[j];if(a.x+a.w>b.x&&b.x+b.w>a.x&&a.y+a.h>b.y&&b.y+b.h>a.y)trace.overlap++}trace.steps++}trace.last=s;requestAnimationFrame(tick)}requestAnimationFrame(tick);return true})()");
   await tap(x,y,screen.mobile);await until("heroGlobe.snapshot().effect?.kind==='burst'");
   await wait(550);const first=await snapshot();assert.ok(first.effect.amount>.55,JSON.stringify(first.effect));
   await tap(x,y,screen.mobile);await until("heroGlobe.snapshot().effect?.serial===2");const repeated=await snapshot();
   assert.ok(repeated.effect.startAmount>.45&&repeated.effect.amount>.45&&repeated.effect.peak>1.0,JSON.stringify(repeated.effect));assert.ok(repeated.shockwaveCount>=2);
   await wait(260);
   if(screen.width===1440||screen.width===390)await shot('retrigger-'+screen.width);
   // Change to a composable second deformation without cancelling the existing burst.
   const now=await snapshot(),free=(a,b)=>!now.labels.some(n=>a>=n.x&&a<=n.x+n.w&&b>=n.y&&b<=n.y+n.h)&&!now.satellites.some(o=>Math.hypot(a-o.x,b-o.y)<o.r+3);
   let rim;for(let i=0;i<32;i++){const a=i*Math.PI/16,u=r.w/2+Math.cos(a)*now.radius*.87,v=r.h/2+Math.sin(a)*now.radius*.87;if(free(u,v)){rim={x:u,y:v};break}}assert.ok(rim);
   await tap(r.x+rim.x,r.y+rim.y,screen.mobile);await until("heroGlobe.snapshot().effect?.kind==='crush'");
   const mixed=await snapshot();assert.ok(mixed.activeEffects.some(e=>e.kind==='burst'&&e.amount>.1));assert.ok(mixed.activeEffects.some(e=>e.kind==='crush'));
   // Rotation must follow a press-and-drag in both axes; low-level mouse/touch inputs reflect real user behaviour.
   const before=await snapshot();
   if(screen.mobile){await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:2}]});await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+23,y:y+22,id:2}]});await wait(35);await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+59,y:y+47,id:2}]});await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
   else{await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x+26,y:y+19,button:'left',buttons:1});await wait(35);await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x+70,y:y+48,button:'left',buttons:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x+70,y:y+48,button:'left',clickCount:1})}
   await wait(330);const turned=await snapshot();assert.ok(angle(turned.yaw,before.yaw)>.25&&Math.abs(turned.pitch-before.pitch)>.18,JSON.stringify({before:[before.yaw,before.pitch],after:[turned.yaw,turned.pitch]}));assert.equal(turned.scroll,before.scroll);assert.ok(turned.effect?.serial===mixed.effect.serial||turned.effect===null);
   await until("!heroGlobe.snapshot().effect",7000);
   if(screen.width===1440||screen.width===390){
     // Two different asteroids retain independent breakups, and a repeat of the same rock carries its existing separation forward.
     const pick=async(exclude=-1)=>{const a=await snapshot();return a.satellites.find(o=>o.index!==exclude&&Math.hypot(o.x-a.width/2,o.y-a.height/2)>a.radius*.70&&!a.labels.some(n=>o.x>=n.x-2&&o.x<=n.x+n.w+2&&o.y>=n.y-2&&o.y<=n.y+n.h+2))};
     const rock=await pick();assert.ok(rock);await tap(r.x+rock.x,r.y+rock.y,screen.mobile);await until("heroGlobe.snapshot().effect?.kind==='rock'");await wait(430);
     const again=(await snapshot()).satellites.find(o=>o.index===rock.index);await tap(r.x+again.x,r.y+again.y,screen.mobile);await until("heroGlobe.snapshot().effect?.kind==='rock'&&heroGlobe.snapshot().effect.startAmount>.3");
     const second=await pick(rock.index);if(second){await tap(r.x+second.x,r.y+second.y,screen.mobile);await until("heroGlobe.snapshot().activeEffects.filter(e=>e.kind==='rock').length===2")}
     await until("!heroGlobe.snapshot().effect",6500);
   }
   if(screen.width===1440)await wait(9000);
   const trace=await evaluate("(()=>{__orbitTrace.done=true;const {last,done,...rest}=__orbitTrace;return rest})()");
   assert.ok(trace.steps>30&&trace.maxStep<3&&trace.missing===0&&trace.overlap===0,JSON.stringify(trace));
   if(screen.width===1440)assert.ok(trace.encounters>0,'asteroid must actually pass near labels');
   results.push({width:screen.width,theme:screen.theme,labels:s.labels.length,maxLabelStep:+trace.maxStep.toFixed(3),encounters:trace.encounters,steps:trace.steps,repeatStart:+repeated.effect.startAmount.toFixed(3),repeatPeak:+repeated.effect.peak.toFixed(3),rotation:[+angle(turned.yaw,before.yaw).toFixed(2),+Math.abs(turned.pitch-before.pitch).toFixed(2)],scrollStable:true,footer:true});
   await evaluate("globalThis.__previousGlobe=heroGlobe;go('chat');true");
   assert.ok(await evaluate("__previousGlobe.snapshot().disposed&&!__previousGlobe.snapshot().running"));
 }
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await evaluate("go('home');document.querySelector('.particle-globe').scrollIntoView({block:'center',behavior:'instant'});true");await wait(350);
 const reduced=await snapshot();assert.equal(reduced.running,false);assert.equal(reduced.activeEffects.length,0);assert.equal(await evaluate("getComputedStyle(document.querySelector('.particle-globe')).touchAction"),'pan-y');
 assert.deepEqual(errors,[]);console.log(JSON.stringify({results,reduced:{running:reduced.running},errors,screenshots:temp},null,2));

}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}