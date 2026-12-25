import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import {finalizeVisualAnswer} from '../visual-instructions.mjs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-visual-smoke-')),profile=path.join(temp,'profile');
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
 assert.equal(await evaluate("document.querySelector('[data-page=charts]')"),null);
 // All chat jobs must be intercepted before submitting any fixture.
 const prompt='Реши задачу с параметром: $$ a*x^2-4=0 $$';
 const fixture=finalizeVisualAnswer('Найдём нули функции.',prompt);
 assert.match(fixture,/studio-chart/);
 await evaluate("window.testPayload=null;window.fixtureText="+JSON.stringify(fixture)+";const old=window.fetch;window.fetch=async (u,o={})=>{const url=String(u),method=String(o.method||'GET').toUpperCase();if(method==='POST'){if(url==='/v1/workflow/jobs'||url==='/v1/chat/completions'){window.testPayload={...JSON.parse(o.body),url};return new Response(JSON.stringify({id:'11111111-1111-4111-8111-111111111111',kind:url.includes('workflow')?'workflow':'chat',state:'done',result:{text:window.fixtureText,steps:[],analyzer:{id:'qwen3.5:0.8b'}}}),{status:202,headers:{'Content-Type':'application/json'}})}return new Response('{}',{status:503,headers:{'Content-Type':'application/json'}})}return old(u,o)};true");
 const checked=[];
 for(const mode of ['chat','quick','deep','visual']){
   const project={id:'fixture-'+mode,name:'Math fixture '+mode,selectedFiles:['example.md']};
   await evaluate("window.testPayload=null;openProjectChat("+JSON.stringify(project)+","+JSON.stringify(mode)+");true");
   await until("document.querySelector('.chat-work-mode')?.value==="+JSON.stringify(mode));
   await evaluate("(()=>{const p=document.querySelector('.chat-composer textarea');p.value="+JSON.stringify(prompt)+";p.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.send-button').click();return true})()");
   await until("window.testPayload&&document.querySelector('.conversation-message.assistant .studio-chart')");
   const payload=await evaluate("({url:window.testPayload.url,mode:window.testPayload.mode||null,project:window.testPayload.projectId,files:window.testPayload.selectedFiles,visualIntent:window.testPayload.visualIntent||null})");
   assert.equal(payload.project,project.id);assert.deepEqual(payload.files,['example.md']);
   assert.equal(payload.mode,['quick','deep'].includes(mode)?mode:null);assert.equal(payload.visualIntent,mode==='visual'?'chart':null);
   const before=await evaluate("document.querySelector('.conversation-message.assistant .chart-plot svg path').getAttribute('d')");
   await evaluate("(()=>{const s=document.querySelector('.conversation-message.assistant .chart-slider input');s.value='2';s.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
   const after=await evaluate("document.querySelector('.conversation-message.assistant .chart-plot svg path').getAttribute('d')");assert.notEqual(before,after);
   checked.push({mode,inline:true,slider:true});
 }
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await wait(300);
 const compact=await evaluate("({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,graph:document.querySelector('.conversation-message.assistant .chart-plot').getBoundingClientRect().width})");assert.ok(compact.scroll<=compact.w+3,JSON.stringify(compact));assert.ok(compact.graph>150);
 console.log(JSON.stringify({passed:true,modes:checked,mobileChat:compact,standaloneEditorRemoved:true,fixture:true}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}