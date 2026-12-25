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

assert.equal(await ev("typeof StudioPersonas.render==='function'&&typeof StudioPersonas.mountCompanion==='function'"),true);
await until("document.querySelector('.persona-companion')?.hidden===true");
await ev("go('personas');true");await until("document.querySelector('.persona-root .persona-profile')");
assert.equal(await ev("document.querySelectorAll('.persona-profile').length"),1);
await ev("document.querySelector('.persona-create input').value='Синтетический персонаж';document.querySelector('.persona-create form')?.requestSubmit();document.querySelector('.persona-create').requestSubmit();true");
await until("document.querySelectorAll('.persona-profile').length===2");
await until("!document.querySelector('.persona-companion').hidden&&document.querySelector('.persona-companion-name').textContent==='Синтетический персонаж'");
let current=await ev("api('/personas')");const id=current.activeId;assert.ok(id!=='default');
await ev("var setting=document.querySelector('.persona-settings input[type=text]');setting.value='Новый спутник';setting.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.persona-settings select').value='lumen';document.querySelector('.persona-settings select').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('.persona-settings').requestSubmit();true");
await until("document.querySelector('.persona-companion-name').textContent==='Новый спутник'");
await ev("StudioPersonas.setAction('working');true");assert.equal(await ev("document.querySelector('.persona-companion').dataset.action"),'working');
await ev("Array.from(document.querySelectorAll('.persona-reaction')).find(x=>x.textContent==='Запись речи').click();true");assert.equal(await ev("document.querySelector('.persona-preview-label').textContent"),'Запись речи');

await ev("document.querySelector('.persona-gallery-choice[data-builtin=pixelFox]').click();document.querySelector('.persona-settings').requestSubmit();true");
await until("document.querySelector('.persona-companion .persona-pixel-art[data-builtin=pixelFox]')");
assert.equal(await ev("document.querySelectorAll('.persona-gallery-choice[data-builtin^=pixel]').length"),5);
assert.ok(await ev("document.querySelector('.persona-companion .persona-pixel-sprite').querySelectorAll('rect').length")>20);
assert.equal((await ev("api('/personas')")).profiles.find(p=>p.id===id).builtin,'pixelFox');
assert.equal(calls.filter(x=>x.p==='/v1/chat/completions').length,0);
let quickBounds=await ev("(()=>{const r=document.querySelector('.persona-companion-button').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()");
await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:quickBounds[0],y:quickBounds[1]});
await send('Input.dispatchMouseEvent',{type:'mousePressed',x:quickBounds[0],y:quickBounds[1],button:'left',clickCount:1});
await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:quickBounds[0],y:quickBounds[1],button:'left',clickCount:1});
await until("!document.querySelector('.persona-quick-panel').hidden");
assert.equal(await ev("document.querySelector('.persona-companion-button').getAttribute('aria-expanded')"),'true');
assert.equal(await ev("document.querySelector('.persona-quick-send').disabled"),true);
await ev("const qPrompt=document.querySelector('.persona-quick-input');qPrompt.value='Синтетический запрос';qPrompt.dispatchEvent(new Event('input',{bubbles:true}));true");
assert.equal(calls.filter(x=>x.p==='/v1/chat/completions').length,0);
assert.equal(await ev("document.querySelector('.persona-quick-send').disabled"),false);
if(process.env.PERSONA_SCREENSHOT_DIR){await wait(300);const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(process.env.PERSONA_SCREENSHOT_DIR,'persona-desktop-fixture.png'),Buffer.from(shot.data,'base64'))}
await ev("document.querySelector('.persona-quick-send').click();true");
await until("document.querySelector('.persona-quick-panel').hidden&&document.querySelector('#shell').dataset.page==='chat'&&currentChat()?.messages?.at(-1)?.content==='Синтетический ответ'");
const quickSubmission=calls.filter(x=>x.p==='/v1/chat/completions');assert.equal(quickSubmission.length,1);assert.equal(quickSubmission[0].data.messages.at(-1).content,'Синтетический запрос');assert.equal(quickSubmission[0].data.historyScope,'chat');
await ev("go('personas');true");await until("document.querySelector('.persona-settings')");
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await wait(250);
await ev("document.querySelector('.persona-companion-button').click();true");await until("!document.querySelector('.persona-quick-panel').hidden");
assert.equal(await ev("(()=>{const r=document.querySelector('.persona-quick-panel').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1})()"),true);
if(process.env.PERSONA_SCREENSHOT_DIR){await wait(300);const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(process.env.PERSONA_SCREENSHOT_DIR,'persona-mobile-fixture.png'),Buffer.from(shot.data,'base64'))}
await ev("document.querySelector('.persona-quick-close').click();true");
await until("document.querySelector('.persona-quick-panel').hidden");
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
await wait(250);
console.log('PASS five pixel builtins, selected gallery sprite, actual click quick menu, explicit local chat submission and compact mobile bounds.');

const frame=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64'),firstImage=frame.indexOf(0x2c),block=frame.subarray(firstImage,frame.length-1),gif=Buffer.concat([frame.subarray(0,firstImage),block,block,Buffer.from([0x3b])]),assetPath=path.join(t,'fixture.gif');await fs.writeFile(assetPath,gif);
await send('DOM.enable');const doc=await send('DOM.getDocument');const q=await send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'.persona-action-row:first-child input[type=file]'});assert.ok(q.nodeId);
await send('DOM.setFileInputFiles',{nodeId:q.nodeId,files:[assetPath]});
await until("document.querySelector('.persona-action-row:first-child .persona-action-copy small')?.textContent.includes('2 кадр.')");
await until("document.querySelector('.persona-action-row:first-child img')?.naturalWidth===1");
await ev("Array.from(document.querySelectorAll('.persona-reaction')).find(x=>x.textContent==='Покой').click();true");await until("document.querySelector('.persona-preview-avatar img')?.naturalWidth===1");
await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await until("!document.querySelector('.persona-preview-avatar img')&&document.querySelector('.persona-preview-avatar .persona-art')");
await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});await until("document.querySelector('.persona-preview-avatar img')?.naturalWidth===1");
const bounds=await ev("(()=>{const r=document.querySelector('.persona-companion-button').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()");
await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:bounds[0],y:bounds[1]});await send('Input.dispatchMouseEvent',{type:'mousePressed',x:bounds[0],y:bounds[1],button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:750,y:360,buttons:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:750,y:360,button:'left',clickCount:1});await until("document.querySelector('.persona-companion').dataset.position==='custom'");
current=await ev("api('/personas')");let dragged=current.profiles.find(p=>p.id===id);assert.equal(dragged.position,'custom');assert.ok(dragged.x>.4&&dragged.x<.7&&dragged.y>.25&&dragged.y<.65,'mouse drag saved '+JSON.stringify([dragged.x,dragged.y]));
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:3});await wait(300);
const touch=await ev("(()=>{const r=document.querySelector('.persona-companion-button').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()");
await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:touch[0],y:touch[1]}]});await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:80,y:560}]});await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
for(let i=0;i<30;i++){await wait(150);current=await ev("api('/personas')");dragged=current.profiles.find(p=>p.id===id);if(dragged.x<.35&&dragged.y>.55)break}
assert.ok(dragged.x<.35&&dragged.y>.55,'touch drag saved '+JSON.stringify([dragged.x,dragged.y]));await send('Emulation.setTouchEmulationEnabled',{enabled:false});

for(const width of [1440,844,768,390,320]){for(const theme of ['light','dark']){
 await send('Emulation.setDeviceMetricsOverride',{width,height:width===844?390:width===768?512:900,deviceScaleFactor:1,mobile:width<500});await ev("document.documentElement.classList.toggle('light',"+String(theme==='light')+");document.documentElement.classList.toggle('dark',"+String(theme==='dark')+");true");await wait(250);
 if(width===844||width===768){await ev("go('home');go('personas');true");await until("document.querySelector('.persona-settings')");await wait(200);console.log('Tablet',width,theme,await ev("(()=>{const w=document.querySelector('#workspace'),r=w.getBoundingClientRect();return {cw:document.documentElement.clientWidth,sw:document.documentElement.scrollWidth,w:r.width,x:r.x,inner:innerWidth}})()"));}
 if(!await ev("document.documentElement.scrollWidth<=innerWidth+1"))console.log('Overflow',width,theme,await ev("[...document.querySelectorAll('.persona-root,.persona-root *')].map(e=>{const r=e.getBoundingClientRect();return {class:e.className,w:r.width,x:r.x,right:r.right,sw:e.scrollWidth,cw:e.clientWidth}}).filter(x=>x.right>innerWidth+1||x.sw>x.cw+3).slice(0,40)")); assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true,'personas overflow '+width+' '+theme);
 assert.equal(await ev("(()=>{const r=document.querySelector('.persona-companion').getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1})()"),true,'companion containment '+width+' '+theme);
}}
await send('Page.reload');await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioPersonas");
await until("document.querySelector('.persona-companion-name')?.textContent==='Новый спутник'");assert.equal(await ev("document.querySelector('.persona-companion').dataset.position"),'custom');
await ev("go('personas');true");await until("document.querySelector('.persona-settings')");
await ev("document.querySelector('.persona-checkbox input').click();document.querySelector('.persona-settings').requestSubmit();true");await until("document.querySelector('.persona-companion').hidden===true");
await ev("Array.from(document.querySelectorAll('.persona-controls button')).find(x=>x.textContent==='Удалить персонажа').click();true");await confirm(false);await wait(200);assert.equal((await ev("api('/personas')")).profiles.length,2);
await ev("Array.from(document.querySelectorAll('.persona-controls button')).find(x=>x.textContent==='Удалить персонажа').click();true");await confirm(true);await until("document.querySelectorAll('.persona-profile').length===1");assert.equal((await ev("api('/personas')")).activeId,'default');
console.log('PASS actual Studio index persona editor: hidden default; create/select/rename/settings; action preview; bounded GIF upload & preview, reduced-motion fallback; actual mouse/touch drag; 1440/844/768/390/320 dark/light; restart persistence; hide and confirm delete. Synthetic encrypted store only.');
}finally{ws?.close();if(child){child.kill();await wait(1000)}await new Promise(r=>server.close(r));if(t.startsWith(path.join(os.tmpdir(),'studio-personas-browser-')))await fs.rm(t,{recursive:true,force:true}).catch(()=>{})}
