import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createOnlineAI} from '../online-ai.mjs';
import {createPersonas} from '../agent-personas.mjs';
const pub=new URL('../public/',import.meta.url), app=new URL('../',import.meta.url),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const t=await fs.mkdtemp(path.join(os.tmpdir(),'studio-personas-browser-')),profile=path.join(t,'profile');
const unit=createOnlineAI({json:(_,__,v)=>v,body:async req=>req.input,fetcher:async()=>{throw Error('Network forbidden in fixture')}});
const catalog=await unit.handle({method:'GET'},{},new URL('http://127.0.0.1/v1/online/catalog'));unit.close();
const localCatalog=JSON.parse(await fs.readFile(new URL('catalog.json',app),'utf8')).map(m=>({...m,installed:true,available:true,validation:{state:'passed'}}));
const personasDir=path.join(t,'personas-fixture');await fs.mkdir(personasDir);const personas=createPersonas({dataDirectory:personasDir,json:(res,status,value)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value))},body:async(req,limit)=>{const pieces=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>limit)throw Error('fixture body exceeded');pieces.push(chunk)}return JSON.parse(Buffer.concat(pieces).toString())}});
const agentDialog={revision:0,settings:{model:'qwen3.5:4b',reasoning:false,contextMessages:24,autoArchive:true,archiveAfter:60,voiceReply:false},messages:[],archives:[],projectId:'',projectName:'',pending:null};
const calls=[],fixtureProject={id:'fixture-project',name:'Fixture Project',location:'Projects/Workspaces/Fixture',updated:'2026-12-23T12:00:00Z',section:'test'};
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf','.txt':'text/plain;charset=utf-8'};
const allowed=new Set(await fs.readdir(pub));
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://127.0.0.1'),p=u.pathname;
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; worker-src 'none'");
 if(p==='/v1/personas'||p.startsWith('/v1/personas/')){if(req.headers.authorization!=='Bearer fixture-key-not-real'){res.writeHead(401);res.end();return}return personas.handle(req,res,u)}
 if(p.startsWith('/v1/')){
 let data=null;if(req.method!=='GET'){const pieces=[];for await(const chunk of req)pieces.push(chunk);try{data=JSON.parse(Buffer.concat(pieces).toString())}catch{}}
 calls.push({p,method:req.method,data});let result={};
 if(p==='/v1/models')result={data:localCatalog};
 else if(p==='/v1/system/status')result={running:false,queue:0,gpu:{name:'Fixture GPU',used:0,total:3072,load:0,temp:42},ram:{used:7*1024**3,total:16*1024**3},models:localCatalog.length,total:localCatalog.length};
 else if(p==='/v1/projects')result={projects:[fixtureProject],binarySupported:true};
 else if(p==='/v1/projects/files')result={files:[{path:'notes.md',size:5,textEditable:true}],folders:[],project:fixtureProject};
 else if(p==='/v1/projects/read')result={content:'notes'};
 else if(p==='/v1/projects/download'){res.writeHead(200,{'content-type':'application/octet-stream'});res.end('notes');return}
 else if(p==='/v1/projects/write')result={ok:true};
 else if(p==='/v1/projects/folders')result={folders:[],root:'Projects/Workspaces'};
 else if(p==='/v1/projects/trash')result={projects:[]};
 else if(p==='/v1/jobs')result=[];
 else if(p==='/v1/agent-dialog')result=structuredClone(agentDialog);
 else if(p==='/v1/agent-dialog/send'){const turnId=data.turnId;agentDialog.messages.push({id:turnId+'-user',turnId,role:'user',content:data.content,created:Date.now(),projectId:'',projectName:'',model:agentDialog.settings.model},{id:turnId+'-assistant',turnId,role:'assistant',content:'Synthetic persona reply',created:Date.now(),projectId:'',projectName:'',model:agentDialog.settings.model,status:'done',files:[]});agentDialog.revision++;result={state:structuredClone(agentDialog)}}
 else if(p==='/v1/chat/completions')result={id:'11111111-2222-4333-8444-555555555555',state:'done',kind:'chat',model:data?.model,result:{text:'Синтетический ответ',tokens:3,seconds:0.1}};
 else if(p==='/v1/online/catalog'||p==='/v1/online/catalog/refresh')result=catalog;
 else if(p==='/v1/online/session')result={session:'mock-opaque-handle',expiresAt:Date.now()+100000};
 else if(p==='/v1/online/disconnect')result={ok:true};
 else if(p==='/v1/online/completions')result={text:'fixture answer',model:'fixture model',elapsedMs:1000,usage:{inputTokens:3,outputTokens:4,costUSD:0}};
 else if(p==='/v1/exchange')result={input:[],output:[]};
 else if(p==='/v1/hooks')result={hooks:[]};
 res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(result));return;
 }
 const name=p==='/'?'index.html':p.slice(1);if(!allowed.has(name)){res.writeHead(404);res.end();return}
 res.writeHead(200,{'content-type':mime[path.extname(name)]||'application/octet-stream','cache-control':'no-store'});res.end(await fs.readFile(new URL(name,pub)));
 }catch{res.writeHead(500);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let child,ws;const pending=new Map();let seq=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function ev(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+r.exceptionDetails.text);return r.result.value}
async function until(expr){for(let i=0;i<100;i++){if(await ev(expr))return;await wait(150)}throw Error('Timeout: '+expr)}
async function confirm(yes=true){await until("document.querySelector('.confirm-card button')");await ev("document.querySelector('.confirm-card button."+ (yes?'danger':'ghost') +"').click();true")}
const selector=t=>"([...document.querySelectorAll('#workspace .oa-button')].find(x=>x.textContent==="+JSON.stringify(t)+"))";
async function click(t){await ev(selector(t)+".click();true")}
try{
child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}assert.ok(port);
const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});await until("document.readyState==='complete'&&window.StudioOnline");
await ev("sessionStorage.setItem('localAIKey','fixture-key-not-real');true");await send('Page.reload');await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioOnline");

assert.equal(await ev("typeof StudioPersonas.render==='function'&&typeof StudioPersonas.getActive==='function'&&typeof StudioAgentCompanion.mount==='function'"),true);
await until("StudioPersonas.getActive().profile?.id==='default'&&document.querySelector('.studio-agent-companion .agent-companion-question')");
await ev("go('personas');true");await until("document.querySelector('.persona-root .persona-profile')");
assert.equal(await ev("document.querySelectorAll('.persona-profile').length"),1);
await ev("document.querySelectorAll('.persona-gallery-mode')[1].click();document.querySelector('.persona-create input').value='Синтетический персонаж';document.querySelector('.persona-create form')?.requestSubmit();document.querySelector('.persona-create').requestSubmit();true");
await until("document.querySelectorAll('.persona-profile').length===2");
await until("StudioPersonas.getActive().profile?.name==='Синтетический персонаж'&&document.querySelector('.studio-agent-companion .persona-pixel-art[data-builtin=pixelCat]')");
let current=await ev("api('/personas')");const id=current.activeId;assert.ok(id!=='default');
await ev("var setting=document.querySelector('.persona-settings input[type=text]');setting.value='Новый спутник';setting.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.persona-create-choice[data-builtin=lumen]').click();document.querySelector('.persona-settings').requestSubmit();true");
await until("StudioPersonas.getActive().profile?.name==='Новый спутник'");
await ev("StudioPersonas.setAction('working');true");assert.equal(await ev("document.querySelector('.studio-agent-companion').dataset.action"),'working');assert.equal(await ev("document.querySelector('.studio-agent-companion .persona-generic-scene')?.dataset.sceneAction"),'working');
await ev("Array.from(document.querySelectorAll('.persona-reaction')).find(x=>x.textContent==='Запись речи').click();true");assert.equal(await ev("document.querySelector('.persona-preview-label').textContent"),'Запись речи');

await ev("document.querySelector('.persona-create-choice[data-builtin=pixelFox]').click();document.querySelector('.persona-settings').requestSubmit();true");
await until("document.querySelector('.studio-agent-companion .persona-pixel-art[data-builtin=pixelFox]')");
assert.equal(await ev("document.querySelectorAll('.persona-create-choice[data-builtin^=pixel]').length"),5);
assert.ok(await ev("document.querySelector('.studio-agent-companion .persona-pixel-sprite').querySelectorAll('rect').length")>20);
assert.equal((await ev("api('/personas')")).profiles.find(p=>p.id===id).builtin,'pixelFox');

// The preview must differ in shape and movement, not merely the state color.
const reactionResults=[];
for(const act of ['idle','thinking','working','success','error','recording']){
  const reaction=await ev("(()=>{const b=document.querySelector('.persona-reaction[data-action="+act+"]');b.click();const a=document.querySelector('.persona-preview-avatar'),e=a.querySelector('.persona-action-effect'),m=e.querySelector('.persona-effect-motif');return {state:e.dataset.reaction,icon:b.querySelector('svg path').getAttribute('d'),motif:m.querySelector('path').getAttribute('d'),animation:getComputedStyle(m).animationName,hidden:e.getAttribute('aria-hidden'),body:a.querySelector('.persona-pixel-art')?.dataset.action,pressed:b.getAttribute('aria-pressed')}})()");
  assert.equal(reaction.state,act);assert.equal(reaction.body,act);assert.equal(reaction.pressed,'true');assert.equal(reaction.hidden,'true');reactionResults.push(reaction);
}
for(const key of ['icon','motif','animation'])assert.equal(new Set(reactionResults.map(r=>r[key])).size,6,key+' must distinguish every action');
assert.equal(await ev("StudioPersonas.getActive().action"),'working','preview must not change actual activity');

await ev("document.querySelector('.persona-reaction[data-action=working]').click();true");
const scenes=await ev("(()=>{const a=document.querySelector('.persona-preview-avatar'),nodes=[...a.querySelectorAll('.persona-work-scene')],actor=a.querySelector('.persona-work-actor'),animations=[...nodes,actor].map(n=>n.getAnimations()[0]);if(nodes.length!==3||animations.some(a=>!a))return null;const states=[];for(const ms of [1000,5000,9000,13000]){for(const animation of animations){animation.pause();animation.currentTime=ms}states.push({visible:nodes.filter(n=>Number(getComputedStyle(n).opacity)>.9).map(n=>n.dataset.scene),pose:getComputedStyle(actor).transform})}return states})()");
assert.deepEqual(scenes?.map(s=>s.visible),[['laptop'],['desktop'],['tablet'],['laptop']],'work cycle stays active through all poses and repeats');
assert.equal(new Set(scenes.slice(0,3).map(s=>s.pose)).size,3);
assert.equal(await ev("document.querySelector('.studio-agent-companion .persona-work-scene[data-scene=laptop]')!==null"),true,'real working avatar has the same scene');
if(process.env.PERSONA_SCREENSHOT_DIR){for(const [ms,name] of [[1000,'laptop'],[5000,'desktop'],[9000,'tablet']]){await ev("(()=>{const a=document.querySelector('.persona-preview-avatar');for(const n of a.querySelectorAll('.persona-work-scene,.persona-work-actor')){const t=n.getAnimations()[0];t.pause();t.currentTime="+ms+"}return true})()");const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(process.env.PERSONA_SCREENSHOT_DIR,'persona-work-'+name+'.png'),Buffer.from(shot.data,'base64'))}}
await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
await until("getComputedStyle(document.querySelector('.persona-preview-avatar .persona-work-scene')).animationName==='none'");
assert.deepEqual(await ev("Array.from(document.querySelectorAll('.persona-preview-avatar .persona-work-scene')).filter(n=>Number(getComputedStyle(n).opacity)>.9).map(n=>n.dataset.scene)"),['laptop']);
await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
await until("getComputedStyle(document.querySelector('.persona-preview-avatar .persona-work-scene')).animationName==='persona-laptop-cycle'");
console.log('PASS continuous 12-second work cycle: laptop/desktop/tablet/loop, 3 poses, actual avatar, static accessibility view.');


assert.equal(calls.filter(x=>x.p==='/v1/chat/completions').length,0);
// Genuine pointer click opens the new local conversation panel, never auto-submits.
await ev("document.querySelector('.persona-preview-box').scrollIntoView({block:'center',behavior:'instant'});true");await wait(300);
const availableControl="(()=>{const root=document.querySelector('.studio-agent-companion');return !!root&&!root.hidden&&!!root.querySelector('.agent-companion-avatar-button:not([hidden])')})()";
await until(availableControl);
const controlBounds="(()=>{const r=document.querySelector('.studio-agent-companion .agent-companion-avatar-button:not([hidden])').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()";
await ev("document.querySelector('.studio-agent-companion .agent-companion-avatar-button:not([hidden])').click();true");await until("document.querySelector('.agent-companion-ring:not([hidden]) .agent-ring-sector[data-action=chat]')");
await ev("document.querySelector('.agent-ring-sector[data-action=chat]').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));true");await until("document.querySelector('.agent-companion-dialog:not([hidden]) .agent-dlg-model')?.value");
assert.equal(await ev("document.querySelector('.agent-companion-dialog .agent-dlg-send').disabled"),true);
await ev("const d=document.querySelector('.agent-companion-dialog .agent-dlg-draft');d.value='Synthetic persona turn';d.dispatchEvent(new Event('input',{bubbles:true}));true");
assert.equal(calls.filter(x=>x.p==='/v1/agent-dialog/send').length,0);
assert.equal(await ev("document.querySelector('.agent-companion-dialog .agent-dlg-send').disabled"),false);
if(process.env.PERSONA_SCREENSHOT_DIR){await wait(300);const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(process.env.PERSONA_SCREENSHOT_DIR,'persona-desktop-fixture.png'),Buffer.from(shot.data,'base64'))}
await ev("document.querySelector('.agent-companion-dialog .agent-dlg-send').click();true");await until("document.querySelector('.agent-companion-dialog .conversation-message.assistant')?.textContent.includes('Synthetic persona reply')");
assert.equal(await ev("document.querySelector('#shell').dataset.page"),'personas','compact conversation must not navigate away');
const quickSubmission=calls.filter(x=>x.p==='/v1/agent-dialog/send');assert.equal(quickSubmission.length,1);assert.equal(quickSubmission[0].data.content,'Synthetic persona turn');assert.equal(calls.filter(x=>x.p==='/v1/chat/completions').length,0);
await ev("document.querySelector('.agent-companion-dialog-actions button:last-child').click();true");await until("document.querySelector('.agent-companion-dialog').hidden");
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await wait(300);
await ev("document.querySelector('.persona-preview-box').scrollIntoView({block:'center',behavior:'instant'});true");await until(availableControl);
await ev("document.querySelector('.studio-agent-companion .agent-companion-avatar-button:not([hidden])').click();true");await until("document.querySelector('.agent-companion-ring:not([hidden]) .agent-ring-sector[data-action=chat]')");await ev("document.querySelector('.agent-ring-sector[data-action=chat]').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));true");await until("document.querySelector('.agent-companion-dialog:not([hidden]) .conversation-message.assistant')");
assert.equal(await ev("(()=>{const r=document.querySelector('.agent-companion-dialog').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1})()"),true);
if(process.env.PERSONA_SCREENSHOT_DIR){await wait(300);const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(process.env.PERSONA_SCREENSHOT_DIR,'persona-mobile-fixture.png'),Buffer.from(shot.data,'base64'))}
await ev("document.querySelector('.agent-companion-dialog-actions button:last-child').click();true");await until("document.querySelector('.agent-companion-dialog').hidden");
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});await wait(250);
console.log('PASS five pixel builtins, selected gallery sprite, persistent compact dialogue, explicit local submission, and mobile bounds.');
const frame=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64'),firstImage=frame.indexOf(0x2c),block=frame.subarray(firstImage,frame.length-1),gif=Buffer.concat([frame.subarray(0,firstImage),block,block,Buffer.from([0x3b])]),assetPath=path.join(t,'fixture.gif');await fs.writeFile(assetPath,gif);
await send('DOM.enable');const doc=await send('DOM.getDocument');const q=await send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'.persona-action-row:first-child input[type=file]'});assert.ok(q.nodeId);
await send('DOM.setFileInputFiles',{nodeId:q.nodeId,files:[assetPath]});
await until("document.querySelector('.persona-action-row:first-child .persona-action-copy small')?.textContent.includes('2 кадр.')");
await until("document.querySelector('.persona-action-row:first-child img')?.naturalWidth===1");
await ev("Array.from(document.querySelectorAll('.persona-reaction')).find(x=>x.textContent==='Покой').click();true");await until("document.querySelector('.persona-preview-avatar img')?.naturalWidth===1");assert.equal(await ev("document.querySelector('.persona-preview-avatar .persona-action-effect').dataset.reaction"),'idle');
await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await until("!document.querySelector('.persona-preview-avatar img')&&document.querySelector('.persona-preview-avatar .persona-art')");assert.equal(await ev("getComputedStyle(document.querySelector('.persona-preview-avatar .persona-effect-motif')).animationName"),'none');
await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});await until("document.querySelector('.persona-preview-avatar img')?.naturalWidth===1");assert.equal(await ev("document.querySelector('.persona-preview-avatar .persona-action-effect').dataset.reaction"),'idle');
// Dragging now persists browser-local dock and height instead of mutating the server profile.
const loc=()=>ev("JSON.parse(localStorage.getItem('studioAgentCompanionV1')||'null')");
const profilePosition=p=>({position:p.position,x:p.x,y:p.y});
const originalPosition=profilePosition((await ev("api('/personas')")).profiles.find(p=>p.id===id));
await ev("document.querySelector('.persona-preview-box').scrollIntoView({block:'center',behavior:'instant'});true");
const expanded="(()=>{const b=document.querySelector('.studio-agent-companion .agent-companion-avatar-button');if(!b||b.hidden||b.closest('.studio-agent-companion').hidden)return false;const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()";
const boundsExpr="(()=>{const r=document.querySelector('.agent-companion-avatar-button').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()";
await until(expanded);const bounds=await ev(boundsExpr);
await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:bounds[0],y:bounds[1]});await send('Input.dispatchMouseEvent',{type:'mousePressed',x:bounds[0],y:bounds[1],button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:40,y:360,buttons:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:40,y:360,button:'left',clickCount:1});
await until("JSON.parse(localStorage.getItem('studioAgentCompanionV1')||'null')?.dock==='left'");let dragged=await loc();assert.ok(dragged.y>.25&&dragged.y<.65&&!dragged.hidden,'mouse dock saved '+JSON.stringify(dragged));
assert.deepEqual(profilePosition((await ev("api('/personas')")).profiles.find(p=>p.id===id)),originalPosition,'drag leaves server profile position unchanged');
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:3});await wait(300);
await ev("document.querySelector('.persona-preview-box').scrollIntoView({block:'center',behavior:'instant'});true");await until(expanded);const touch=await ev(boundsExpr);
await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:touch[0],y:touch[1]}]});await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:352,y:560}]});await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
await until("JSON.parse(localStorage.getItem('studioAgentCompanionV1')||'null')?.dock==='right'");dragged=await loc();assert.ok(dragged.y>.55&&dragged.y<.80&&!dragged.hidden,'touch dock saved '+JSON.stringify(dragged));await send('Emulation.setTouchEmulationEnabled',{enabled:false});assert.equal(await ev("(()=>{const b=document.querySelector('.persona-reaction[data-action=error]');b.click();const e=document.querySelector('.persona-preview-avatar .persona-action-effect'),r=e.getBoundingClientRect();return e.dataset.reaction==='error'&&r.width>0&&r.left>=0&&r.right<=innerWidth})()"),true);
assert.deepEqual(profilePosition((await ev("api('/personas')")).profiles.find(p=>p.id===id)),originalPosition,'touch drag leaves server profile position unchanged');

for(const width of [1440,844,768,390,320]){for(const theme of ['light','dark']){
 await send('Emulation.setDeviceMetricsOverride',{width,height:width===844?390:width===768?512:900,deviceScaleFactor:1,mobile:width<500});await ev("document.documentElement.classList.toggle('light',"+String(theme==='light')+");document.documentElement.classList.toggle('dark',"+String(theme==='dark')+");true");await wait(450);
 if(width===844||width===768){await ev("go('home');go('personas');true");await until("document.querySelector('.persona-settings')");await wait(200);console.log('Tablet',width,theme,await ev("(()=>{const w=document.querySelector('#workspace'),r=w.getBoundingClientRect();return {cw:document.documentElement.clientWidth,sw:document.documentElement.scrollWidth,w:r.width,x:r.x,inner:innerWidth}})()"));}
 if(!await ev("document.documentElement.scrollWidth<=innerWidth+1"))console.log('Overflow',width,theme,await ev("[...document.querySelectorAll('.persona-root,.persona-root *')].map(e=>{const r=e.getBoundingClientRect();return {class:e.className,w:r.width,x:r.x,right:r.right,sw:e.scrollWidth,cw:e.clientWidth}}).filter(x=>x.right>innerWidth+1||x.sw>x.cw+3).slice(0,40)")); assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true,'personas overflow '+width+' '+theme);
 assert.equal(await ev("(()=>{const b=document.querySelector('.studio-agent-companion');if(b.hidden)return true;const r=b.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1})()"),true,'companion containment '+width+' '+theme);
}}
await send('Page.reload');await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioPersonas");
await until("StudioPersonas.getActive().profile?.name==='Новый спутник'");assert.deepEqual(await loc(),dragged,'browser-local dock and height persist across reload');
await ev("go('personas');true");await until("document.querySelector('.persona-settings')");
assert.equal(await ev("StudioAgentCompanion.isVisible()"),true);
await ev("document.querySelector('.persona-visibility').click();true");
await until("StudioAgentCompanion.isVisible()===false&&JSON.parse(localStorage.getItem('studioAgentCompanionV1')).hidden===true");
assert.equal(await ev("document.querySelector('.persona-visibility').getAttribute('aria-pressed')"),'false');
assert.equal((await ev("api('/personas')")).profiles.find(p=>p.id===id).visible,true,'local hide does not change server profile');
await ev("document.querySelector('.persona-visibility').click();true");await until("StudioAgentCompanion.isVisible()===true&&!JSON.parse(localStorage.getItem('studioAgentCompanionV1')).hidden");
// The form's explicit visibility change also affects the current browser even after a local drag.
await ev("document.querySelector('.persona-checkbox input').click();document.querySelector('.persona-settings').requestSubmit();true");
await until("StudioAgentCompanion.isVisible()===false&&JSON.parse(localStorage.getItem('studioAgentCompanionV1')).hidden===true");
await send('Page.reload');await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&StudioPersonas.getActive().profile?.name==='Новый спутник'");
assert.equal(await ev("StudioAgentCompanion.isVisible()"),false);
await ev("go('personas');true");await until("document.querySelector('.persona-settings')");
await ev("Array.from(document.querySelectorAll('.persona-controls button')).find(x=>x.textContent==='Удалить персонажа').click();true");await confirm(false);await wait(200);assert.equal((await ev("api('/personas')")).profiles.length,2);
await ev("Array.from(document.querySelectorAll('.persona-controls button')).find(x=>x.textContent==='Удалить персонажа').click();true");await confirm(true);await until("document.querySelectorAll('.persona-profile').length===1");assert.equal((await ev("api('/personas')")).activeId,'default');
assert.equal(await ev("StudioAgentCompanion.isVisible()"),false,'profile selection/deletion preserves the local hide preference');
console.log('PASS actual Studio index persona editor: visible default fallback; create/select/rename/settings; action preview; bounded GIF upload & preview, reduced-motion fallback; actual mouse/touch browser-local dock; 1440/844/768/390/320 dark/light; restart persistence; explicit local hide/show and confirm delete. Synthetic encrypted store only.');

}finally{ws?.close();if(child){child.kill();await wait(1000)}await new Promise(r=>server.close(r));if(t.startsWith(path.join(os.tmpdir(),'studio-personas-browser-')))await fs.rm(t,{recursive:true,force:true}).catch(()=>{})}
