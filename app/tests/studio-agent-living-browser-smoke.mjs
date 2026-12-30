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
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')");
 await until("document.querySelector('.studio-agent-companion:not([hidden]) .agent-companion-question')");
 await evaluate("window.captureRequests=0;if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=async()=>{captureRequests++;throw Error('Fixture refuses capture')};true");
 const ringOpen="document.querySelector('.studio-agent-companion .agent-companion-ring:not([hidden])')&&document.querySelector('.studio-agent-companion').classList.contains('is-ring-open')";
 const openRing=async()=>{await evaluate("document.querySelector('.studio-agent-companion .agent-companion-avatar-button').click();true");await until(ringOpen);await wait(600);assert.equal(await evaluate(ringOpen),true,'ring must remain open and visible')};
 const ringState=()=>evaluate("(()=>{const q=document.querySelector('.agent-companion-ring'),b=q.getBoundingClientRect(),a=document.querySelector('.agent-companion-avatar-button').getBoundingClientRect();return {parts:[...q.querySelectorAll('[role=menuitem]')].map(n=>n.dataset.action),bounds:[b.left,b.top,b.right,b.bottom],avatar:[a.left,a.top,a.width,a.height],viewport:[innerWidth,innerHeight],old:document.querySelectorAll('.agent-companion-indicator,.agent-companion-hide,.agent-companion-show').length,background:getComputedStyle(document.querySelector('.agent-companion-avatar-button')).backgroundColor}})()");
 const tapSector=async(id,mobile=false)=>{const p=await evaluate("(()=>{const q=document.querySelector('.agent-companion-ring'),r=q.getBoundingClientRect(),a=document.querySelector('.agent-companion-avatar-button').getBoundingClientRect(),n=[...q.querySelectorAll('[role=menuitem]')],i=n.findIndex(x=>x.dataset.action==="+JSON.stringify(id)+"),angle=-Math.PI/2+i*Math.PI*2/n.length,dist=(a.width/2+6+r.width/2)/2;return [r.left+r.width/2+Math.cos(angle)*dist,r.top+r.height/2+Math.sin(angle)*dist]})()");if(mobile){await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p[0],y:p[1]}]});await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}else{await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p[0],y:p[1]});await send('Input.dispatchMouseEvent',{type:'mousePressed',x:p[0],y:p[1],button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p[0],y:p[1],button:'left',clickCount:1})}};
 const crispIcons=()=>evaluate("(()=>{const q=document.querySelector('.agent-companion-ring'),icons=[...q.querySelectorAll('.agent-ring-icon')];return getComputedStyle(q).filter==='none'&&getComputedStyle(q).shapeRendering.toLowerCase()==='geometricprecision'&&icons.every(n=>n.getBoundingClientRect().width>=13&&getComputedStyle(n).shapeRendering.toLowerCase()==='geometricprecision'&&getComputedStyle(n).strokeLinecap==='round')})()");
 const boundsOK=v=>v.bounds[2]-v.bounds[0]>100&&v.bounds[3]-v.bounds[1]>100&&v.bounds[0]>=-1&&v.bounds[1]>=-1&&v.bounds[2]<=v.viewport[0]+1&&v.bounds[3]<=v.viewport[1]+1;
 const shot=async n=>{const s=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,n+'.png'),Buffer.from(s.data,'base64'))};
 await openRing();let onboarding=await ringState();assert.deepEqual(onboarding.parts,['agent','personas','guide']);assert.equal(onboarding.old,0);assert.equal(onboarding.background,'rgba(0, 0, 0, 0)');assert.ok(boundsOK(onboarding));assert.equal(await crispIcons(),true);await shot('onboarding-ring-desktop');
 await tapSector('personas');await until("document.querySelector('#shell').dataset.page==='personas'");
 assert.equal(await evaluate("Boolean(document.querySelector('.agent-companion-panel:not([hidden])'))"),false);
 await evaluate("window.originalGetActive=StudioPersonas.getActive;StudioPersonas.getActive=()=>({profile:{id:'fixture-fox',name:'Private fixture name',builtin:'pixelFox',visible:true,assets:{},size:68},action:'idle'});window.dispatchEvent(new CustomEvent('studio:persona-change'));go('chat');true");
 await until("document.querySelector('.agent-companion-art .persona-art[data-builtin=pixelFox]')");await wait(400);
 const results=[];
 for(const layout of [{width:1440,height:900,mobile:false,deviceScaleFactor:1},{width:390,height:844,mobile:true,deviceScaleFactor:1}]){
   await send('Emulation.setDeviceMetricsOverride',layout);await send('Emulation.setTouchEmulationEnabled',{enabled:layout.mobile,maxTouchPoints:1});await wait(400);
   await openRing();const v=await ringState();assert.deepEqual(v.parts,['chat','call','camera','screen','settings']);assert.ok(boundsOK(v),JSON.stringify(v));assert.equal(v.old,0);assert.equal(await crispIcons(),true);
   assert.equal(await evaluate("document.querySelector('.agent-companion-avatar-button').getAttribute('aria-label').includes('Private fixture name')"),false);
   await shot('configured-ring-'+layout.width);
   const beforeCapture=await evaluate("captureRequests");await tapSector('camera',layout.mobile);await until("document.querySelector('#shell').dataset.page==='agent'&&document.querySelector('.agent-dlg-task-toggle')");await until("captureRequests>"+beforeCapture);
   const media=await evaluate("({requests:captureRequests,oldPanel:Boolean(document.querySelector('.agent-companion-panel:not([hidden])'))})");
   assert.deepEqual(media,{requests:beforeCapture+1,oldPanel:false});
   await evaluate("go('chat');true");await until("document.querySelector('#shell').dataset.page==='chat'");await wait(400);
   await openRing();await tapSector('settings',layout.mobile);await until("document.querySelector('.agent-dlg-memory:not([hidden])')");
   assert.equal(await evaluate("captureRequests"),beforeCapture+1);
   await evaluate("go('chat');true");await until("document.querySelector('#shell').dataset.page==='chat'");await wait(400);
   results.push({layout,ring:v,media});
 }
 await send('Emulation.setTouchEmulationEnabled',{enabled:false});
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});await evaluate("go('chat');document.activeElement?.blur();true");await wait(500);
 await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:700,y:350});await evaluate("document.activeElement?.blur();true");
 const position=()=>evaluate("(()=>{const r=document.querySelector('.studio-agent-companion').getBoundingClientRect();return [r.x,r.y]})()");
 // A real mouse approaching an already moving avatar must stop it in place.
 await until("document.querySelector('.studio-agent-companion').classList.contains('is-flying')");
 const flightBefore=await evaluate("(()=>{const r=document.querySelector('.studio-agent-companion').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()");
 await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:flightBefore[0],y:flightBefore[1]});
 await wait(160);const caught=await position();await wait(1400);const held=await position();assert.ok(Math.hypot(held[0]-caught[0],held[1]-caught[1])<2,JSON.stringify({caught,held}));
 const hit=await evaluate("(()=>{const r=document.querySelector('.agent-companion-avatar-button').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()");
 await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:hit[0],y:hit[1]});
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x:hit[0],y:hit[1],button:'left',clickCount:1});
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:hit[0],y:hit[1],button:'left',clickCount:1});
 await until(ringOpen);await wait(450);
 const selectedRing=await ringState(),selectedCenter=[selectedRing.avatar[0]+selectedRing.avatar[2]/2,selectedRing.avatar[1]+selectedRing.avatar[3]/2],radius=(selectedRing.bounds[2]-selectedRing.bounds[0])/2;
 const nearestCenter=[Math.min(1440-radius-7,Math.max(radius+7,hit[0])),Math.min(900-radius-7,Math.max(radius+7,hit[1]))];
 assert.ok(Math.hypot(selectedCenter[0]-nearestCenter[0],selectedCenter[1]-nearestCenter[1])<3,JSON.stringify({hit,selectedCenter,nearestCenter}));
 assert.equal(await evaluate("getComputedStyle(document.querySelector('.agent-companion-avatar-button')).outlineStyle"),'none');
 await shot('pointer-ring-no-outline');
 await tapSector('settings');await until("document.querySelector('.agent-dlg-memory:not([hidden])')");
 await evaluate("go('chat');true");await until("document.querySelector('#shell').dataset.page==='chat'");await wait(250);
 assert.equal(await evaluate("getComputedStyle(document.querySelector('.agent-companion-avatar-button')).outlineStyle"),'none');
 await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:700,y:350});await evaluate("document.activeElement?.blur();true");await wait(900);
 // Motion remains visible during ordinary text editing, and its own scale
 // changes over time rather than changing the configured profile size.
 await evaluate("document.querySelector('.chat-composer textarea').focus();true");
 const motionSample=()=>evaluate("(()=>{const n=document.querySelector('.studio-agent-companion'),r=n.getBoundingClientRect(),c=document.querySelector('.chat-composer').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,hidden:n.hidden,clear:r.right<=c.left||r.left>=c.right||r.bottom<=c.top||r.top>=c.bottom,focused:document.activeElement?.matches('textarea'),curved:n.classList.contains('is-curved-flight'),frames:Math.max(0,...n.getAnimations().map(a=>a.effect?.getKeyframes?.().length||0)),bob:getComputedStyle(n.querySelector('.agent-companion-art')).animationName}})()");
 const samples=[];
 for(let i=0;i<24;i++){samples.push(await motionSample());await wait(250)}
 assert.ok(samples.every(p=>!p.hidden&&p.clear&&p.focused&&p.w>=56.9),JSON.stringify(samples));
 assert.ok(samples.some(p=>p.curved&&p.frames>=13),JSON.stringify(samples));assert.ok(samples.every(p=>p.bob==='agent-companion-hover'),JSON.stringify(samples));
 const maxStep=Math.max(...samples.slice(1).map((p,i)=>Math.hypot(p.x-samples[i].x,p.y-samples[i].y)));assert.ok(maxStep<105,JSON.stringify({maxStep,samples}));
 const movement=Math.max(...samples.map(p=>Math.hypot(p.x-samples[0].x,p.y-samples[0].y))),span=Math.max(...samples.map(p=>p.w))-Math.min(...samples.map(p=>p.w));
 assert.ok(movement>30&&span>5,JSON.stringify({movement,span,samples}));
 // An edge click should fly first, then reveal a complete ring, not
 // teleport to the final center. Use the actual time-of-click bounds.
 await evaluate("document.activeElement?.blur();StudioAgentCompanion.setPlacement('right');document.querySelector('.agent-companion-avatar-button').focus();true");
 await until("(()=>{const n=document.querySelector('.studio-agent-companion'),r=n.getBoundingClientRect();return !n.hidden&&r.right>innerWidth-24&&!n.classList.contains('is-flying')&&!n.classList.contains('is-travelling')})()");
 const clickBounds=await evaluate("(()=>{const n=document.querySelector('.studio-agent-companion'),read=()=>{const r=n.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]};const before=read();n.querySelector('.agent-companion-avatar-button').click();return {before,instant:read(),revealed:!n.querySelector('.agent-companion-ring').hasAttribute('hidden')}})()");
 assert.ok(Math.hypot(clickBounds.instant[0]-clickBounds.before[0],clickBounds.instant[1]-clickBounds.before[1])<35&&!clickBounds.revealed,JSON.stringify(clickBounds));
 await wait(230);const mid=await motionSample();await until(ringOpen);await wait(450);const end=await ringState();
 const finish=[end.avatar[0]+end.avatar[2]/2,end.avatar[1]+end.avatar[3]/2],middle=[mid.x+mid.w/2,mid.y+mid.h/2];
 assert.ok(Math.hypot(finish[0]-clickBounds.before[0],finish[1]-clickBounds.before[1])>30&&Math.hypot(middle[0]-clickBounds.before[0],middle[1]-clickBounds.before[1])>1&&Math.hypot(finish[0]-middle[0],finish[1]-middle[1])>1,JSON.stringify({clickBounds,middle,finish}));
 await shot('ring-after-flight');await evaluate("document.querySelector('.agent-companion-avatar-button').click();document.activeElement?.blur();true");await until("document.querySelector('.agent-companion-ring').hasAttribute('hidden')");await wait(1250);
 const before=await position(),regionSamples=[];for(let i=0;i<24;i++){await wait(250);regionSamples.push(await position())}const after=await position();assert.ok(Math.max(...regionSamples.map(p=>Math.hypot(p[0]-before[0],p[1]-before[1])))>8,'expected independent safe roaming');assert.ok(regionSamples.some(p=>p[0]<before[0]-45||p[1]<before[1]-45),JSON.stringify({before,regionSamples}));
 await evaluate("(()=>{const b=document.querySelector('.studio-agent-companion').getBoundingClientRect(),n=document.createElement('button');n.id='agent-blocker';n.textContent='Fixture control';Object.assign(n.style,{position:'fixed',left:(b.left-5)+'px',top:(b.top-5)+'px',width:(b.width+10)+'px',height:(b.height+10)+'px',zIndex:'50'});document.querySelector('#workspace').append(n);return true})()");
 await until("(()=>{const a=document.querySelector('.studio-agent-companion'),x=a.getBoundingClientRect(),y=document.querySelector('#agent-blocker').getBoundingClientRect();return a.hidden||x.right<=y.left||x.left>=y.right||x.bottom<=y.top||x.top>=y.bottom})()");
 await evaluate("document.querySelector('#agent-blocker').remove();true");await wait(350);
 // Drag over the composer using real pointer capture, then release. Verify
 // that the actor begins its escape at the physical drop, without a snap.
 const dragStart=await evaluate("(()=>{const r=document.querySelector('.agent-companion-avatar-button').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()");
 await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:dragStart[0],y:dragStart[1]});
 const dragCenter=await evaluate("(()=>{const r=document.querySelector('.agent-companion-avatar-button').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()");
 const drop=await evaluate("(()=>{const r=document.querySelector('.chat-composer').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()");
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x:dragCenter[0],y:dragCenter[1],button:'left',clickCount:1});
 for(let i=1;i<=5;i++){await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:dragCenter[0]+(drop[0]-dragCenter[0])*i/5,y:dragCenter[1]+(drop[1]-dragCenter[1])*i/5,button:'left',buttons:1});await wait(35)}
 const dragBefore=await motionSample();assert.ok(Math.hypot(dragBefore.x+dragBefore.w/2-drop[0],dragBefore.y+dragBefore.h/2-drop[1])<4,JSON.stringify({dragBefore,drop}));
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:drop[0],y:drop[1],button:'left',clickCount:1});
 const dragInstant=await motionSample();assert.ok(Math.hypot(dragBefore.x-dragInstant.x,dragBefore.y-dragInstant.y)<5,JSON.stringify({dragBefore,dragInstant}));
 await wait(230);const dragMid=await motionSample();await until("(()=>{const n=document.querySelector('.studio-agent-companion'),r=n.getBoundingClientRect(),c=document.querySelector('.chat-composer').getBoundingClientRect();return !n.hidden&&(r.right<=c.left||r.left>=c.right||r.bottom<=c.top||r.top>=c.bottom)&&!n.classList.contains('is-escaping')&&!n.classList.contains('is-travelling')})()");
 const dragEnd=await motionSample();assert.ok(Math.hypot(dragBefore.x-dragMid.x,dragBefore.y-dragMid.y)>1&&Math.hypot(dragEnd.x-dragMid.x,dragEnd.y-dragMid.y)>1,JSON.stringify({dragBefore,dragMid,dragEnd}));
 await shot('drag-escape');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await until("document.querySelector('.studio-agent-companion').classList.contains('is-paused')");await wait(350);const stationary=await position();await wait(4900);assert.deepEqual(await position(),stationary);
 assert.equal(await evaluate("captureRequests"),2);
 console.log(JSON.stringify({onboarding,results,roaming:{before,after,preferredRegions:{leftmost:Math.min(...regionSamples.map(p=>p[0])),topmost:Math.min(...regionSamples.map(p=>p[1]))},whileTyping:movement,sizeVariation:span,minSize:Math.min(...samples.map(p=>p.w)),curveFrames:Math.max(...samples.map(p=>p.frames)),maxStep},ringFlight:{clickBounds,middle,finish},pointerApproach:{caught,held,selectedCenter,nearestCenter},dragFlight:{dragBefore,dragInstant,dragMid,dragEnd},reducedMotion:true,screenshots:temp},null,2));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
