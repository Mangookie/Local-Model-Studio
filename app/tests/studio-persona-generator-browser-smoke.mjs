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
const plan={"grid":["................","..00........00..","..010......010..","..0110....0110..","..011100001110..","..011111111110..","..011111111110..","..015111115110..","..015111115110..","..011122111110..","..011111111110..","...0113333110...","....00000000....",".....00..00.....","................","................"],"motions":{"idle":{"kind":"bob","ms":800,"power":1},"thinking":{"kind":"tilt","ms":920,"power":2},"working":{"kind":"bounce","ms":1040,"power":3},"success":{"kind":"jump","ms":1160,"power":1},"error":{"kind":"shake","ms":1280,"power":2},"recording":{"kind":"pulse","ms":1400,"power":3}}}; const calls=[],fixtureProject={id:'fixture-project',name:'Fixture Project',location:'Projects/Workspaces/Fixture',updated:'2026-12-23T12:00:00Z',section:'test'};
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
 else if(p==='/v1/chat/completions')result={id:'11111111-2222-4333-8444-555555555555',state:'done',kind:'chat',model:data?.model,result:{text:data?.personaDesign?JSON.stringify(plan):'Синтетический ответ',tokens:3,seconds:0.1}};
 else if(p==='/v1/online/catalog'||p==='/v1/online/catalog/refresh')result=catalog;
 else if(p==='/v1/online/session')result={session:'mock-opaque-handle',expiresAt:Date.now()+100000};
 else if(p==='/v1/online/disconnect')result={ok:true};
 else if(p==='/v1/online/completions')result={text:JSON.stringify(plan),model:'fixture model',elapsedMs:1000,usage:{inputTokens:3,outputTokens:4,costUSD:0}};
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


async function openGenerator(){await until("document.querySelector('.persona-create-trigger')");await ev("document.querySelector('.persona-create-trigger').click();true");await until("document.querySelector('.persona-creation-dialog[open]')");await ev("document.querySelectorAll('.persona-creation-choice')[1].click();true");await until("document.querySelector('.persona-generator')")}
let checks=0;function check(v,m){assert.ok(v,m);checks++}
await ev("go('personas');true");await openGenerator();await until("document.querySelector('.persona-generator select option[value=\"qwen3.5:4b\"]')");
const setName=name=>ev("(()=>{const n=document.querySelector('.persona-generator input[placeholder=\"Имя персонажа\"]');n.value="+JSON.stringify(name)+";n.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
const clickGen=text=>ev("Array.from(document.querySelectorAll('.persona-generator button')).find(b=>b.textContent==="+JSON.stringify(text)+").click();true");
await setName('AI-кот');await ev("(()=>{const n=Array.from(document.querySelectorAll('.persona-generator select')).find(s=>s.querySelector('option[value=cat]'));n.value='cat';n.dispatchEvent(new Event('change',{bubbles:true}));return true})()");await clickGen('Сгенерировать');await until("!document.querySelector('.persona-gen-preview').hidden&&document.querySelector('.persona-gen-figure .persona-ai-sprite')");
check(calls.filter(x=>x.p==='/v1/chat/completions').length===1,'local request once');
const localCall=calls.find(x=>x.p==='/v1/chat/completions').data;check(localCall.personaDesign===true&&localCall.max_tokens===1024&&localCall.messages.length===1&&!localCall.projectId,'bounded request, no private context');
check((await ev("api('/personas')")).profiles.length===1,'preview does not save');
if(process.env.PERSONA_GENERATOR_SCREENSHOT){await ev("document.querySelector('.persona-generator').scrollIntoView({block:'start'});true");await wait(300);const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(process.env.PERSONA_GENERATOR_SCREENSHOT,Buffer.from(shot.data,'base64'));}
for(const [a,kind] of Object.entries({idle:'bob',thinking:'tilt',working:'bounce',success:'jump',error:'shake',recording:'pulse'})){await ev("document.querySelector('.persona-gen-preview [data-action=\""+a+"\"]').click();true");check(await ev("document.querySelector('.persona-gen-figure .persona-ai-art').dataset.motion==="+JSON.stringify(kind)+"&&getComputedStyle(document.querySelector('.persona-gen-figure .persona-ai-sprite')).animationName.startsWith('persona-ai-')"),'motion '+a)}
await clickGen('Сохранить нового персонажа');await until("document.querySelector('.studio-agent-companion .persona-ai-sprite')");const saved=await ev("api('/personas')");check(saved.profiles.length===2&&saved.profiles.at(-1).name==='AI-кот'&&saved.profiles.at(-1).design.grid.length===16&&saved.profiles.at(-1).design.shape==='cat','saved generated profile');
await ev("StudioPersonas.setAction('working');true");check(await ev("document.querySelector('.studio-agent-companion .persona-ai-art').dataset.motion==='bounce'"),'generated companion action');
await send('Page.reload');await until("document.querySelector('.studio-agent-companion .persona-ai-sprite')");check((await ev("api('/personas')")).profiles.length===2,'stored across reload');
await ev("go('personas');true");await openGenerator();await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await wait(250);
check(await ev("document.documentElement.scrollWidth<=391&&document.querySelector('.persona-generator').getBoundingClientRect().width>280"),'mobile layout');
await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await wait(250);check(await ev("getComputedStyle(document.querySelector('.studio-agent-companion .persona-ai-sprite')).animationName==='none'"),'reduced motion');
await send('Emulation.clearDeviceMetricsOverride');
await ev("StudioPersonaCreation.close();go('online');true");await until("document.querySelector('#workspace input[type=password]')");await ev("document.querySelector('#workspace input[type=password]').value='mock-secret-1234';true");await click('Подключить ключ');await until("StudioOnline.chatConfig().connected");
await ev("go('personas');true");await openGenerator();await setName('AI-онлайн');
await ev("(()=>{const n=Array.from(document.querySelectorAll('.persona-generator select')).find(s=>s.querySelector('option[value=online]'));n.value='online';n.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
await clickGen('Сгенерировать');await confirm(false);await until("document.querySelector('.persona-generator .persona-status').textContent.includes('не был отправлен')");
check(calls.filter(x=>x.p==='/v1/online/completions').length===0,'no external transmission after decline');
await clickGen('Сгенерировать');await confirm(true);await until("!document.querySelector('.persona-gen-preview').hidden&&document.querySelector('.persona-gen-figure .persona-ai-sprite')");
const online=calls.filter(x=>x.p==='/v1/online/completions');check(online.length===1&&online[0].data.messages.length===1&&online[0].data.consent===true&&online[0].data.billingConsent===false,'online uses explicit free-only consent and only design description');
await clickGen('Сохранить нового персонажа');await until("StudioPersonas.getActive().profile?.name==='AI-онлайн'");
const final=await ev("api('/personas')");check(final.profiles.at(-1).design.source.kind==='online'&&final.profiles.length===3,'online generated profile saved atomically');
// Import UI: synthetic image from an actual browser canvas, no user files.
await ev("go('personas');true");await until("document.querySelector('.persona-create-trigger')");
await ev("document.querySelector('.persona-create-trigger').click();true");await until("document.querySelector('.persona-creation-dialog[open]')");
const png=await ev("(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');x.fillStyle='#ff9955';x.fillRect(12,12,40,40);return c.toDataURL('image/png').split(',')[1]})()");
const states=['idle','thinking','working','success','error','recording'],packageData={format:'studio-persona-package-v1',name:'Fixture package',size:76,assets:Object.fromEntries(states.map(s=>[s,png]))};
const attach=async(value,selector,name='fixture.studio-persona-package.json')=>ev("(()=>{const f=new File(["+JSON.stringify(value)+"],"+JSON.stringify(name)+",{type:'application/json'}),d=new DataTransfer();d.items.add(f);const input=document.querySelector("+JSON.stringify(selector)+");input.files=d.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
check(await ev("(()=>{const d=document.querySelector('.persona-creation-description');d.value='Synthetic shared description';d.dispatchEvent(new Event('input',{bubbles:true}));const p=document.querySelector('.persona-creation-prompt').value;return p.includes('Synthetic shared description')&&p.includes('recording')&&p.includes('studio-persona-design-v1')&&p.includes('character.studio-persona-design.json')})()"),'technical prompt shared and truthful');
await attach(JSON.stringify({...packageData,assets:{...packageData.assets,working:btoa('not an image')}}),'.persona-creation-dialog input[accept=".json,application/json"]');
await until("document.querySelector('.persona-creation-dialog .persona-status').classList.contains('persona-error')");check((await ev("api('/personas')")).profiles.length===3,'invalid package changes nothing');
await attach(JSON.stringify(packageData),'.persona-creation-dialog input[accept=".json,application/json"]');
await until("!document.querySelector('.persona-creation-submit').disabled&&document.querySelectorAll('.persona-creation-thumb img').length===6");
for(const w of [1440,390,320]){await send('Emulation.setDeviceMetricsOverride',{width:w,height:w===1440?900:844,deviceScaleFactor:1,mobile:w!==1440});await wait(250);check(await ev("(()=>{const r=document.querySelector('.persona-creation-dialog').getBoundingClientRect();return r.left>=0&&r.right<=visualViewport.width+1&&r.top>=0&&r.bottom<=visualViewport.height+1&&document.querySelector('.persona-creation-dialog').scrollWidth<=r.width+1})()"),'wizard fit '+w);if(process.env.PERSONA_CREATION_SCREENSHOTS){await fs.mkdir(process.env.PERSONA_CREATION_SCREENSHOTS,{recursive:true});await fs.writeFile(path.join(process.env.PERSONA_CREATION_SCREENSHOTS,'wizard-'+w+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'))}}
await send('Emulation.clearDeviceMetricsOverride');
await ev("document.querySelector('.persona-creation-submit').click();true");await until("!document.querySelector('.persona-creation-dialog[open]')");
const imported=await ev("api('/personas')");check(imported.profiles.length===4&&imported.profiles.at(-1).name==='Fixture package'&&Object.keys(imported.profiles.at(-1).assets).length===6,'one atomic import, all six server assets');
await ev("document.querySelector('.persona-create-trigger').click();true");await until("document.querySelector('.persona-creation-dialog[open]')");
await ev("(()=>{const d=document.querySelector('.persona-creation-description');d.value='Shared local fox';d.dispatchEvent(new Event('input',{bubbles:true}));document.querySelectorAll('.persona-creation-choice')[1].click();return true})()");await until("document.querySelector('.persona-gen-details')");
check(await ev("document.querySelector('.persona-gen-details').value==='Shared local fox'"),'same description actually passed to internal 16×16 generator');
await ev("StudioPersonaCreation.close();true");await until("!document.querySelector('.persona-creation-dialog[open]')");

await ev("document.querySelector('.persona-create-trigger').click();true");await until("document.querySelector('.persona-creation-dialog[open]')");
await ev("(()=>{const n=document.querySelector('.persona-creation-meta input');n.value='Six direct files';n.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
for(let i=0;i<states.length;i++){await ev("(()=>{const b=Uint8Array.from(atob("+JSON.stringify(png)+"),c=>c.charCodeAt(0)),dt=new DataTransfer();dt.items.add(new File([b],"+JSON.stringify(states[i]+'.png')+",{type:'image/png'}));const f=document.querySelectorAll('.persona-creation-row input[type=file]')["+i+"];f.files=dt.files;f.dispatchEvent(new Event('change',{bubbles:true}));return true})()");await until("document.querySelectorAll('.persona-creation-thumb img').length==="+(i+1))}
await until("!document.querySelector('.persona-creation-submit').disabled");await ev("document.querySelector('.persona-creation-submit').click();true");await until("!document.querySelector('.persona-creation-dialog[open]')");
const separate=await ev("api('/personas')");check(separate.profiles.length===5&&separate.profiles.at(-1).name==='Six direct files'&&Object.keys(separate.profiles.at(-1).assets).length===6,'six separate files imported by same atomic route');
check(await ev("(()=>{const lang=document.documentElement.lang;const ru=StudioPersonaCreation.technicalPrompt('RU fixture');document.documentElement.lang='en';const english=StudioPersonaCreation.technicalPrompt('EN fixture');document.documentElement.lang=lang;return ru.includes('Создай оригинального')&&ru.includes('RU fixture')&&english.includes('Create an original')&&english.includes('EN fixture')})()"),'RU and EN technical prompts');

await ev("document.querySelector('.persona-create-trigger').click();true");await until("document.querySelector('.persona-creation-dialog[open]')");
const designPackage=await ev("(()=>{const p=StudioPersonaCreation.technicalPrompt('Fixture custom character'),start=p.indexOf('{'),end=p.indexOf('\\nname:',start)>0?p.indexOf('\\nname:',start):p.indexOf('\\nname —',start);return JSON.parse(p.slice(start,end))})()");
designPackage.name='Single inert design';
const sourceBefore=calls.filter(x=>x.p==='/v1/chat/completions'||x.p==='/v1/online/completions').length;
await attach(JSON.stringify({...designPackage,design:{...designPackage.design,script:'alert(1)'}}),'.persona-creation-dialog input[accept=".json,application/json"]','invalid.studio-persona-design.json');
await until("document.querySelector('.persona-creation-dialog .persona-status').classList.contains('persona-error')");check((await ev("api('/personas')")).profiles.length===5,'invalid design rejected atomically');
await attach(JSON.stringify(designPackage),'.persona-creation-dialog input[accept=".json,application/json"]','fixture.studio-persona-design.json');
await until("!document.querySelector('.persona-creation-submit').disabled&&document.querySelectorAll('.persona-creation-thumb .persona-ai-art').length===6");
const previewMotions=await ev("[...document.querySelectorAll('.persona-creation-thumb .persona-ai-art')].map(e=>[e.dataset.action,e.dataset.motion])");check(JSON.stringify(previewMotions)===JSON.stringify(states.map(k=>[k,designPackage.design.motions[k].kind])),'six actual trusted motion previews');
await ev("document.querySelector('.persona-creation-submit').click();true");await until("!document.querySelector('.persona-creation-dialog[open]')");
const designed=await ev("api('/personas')");check(designed.profiles.length===6&&designed.profiles.at(-1).name==='Single inert design'&&JSON.stringify(designed.profiles.at(-1).design.motions)===JSON.stringify(designPackage.design.motions)&&designed.profiles.at(-1).design.grid.length===16,'server normalizeGeneratedDesign saves exact valid package');
check(sourceBefore===calls.filter(x=>x.p==='/v1/chat/completions'||x.p==='/v1/online/completions').length,'single design import never calls AI');

console.log(JSON.stringify({passed:true,checks,local:1,online:1,import:3}));

}finally{ws?.close();if(child){child.kill();await wait(1000)}await new Promise(r=>server.close(r));if(t.startsWith(path.join(os.tmpdir(),'studio-personas-browser-')))await fs.rm(t,{recursive:true,force:true}).catch(()=>{})}
