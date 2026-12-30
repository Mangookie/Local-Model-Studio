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
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-agent-task-style-')),profile=path.join(temp,'profile');
const {server,base,setProjects,setHistory,getProjects}=await startFixture(root,{testProjectSearch:true,testProjectSections:true,testHistory:true});
setProjects([{id:'fixture-height',name:'Математика',section:'Учёба',revision:0},{id:'fixture-physics',name:'Физика',section:'Учёба',revision:0},{id:'fixture-dev',name:'Код',section:'Разработка',revision:0},{id:'fixture-loose',name:'Прочее',section:'',revision:0}]);
setHistory([{id:'fixture-math-chat',title:'Интегралы',projectId:'fixture-height',projectName:'Математика',updated:100,messages:[{role:'user',content:'Synthetic math'}]},{id:'fixture-dev-chat',title:'Рефакторинг',projectId:'fixture-dev',projectName:'Код',updated:90,messages:[{role:'user',content:'Synthetic dev'}]}],1);
let child,ws,sequence=0,checks=0;const pending=new Map();
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(150)}throw Error('UI timeout: '+expression)}
function check(value,label){assert.ok(value,label);checks++}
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

 await evaluate("(()=>{const l=document.createElement('link');l.rel='stylesheet';l.href='/agent-task-style.css';document.head.append(l);if(window.StudioAgentTaskStyle)return true;return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/agent-task-style.js';s.onload=()=>resolve(true);s.onerror=reject;document.head.append(s)})})()");
 await evaluate("(()=>{const real=window.fetch;window.fetch=async(u,o)=>{const r=await real(u,o);if(new URL(String(u),location.href).pathname==='/v1/models'){const b=await r.json();for(const m of b.data||[])if(m.kind==='chat')m.supportsTools=true;return new Response(JSON.stringify(b),{status:200,headers:{'Content-Type':'application/json'}})}return r};for(const m of models)if(m.kind==='chat')m.supportsTools=true;go('agent');agentWorkspaceMode='task';render();if(!document.querySelector('.agent-task-studio'))window.__taskStyle=StudioAgentTaskStyle.mount(document.querySelector('.agent-studio'),{resources:resourcePanel});return true})()");
 await until("document.querySelector('.agent-task-studio .agent-task-composer textarea')&&document.querySelector('.agent-compose select').value");
 const rootEl="document.querySelector('.agent-task-studio')";
 await until("document.querySelector('.agent-task-studio .chat-main .conversation-log[data-messages=\x220\x22] .chat-empty .studio-welcome-sphere')&&document.querySelector('.agent-task-composer .studio-welcome-ambient')");
 check(await evaluate("(()=>{const l=document.querySelector('.agent-task-studio .conversation-log');return l.querySelector('.chat-empty h2').textContent.includes('Какую задачу')&&getComputedStyle(l.querySelector('.agent-placeholder')).display==='none'&&!l.querySelector('.conversation-message.user')})()"),'real chat welcome sphere and ambient, no placeholder or draft bubble');

 check(await evaluate("(()=>{const s="+rootEl+",p=s.querySelector('.agent-task-composer textarea'),r=s.querySelector('.agent-task-rail'),m=s.querySelector('.agent-task-main');return r.contains(s.querySelector('.task-resume-panel'))&&r.contains(s.querySelector('.agent-compose'))&&r.contains(s.querySelector('.studio-resource-panel'))&&m.contains(p)&&m.contains(s.querySelector('.agent-results'))})()"),'real history/settings/resources and composer moved without cloning');
 await evaluate("(()=>{const p=document.querySelector('.agent-task-composer textarea');p.value='Синтетическая задача — вернуть текст';p.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 await until("!document.querySelector('.agent-run').disabled");
 check(await evaluate("agentState.prompt.includes('Синтетическая задача')"),'prompt handler preserved');
 await evaluate("(()=>{const project=document.querySelector('.agent-compose select[aria-label=\x22Проект\x22]')||document.querySelectorAll('.agent-compose select')[1];project.value='fixture-dev';project.dispatchEvent(new Event('change'));return true})()");
 check(await evaluate("agentState.projectId==='fixture-dev'"),'project handler preserved');
 await evaluate("(()=>{const b=document.querySelector('.agent-compose .agent-switch input');b.checked=true;b.dispatchEvent(new Event('change'));return true})()");
 check(await evaluate("agentState.webEnabled&&!document.querySelector('.agent-web-fields').classList.contains('hidden')&&document.querySelector('.agent-run').disabled"),'public web controls and input validation remain');
 await evaluate("(()=>{const b=document.querySelector('.agent-compose .agent-switch input');b.checked=false;b.dispatchEvent(new Event('change'));return true})()");
 const layouts=[];
 for(const [w,h,mobile] of [[1440,900,false],[1024,768,false],[768,900,true],[390,844,true],[320,680,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await wait(420);
  const a=await evaluate("(()=>{const s="+rootEl+",m=s.querySelector('.agent-task-main').getBoundingClientRect(),c=s.querySelector('.agent-task-composer').getBoundingClientRect(),r=s.querySelector('.agent-task-rail'),q=s.querySelector('.agent-results').getBoundingClientRect(),b=s.querySelector('.agent-run').getBoundingClientRect();return {w:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,main:m.width,composer:c.width,bottom:c.bottom,view:innerHeight,result:q.height,run:b.width,railOpen:s.classList.contains('task-rail-open'),railWidth:r.getBoundingClientRect().width}})()");
  check(a.overflow<=1&&a.main>240&&a.composer>200&&a.result>50&&a.bottom<=a.view+5&&a.run>=39,JSON.stringify(a));layouts.push(a);
  const controls=await evaluate("(()=>{const row=document.querySelector('.agent-task-toolbar-actions');return [...row.children].filter(x=>getComputedStyle(x).display!=='none').map(x=>{const r=x.getBoundingClientRect(),c=getComputedStyle(x);return {tag:x.tagName,role:x.getAttribute('role'),height:r.height,center:r.top+r.height/2,radius:parseFloat(c.borderTopLeftRadius),cursor:c.cursor}})})()");
  check(controls.length>=(w>420?3:2)&&controls.every(c=>Math.abs(c.height-36)<1&&Math.abs(c.center-controls[0].center)<1&&c.radius===9)&&controls.filter(c=>c.tag!=='BUTTON').every(c=>c.role!=='button'&&c.cursor==='default'), 'toolbar geometry '+w+': '+JSON.stringify(controls));
  if(w<=900){await evaluate("document.querySelector('.agent-task-rail-toggle').click();true");await wait(240);check(await evaluate("document.querySelector('.agent-task-studio').classList.contains('task-rail-open')&&document.querySelector('.agent-task-rail').getBoundingClientRect().width>200&&document.querySelector('.agent-task-rail').inert===false"),'mobile settings rail available '+w);await evaluate("document.querySelector('.agent-task-rail-toggle').click();true");}
  if(w===1440||w===390)await fs.writeFile(path.join(temp,'task-'+w+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});await wait(400);
 await evaluate("(()=>{const real=window.fetch;window.__agentRequest=null;const id='11111111-1111-4111-8111-111111111111';let count=0;window.fetch=async(u,o={})=>{const p=String(u),m=String(o.method||'GET').toUpperCase();const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});if(p==='/v1/agent/jobs'&&m==='POST'){window.__agentRequest=JSON.parse(o.body);return reply(200,{id,kind:'agent',state:'running',request:window.__agentRequest,created:Date.now()})}if(p==='/v1/jobs/'+id)return reply(200,{id,kind:'agent',state:'done',request:window.__agentRequest,result:{text:'Синтетический итог задачи',trace:[{tool:'fixture',status:'done',detail:'Тестовый журнал'}],sources:[{url:'https://example.com/',title:'Тестовый источник'}]}});return real(u,o)};document.querySelector('.agent-run').click();return true})()");
 await until("window.__agentRequest?.projectId==='fixture-dev'&&window.__agentRequest.historyScope==='workspace'");check(await evaluate("!document.querySelector('.agent-stop').classList.contains('hidden')&&document.querySelector('.agent-run').disabled"),'stop visible while busy and send disabled');
 await until("document.querySelector('.agent-answer').textContent.includes('Синтетический итог задачи')&&document.querySelector('.agent-trace').textContent.includes('Тестовый журнал')");
 check(await evaluate("(()=>{const log=document.querySelector('.agent-task-studio .conversation-log'),user=log.querySelector('.conversation-message.user'),answer=log.querySelector('.conversation-message.assistant');return log.dataset.messages==='2'&&user.querySelector('.user-content').textContent.includes('Синтетическая задача')&&answer.querySelector('.message-head strong')&&answer.querySelector('.message-body')&&answer.querySelector('.assistant-result-actions')&&!log.querySelector('.chat-empty')})()"),'submitted prompt and real result use ordinary chat bubbles, welcome removed');
 check(await evaluate("document.querySelector('.agent-sources a').rel==='noopener noreferrer'&&document.querySelector('.agent-answer .result-actions')&&document.querySelector('.agent-run').disabled===false"),'result, trace, source and actions remain');await fs.writeFile(path.join(temp,'task-result.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await evaluate("if(window.__taskStyle){window.__taskStyle.dispose();window.__taskStyle=null}go('home');true");await wait(250);check(await evaluate("document.querySelector('.studio-resource-panel')?.parentElement===document.querySelector('#shell>main')"),'resources restored on navigation');
 console.log(JSON.stringify({passed:true,checks,layouts,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
