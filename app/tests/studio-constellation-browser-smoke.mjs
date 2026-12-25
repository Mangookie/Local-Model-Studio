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
 async function snapshot(){return await evaluate("(()=>{const h=document.querySelector('.particle-globe'),r=h.getBoundingClientRect(),s=heroGlobe.snapshot();return {...s,rect:{x:r.x,y:r.y,w:r.width,h:r.height},overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,header:document.querySelector('.planet-readout').textContent}})()")}
 async function tap(x,y,mobile){
   if(mobile){await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});await wait(55);await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
   else{await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await wait(55);await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1})}
 }
 async function shot(name){
   const b=await evaluate("(()=>{const el=document.querySelector('.premium-hero'),r=el.getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()");
   const img=await send('Page.captureScreenshot',{format:'png',clip:b,captureBeyondViewport:true});await fs.writeFile(path.join(temp,name+'.png'),Buffer.from(img.data,'base64'));
 }
 for(const screen of layouts){
   await send('Emulation.setDeviceMetricsOverride',{width:screen.width,height:screen.height,deviceScaleFactor:1,mobile:screen.mobile});
   await send('Emulation.setTouchEmulationEnabled',{enabled:screen.mobile,maxTouchPoints:screen.mobile?2:1});
   await evaluate("document.documentElement.classList.toggle('light',"+String(screen.theme==='light')+");document.documentElement.dataset.resolvedTheme="+JSON.stringify(screen.theme)+";go('chat');go('home');true");
   await until("heroGlobe&&document.querySelector('.particle-canvas')");
   await evaluate("document.querySelector('.particle-globe').scrollIntoView({block:'center',behavior:'instant'});true");
   await until("heroGlobe.snapshot().running&&heroGlobe.snapshot().frames>3");
   const s=await snapshot(),r=s.rect;
   assert.equal(s.orbits,4);assert.ok(s.satellites.length>=3,JSON.stringify(s.satellites));assert.ok(s.labels.length>=4,JSON.stringify(s.labels));
   assert.ok(s.labels.every(n=>n.x>=0&&n.y>=0&&n.x+n.w<=s.width+.1&&n.y+n.h<=s.height+.1));
   assert.ok(s.overflow<=1,'horizontal overflow: '+s.overflow);
   for(let i=0;i<s.labels.length;i++)for(let j=i+1;j<s.labels.length;j++){const a=s.labels[i],b=s.labels[j];assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y,'overlapping orbit labels')}
   await shot('constellation-'+screen.width+'-'+screen.theme);
   await tap(r.x+r.w/2,r.y+r.h/2,screen.mobile);await until("heroGlobe.snapshot().effect?.kind==='burst'");
   await wait(550);let b=await snapshot();assert.ok(b.effect.amount>.55,JSON.stringify(b.effect));
   if(screen.width===1440||screen.width===390)await shot('burst-'+screen.width);
   await until("!heroGlobe.snapshot().effect",7000);
   const v=await snapshot(),free=(x,y)=>!v.labels.some(n=>x>=n.x&&x<=n.x+n.w&&y>=n.y&&y<=n.y+n.h)&&!v.satellites.some(o=>Math.hypot(x-o.x,y-o.y)<o.r+3);
   let rim;for(let i=0;i<32;i++){const a=i*Math.PI/16,x=r.w/2+Math.cos(a)*v.radius*.87,y=r.h/2+Math.sin(a)*v.radius*.87;if(free(x,y)){rim={x,y};break}}assert.ok(rim,'free rim position');
   await tap(r.x+rim.x,r.y+rim.y,screen.mobile);await until("heroGlobe.snapshot().effect?.kind==='crush'");
   await wait(400);assert.ok((await snapshot()).effect.amount>.4);
   if(screen.width===1440)await shot('crush-'+screen.width);
   await until("!heroGlobe.snapshot().effect",6500);
   const note=(await snapshot()).labels.find(n=>Math.hypot(n.x+n.w/2-r.w/2,n.y+n.h/2-r.h/2)>s.radius*.65);
   assert.ok(note);await tap(r.x+note.x+note.w/2,r.y+note.y+note.h/2,screen.mobile);await until("heroGlobe.snapshot().effect?.kind==='orbit'");
   await until("!heroGlobe.snapshot().effect",5500);
   if(!screen.mobile||screen.width===390){
     const now=await snapshot(), rock=now.satellites.find(o=>Math.hypot(o.x-r.w/2,o.y-r.h/2)>s.radius*.75&&!now.labels.some(n=>o.x>=n.x-3&&o.x<=n.x+n.w+3&&o.y>=n.y-3&&o.y<=n.y+n.h+3));
     assert.ok(rock,'free rock');await tap(r.x+rock.x,r.y+rock.y,screen.mobile);await until("heroGlobe.snapshot().effect?.kind==='rock'");
     if(screen.width===1440){await wait(460);await shot('asteroid-'+screen.width)}
     await until("!heroGlobe.snapshot().effect",5500);
     await evaluate("document.querySelector('.particle-globe').focus();true");
     await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
     await until("heroGlobe.snapshot().effect?.kind==='crush'");
   }
   if(screen.width===1440||screen.width===390){
     await until("!heroGlobe.snapshot().effect",6500);const initial=(await snapshot()).yaw,x=r.x+r.w/2,y=r.y+r.h/2;
     if(screen.mobile){await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:2}]});await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+35,y,id:2}]});await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+70,y,id:2}]});await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
     else{await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x+70,y,button:'left',buttons:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x+70,y,button:'left',clickCount:1})}
     await wait(370);const rotated=await snapshot();assert.equal(rotated.effect,null,'drag must not activate a tap effect');assert.ok(Math.abs(Math.atan2(Math.sin(rotated.yaw-initial),Math.cos(rotated.yaw-initial)))>.14,'drag rotates the field');
   }
   const done=await snapshot();results.push({screen:screen.width,theme:screen.theme,size:[s.width,s.height],labels:s.labels.length,orbits:s.orbits,satellites:s.satellites.length,points:s.points,avgDrawMs:+done.drawAverage.toFixed(2),burst:true,crush:true,label:true,rock:!screen.mobile||screen.width===390});
   await evaluate("globalThis.__previousGlobe=heroGlobe;go('chat');true");
   const stopped=await evaluate("({disposed:__previousGlobe.snapshot().disposed,running:__previousGlobe.snapshot().running})");assert.deepEqual(stopped,{disposed:true,running:false});
 }
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await evaluate("go('home');document.querySelector('.particle-globe').scrollIntoView({block:'center',behavior:'instant'});true");await wait(350);
 const reduced=await snapshot();assert.equal(reduced.running,false);assert.equal(reduced.effect,null);assert.ok(reduced.frames>0);await wait(400);assert.equal((await snapshot()).frames,reduced.frames);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({results,reduced:{running:reduced.running,frames:reduced.frames},errors,screenshots:temp},null,2));

}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}