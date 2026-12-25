import {fileURLToPath as studioPath} from 'node:url';

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
const publicDir=process.env.STUDIO_PUBLIC_DIR||studioPath(new URL('../public/',import.meta.url)),appOverride=process.argv[2]||path.join(publicDir,'app.js');
const chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-project-sidebar-test-')),profile=path.join(temp,'profile');
let projectCalls=0;const projectRows=[{id:'fixture-a',name:'Учебный проект А',pinned:true},{id:'fixture-b',name:'Учебный проект Б',section:'Тест'},{id:'fixture-c',name:'Архивный тест',archived:true}];
let child,ws,posts=0,mode='normal',checks=0;const pending=new Map(),jobs=new Map(),received=[];
let seq=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
function check(value,label){assert.ok(value,label);checks++}
const files=new Set(await fs.readdir(publicDir));
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf'};
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'),p=url.pathname;
 const reply=(status,data)=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))}};
 if(p==='/v1/models')return reply(200,{data:[{id:'fixture-model',label:'Fixture model',kind:'chat',installed:true,available:true,tier:'Fast',size:'1 GB',description:'Fixture only'}]});
 if(p==='/v1/system/status')return reply(200,{gpu:null,ram:{used:4000000000,total:16000000000},models:1,total:1,queue:0,running:false});
 if(p==='/v1/jobs'){const requestId=url.searchParams.get('requestId');return reply(200,[...jobs.values()].filter(j=>!requestId||j.request?.clientRequestId===requestId).map(({result,...meta})=>({...meta,resultAvailable:!!result})));}
 if(p==='/v1/chat/completions'||p==='/v1/workflow/jobs'){
  let data='';for await(const chunk of req)data+=chunk;const body=JSON.parse(data);posts++;received.push(body);
  const job={id:randomUUID(),kind:p.includes('workflow')?'workflow':'chat',state:'running',model:body.model||'fixture-model',request:{clientRequestId:body.clientRequestId,historyScope:body.historyScope}};
  jobs.set(job.id,job);if(mode==='delay')await wait(3000);return reply(202,job);
 }
 if(p.startsWith('/v1/jobs/')){
  const job=jobs.get(p.split('/').pop());if(!job)return reply(404,{error:'missing job'});if(mode==='offline')return reply(503,{error:'fixture disconnected'});return reply(200,job);
 }
 if(p==='/v1/projects'){projectCalls++;return reply(200,{projects:projectRows,binarySupported:true})}
 if(p==='/v1/chat-history')return reply(200,{revision:0,chats:[]});
 if(p.startsWith('/v1/'))return reply(200,{projects:[],files:[],data:[]});
 const f=p==='/'?'index.html':p.slice(1);if(!files.has(f)||f.includes('/')){res.writeHead(404);res.end();return}
 try{res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(await fs.readFile(f==='app.js'?appOverride:path.join(publicDir,f)))}catch{res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');
 const errors=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text||'runtime exception')});
 await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 await evaluate("sessionStorage.setItem('localAIKey','fixture-session');sessionStorage.setItem('localAIPage.v1',JSON.stringify({page:'chat'}));true");
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('.chat-composer textarea')");

 await until("document.querySelectorAll('.px-sidebar-select').length===2");assert.equal(projectCalls,1);
 await evaluate("document.querySelector('.px-sidebar-select[data-project=fixture-a]').click();true");await until("currentChat().projectId==='fixture-a'&&document.querySelector('.px-sidebar-select[data-project=fixture-a]')?.getAttribute('aria-current')==='true'");const projectChat=await evaluate("currentChat().id");
 assert.equal(projectCalls,1,'project catalog cached across chat switch');
 await evaluate("(()=>{globalThis.__previousSidebar=document.querySelector('.px-sidebar-projects');for(let i=0;i<5;i++){currentChat().title='Fixture update '+i;currentChat().updated=Date.now()+i;activeChatView.history()}return true})()");
 assert.ok(await evaluate("document.querySelector('.px-sidebar-projects')===__previousSidebar"));assert.equal(projectCalls,1,'chat updates do not repeatedly request project catalogue');
 await evaluate("document.querySelector('.px-sidebar-select[data-project=fixture-b]').click();true");await until("currentChat().projectId==='fixture-b'&&document.querySelectorAll('.px-sidebar-select').length===2");assert.equal(projectCalls,1);
 await evaluate("document.querySelector('.px-sidebar-select[data-project=fixture-a]').click();true");await until("currentChat().id==='"+projectChat+"'");assert.equal(projectCalls,1);
 await evaluate("document.querySelector('.px-sidebar-projects').open=false;true");await until("localStorage.getItem('localAIProjectSidebarOpen')==='0'");await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('.px-sidebar-projects')");assert.ok(await evaluate("!document.querySelector('.px-sidebar-projects').open&&currentChat().projectId==='fixture-a'"));
 await evaluate("document.querySelector('.px-sidebar-projects').open=true;true");await until("document.querySelectorAll('.px-sidebar-select').length===2");projectRows[0].name='Переименованный тест';const lastCalls=projectCalls;await evaluate("[...document.querySelectorAll('.px-sidebar-action')].find(x=>x.textContent.includes('Обновить')).click();true");await until("document.querySelector('.px-sidebar-select[data-project=fixture-a]')?.textContent.includes('Переименованный тест')");assert.equal(projectCalls,lastCalls+1);await until("currentChat().projectName==='Переименованный тест'&&document.querySelector('.chat-caption').textContent.includes('Переименованный тест')&&[...document.querySelectorAll('.history-group-label')].some(x=>x.textContent.includes('Переименованный тест'))");
 const layouts=[];for(const [w,h,mobile] of [[1440,900,false],[768,900,true],[390,844,true],[320,680,true]]){await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await wait(250);if(mobile&&w<=900){await evaluate("document.querySelector('.chat-history-toggle').click();true");await until("document.querySelector('.chat-history-dialog[open] .px-sidebar-projects')");await wait(400)}const v=await evaluate("(()=>{const root=document.querySelector('.px-sidebar-projects');const r=root.getBoundingClientRect();return {width:innerWidth,rows:root.querySelectorAll('.px-sidebar-select').length,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,collapsed:!root.open,project:currentChat().projectId,visible:r.width>0&&r.right<=innerWidth+1&&r.left>=-1,rect:[r.x,r.y,r.width,r.height,r.right],ariaHidden:root.closest('#chat-history-panel')?.getAttribute('aria-hidden')}})()");assert.equal(v.rows,2);assert.equal(v.project,'fixture-a');assert.ok(v.overflow<=2&&v.visible&&v.ariaHidden==='false',JSON.stringify(v));layouts.push(v);if(w===1440||w===390){const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(path.dirname(path.dirname(publicDir)),'STUDIO-AUDIT-EVIDENCE-20261224','iteration2-sidebar-'+w+'.png'),Buffer.from(shot.data,'base64'))}if(mobile&&w<=900)await evaluate("document.querySelector('.chat-history-dialog').close();true")}
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});await evaluate("go('projects');true");await until("document.querySelectorAll('.px-project-item').length>=2");await evaluate("[...document.querySelectorAll('.px-project-item')].find(x=>x.textContent.includes('Учебный проект Б')).click();true");await until("sessionStorage.getItem('localAIProjectLastId')==='fixture-b'");await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&[...document.querySelectorAll('.px-project-item')].some(x=>x.textContent.includes('Учебный проект Б')&&x.getAttribute('aria-current')==='true')");
 assert.deepEqual(errors,[]);console.log(JSON.stringify({libraryRestored:true,sidebarStable:true,catalogRequests:projectCalls,collapsedRestored:true,projectRestored:true,renamed:true,layouts,errors}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
