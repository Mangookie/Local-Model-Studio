import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
await fs.mkdir(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224'),{recursive:true});
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-exact-workflow-smoke-')),profile=path.join(temp,'profile');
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
 const key='audit-fixture';
 await evaluate("sessionStorage.setItem('localAIKey',"+JSON.stringify(key)+");true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");



 const evidence=JSON.parse((await fs.readFile(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224','iteration5-real-exact-chart.json'),'utf8')).replace(/^\uFEFF/,''));
 assert.equal(evidence.result.planSource,'calculator');assert.equal(evidence.result.verification.scope,'deterministic_chart');
 const prompt=evidence.request.prompt;
 await evaluate("window.fixtureReceipt="+JSON.stringify(evidence)+";window.fixturePosts=0;const old=window.fetch;window.fetch=async (u,o={})=>{if(String(u)==='/v1/workflow/jobs'&&String(o.method).toUpperCase()==='POST'){window.fixturePosts++;return new Response(JSON.stringify(window.fixtureReceipt),{status:202,headers:{'Content-Type':'application/json'}})}return old(u,o)};true");
 await evaluate("go('workflow');true");await until("document.querySelector('.workflow-run')");
 await evaluate("(()=>{const q=document.querySelector('[aria-label=\"Задание аналитики\"]');q.value="+JSON.stringify(prompt)+";q.dispatchEvent(new Event('input',{bubbles:true}));document.querySelectorAll('.workflow-tab')[0].click();document.querySelector('.workflow-run').click();return true})()");
 await until("document.querySelector('.workflow-answer .studio-chart')&&document.querySelector('.workflow-review')");
 const checks=[];
 for(const [w,h,mobile] of [[1440,900,false],[768,900,true],[390,844,true],[320,680,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await wait(250);
  const a=await evaluate("(()=>{const r=document.querySelector('.workflow-review'),s=r.querySelector('summary');r.open=true;return {text:r.textContent,title:s.textContent,analyzer:document.querySelector('.workflow-analyzer').textContent,height:s.getBoundingClientRect().height,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,sliders:document.querySelectorAll('.workflow-answer .chart-param-number').length}})()");
  assert.match(a.title,/Проверка формулы/);assert.match(a.text,/языковая модель не использовалась/);assert.match(a.analyzer,/без языковых моделей/);assert.match(a.analyzer,/счётчики токенов здесь не применяются/);assert.doesNotMatch(a.analyzer,/Токены вход/);assert.equal(a.sliders,2);assert.ok(a.overflow<=1&&a.height>=(mobile&&w<=760?44:32)-1,JSON.stringify(a));checks.push({w,h,mobile,overflow:a.overflow,reviewHeight:a.height,sliders:a.sliders});
  if(w===390||w===1440){await evaluate("document.querySelector('.workflow-review').scrollIntoView({block:'center',behavior:'instant'});true");const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224','iteration5-exact-workflow-'+w+'.png'),Buffer.from(shot.data,'base64'))}
 }
 await evaluate("go('chat');openProjectChat({id:'fixture-exact',name:'Synthetic fixture',selectedFiles:[]},'quick');true");
 await until("document.querySelector('.chat-work-mode')?.value==='quick'");
 await evaluate("(()=>{const p=document.querySelector('.chat-composer textarea');p.value="+JSON.stringify(prompt)+";p.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.send-button').click();return true})()");
 await until("document.querySelector('.conversation-message.assistant .studio-chart')");
 const chat=await evaluate("(()=>{const m=document.querySelector('.conversation-message.assistant');return {label:m.querySelector('.message-head strong').textContent,text:m.textContent}})()");
 assert.equal(chat.label,'Точный инструмент Studio');assert.match(chat.text,/без запуска языковых моделей/);assert.match(chat.text,/Проверка формулы/);
 const labels=await evaluate("['textual','artifact_receipt','deterministic_algebra'].map(scope=>workflowVerificationSummary({scope,state:'done',verdict:'pass',model:'fixture'}).title)");
 assert.match(labels[0],/модель не нашла ошибок/);assert.match(labels[1],/содержимое не проверено/);assert.match(labels[2],/Точная алгебраическая/);
 assert.equal(await evaluate("window.fixturePosts"),2);

 // A synchronized assistant reply with no volatile job ID is still explicitly exportable.
 const syncedText='Синтетический ответ из чата на другом устройстве.\n\nФормула: $x^2$.';
 const synced=[{id:'fixture-synced-message',title:'Sync fixture',model:'qwen3.5:0.8b',updated:Date.now(),messages:[{role:'assistant',content:syncedText,model:'qwen3.5:0.8b',hadImage:false}]}];
 await evaluate("window.fixtureSave=null;const oldSave=window.fetch;window.fetch=async (u,o={})=>{if(String(u)==='/v1/exchange/save-result'&&String(o.method).toUpperCase()==='POST'){window.fixtureSave=JSON.parse(o.body);return new Response(JSON.stringify({name:window.fixtureSave.name}),{status:201,headers:{'Content-Type':'application/json'}})}return oldSave(u,o)};applyRemote("+JSON.stringify(synced)+");go('chat');true");
 await until("document.querySelector('.conversation-message.assistant .save-result-button')");
 await evaluate("document.querySelector('.conversation-message.assistant .save-result-button').click();true");
 await until("document.querySelector('.fb-dialog[open] .fb-name-form input')");
 await evaluate("(()=>{const q=document.querySelector('.fb-name-form input');q.value='synced-reply.md';q.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.fb-name-form button').click();return true})()");
 await until("window.fixtureSave!==null");
 assert.deepEqual(await evaluate("window.fixtureSave"),{text:syncedText,name:'synced-reply.md'});

 console.log(JSON.stringify({passed:true,actualReceipt:true,checks,chatLabel:chat.label,reviewLabels:labels,posts:2,syncedTextExport:true}));

}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}