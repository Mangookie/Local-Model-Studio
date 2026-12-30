// Real Projects UI, synthetic local server and isolated Chrome profile. No user data.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {startFixture} from './studio-browser-fixture.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const chrome=process.env.STUDIO_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-project-sections-')),profile=path.join(temp,'profile');
const {server,base,setProjects,setHistory,getProjects}=await startFixture(root,{testProjectSearch:true,testProjectSections:true,testHistory:true});
setProjects([{id:'fixture-height',name:'Математика',section:'Учёба',revision:0},{id:'fixture-physics',name:'Физика',section:'Учёба',revision:0},{id:'fixture-dev',name:'Код',section:'Разработка',revision:0},{id:'fixture-loose',name:'Прочее',section:'',revision:0}]);
setHistory([{id:'fixture-math-chat',title:'Интегралы',projectId:'fixture-height',projectName:'Математика',updated:100,messages:[{role:'user',content:'Synthetic math'}]},{id:'fixture-dev-chat',title:'Рефакторинг',projectId:'fixture-dev',projectName:'Код',updated:90,messages:[{role:'user',content:'Synthetic dev'}]}],1);
let child,ws,sequence=0,checks=0;const pending=new Map();
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(150)}throw Error('UI timeout: '+expression)}
function check(value,label){assert.ok(value,label);checks++}
const geometry=()=>evaluate(`(()=>{const g=document.querySelector('.px-grid'),a=g.querySelector('aside.px-panel'),b=g.querySelector('article.px-panel'),r=[a,b].map(e=>{const x=e.getBoundingClientRect();return {top:x.top,bottom:x.bottom,left:x.left,right:x.right,height:x.height}});return {r,asidePosition:getComputedStyle(a).position,asideOverflow:getComputedStyle(a).overflowY,projectListOverflow:getComputedStyle(a.querySelector('.px-project-list')).overflowY,viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth}})()`);
async function sameHeight(label){await wait(400);const x=await geometry(),[a,b]=x.r;check(Math.abs(a.top-b.top)<=1&&Math.abs(a.bottom-b.bottom)<=1&&Math.abs(a.height-b.height)<=1,label+': '+JSON.stringify(x));check(x.asidePosition==='static'&&x.asideOverflow==='visible'&&x.projectListOverflow==='auto','scope/scroll: '+JSON.stringify(x));return x}
async function image(filename){await fs.writeFile(path.join(temp,filename),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'))}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");
 await evaluate("go('projects');true");await until("document.querySelector('.px-grid .px-detail-header')&&document.querySelector('.px-project-item[aria-current=true]')");
 await evaluate("document.querySelector('.px-grid').scrollIntoView({block:'start'});true");
 const selected=await evaluate("document.querySelector('.px-section-select').value");check(selected==='section:Учёба','existing section selected');
 check(await evaluate("(()=>{const s=document.querySelector('.px-section-select');return [...s.options].some(o=>o.value==='section:Разработка')&&s.options.at(-1)?.value==='new'})()".replace('s.options.at(-1)','s.options[s.options.length-1]')),'existing groups and a separate last option');
 await evaluate("(()=>{const s=document.querySelector('.px-section-select');s.value='section:Разработка';s.dispatchEvent(new Event('change'));s.form.requestSubmit();return true})()");
 await until("document.querySelector('.px-section-select').value==='section:Разработка'&&document.querySelector('.px-context-section button').disabled&&!document.querySelector('.px-section-select').disabled&&!document.querySelector('.px-project-item[aria-current=true]').disabled");check(getProjects().find(p=>p.id==='fixture-height').section==='Разработка','select existing without typing');
 await evaluate("(()=>{const s=document.querySelector('.px-section-select');s.value='new';s.dispatchEvent(new Event('change'));const n=s.form.querySelector('.px-section-new-input');n.value='Личные';n.dispatchEvent(new Event('input'));s.form.requestSubmit();return true})()");
 await until("document.querySelector('.px-section-select').value==='section:Личные'&&document.querySelector('.px-section-new-input').hidden&&!document.querySelector('.px-section-select').disabled&&!document.querySelector('.px-project-item[aria-current=true]').disabled");check(getProjects().find(p=>p.id==='fixture-height').section==='Личные','new group saved');
 await evaluate("(()=>{const s=document.querySelector('.px-section-select');s.value='new';s.dispatchEvent(new Event('change'));const n=s.form.querySelector('.px-section-new-input');n.value='учёба';n.dispatchEvent(new Event('input'));s.form.requestSubmit();return true})()");
 await until("document.querySelector('.px-section-select').value==='section:Учёба'&&document.querySelector('.px-section-new-input').hidden&&!document.querySelector('.px-section-select').disabled&&!document.querySelector('.px-project-item[aria-current=true]').disabled");check(getProjects().find(p=>p.id==='fixture-height').section==='Учёба','case-insensitive reuse, not duplicated');
 await image('picker.png');
 await evaluate("go('chat');true");await until("document.querySelector('.px-sidebar-section[data-section-key=\x22section:Учёба\x22]')?.querySelectorAll('.px-sidebar-select').length===2");
 const groupSelector='.px-sidebar-section[data-section-key="section:Учёба"]';
 check(await evaluate("document.querySelector('.px-sidebar-section[data-section-key=\x22section:Разработка\x22]')&&document.querySelector('[data-project=fixture-loose]')&&!document.querySelector('[data-project=fixture-loose]').closest('.px-sidebar-section')"),'groups and loose project');
 await evaluate("document.querySelector("+JSON.stringify(groupSelector)+").querySelector('summary').click();true");await until("!document.querySelector("+JSON.stringify(groupSelector)+").open&&JSON.parse(localStorage.getItem('studioProjectSectionsOpen.v1'))['section:Учёба']===false");
 await evaluate("go('home');go('chat');true");await until("document.querySelector("+JSON.stringify(groupSelector)+")");check(await evaluate("!document.querySelector("+JSON.stringify(groupSelector)+").open"),'collapsed preference survives navigation');
 await evaluate("(()=>{const s=document.querySelector('.history-search');s.value='Учёба';s.dispatchEvent(new Event('input'));return true})()");await until("document.querySelector("+JSON.stringify(groupSelector)+").open&&document.querySelector('[data-chat-id=fixture-math-chat]')");
 check(await evaluate("!document.querySelector('[data-project=fixture-dev]')"),'search section finds all included project chats');
 await evaluate("(()=>{const s=document.querySelector('.history-search');s.value='';s.dispatchEvent(new Event('input'));return true})()");await until("!document.querySelector("+JSON.stringify(groupSelector)+").open");
 await evaluate("document.querySelector("+JSON.stringify(groupSelector)+").querySelector('summary').click();true");await wait(320);
 await image('sidebar-desktop.png');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});await wait(250);
 await evaluate("go('projects');true");await until("document.querySelector('.px-section-select')");check(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'mobile layout no overflow');
 await evaluate("document.querySelector('.px-context-section').scrollIntoView({block:'center'});true");await wait(250);await image('picker-mobile.png');
 console.log(JSON.stringify({passed:true,checks,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
