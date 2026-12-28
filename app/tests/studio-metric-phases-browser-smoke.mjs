import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
await fs.mkdir(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224'),{recursive:true});
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-metrics-phase-smoke-')),profile=path.join(temp,'profile');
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


 const metrics={queuedMs:500,executionMs:10000,cleanupMs:300,preparationMs:1000,handlerMs:9000,stageGapMs:2000,totalMs:10800,usage:{inputTokens:500,outputTokens:42,generationMs:2500,engineLoadMs:2000,promptEvalMs:1500,engineTotalMs:6000,cachedInputTokens:12,outputTokensPerMinute:1008,wallTokensPerMinute:252},stages:[{id:'planner',kind:'planner',state:'done',model:'fixture-text',wallMs:5000,usage:{inputTokens:500,outputTokens:42,generationMs:2500,engineLoadMs:1000,promptEvalMs:1200,engineTotalMs:4700,outputTokensPerMinute:1008}},{id:'step-1',kind:'speech',state:'done',model:'fixture-tts',wallMs:2000,workerTimings:{importMs:500,modelLoadMs:800,inferenceMs:500,writeMs:20,totalMs:1820}}]};
 await evaluate("go('jobs');const t=element('section',undefined,'card phase-test-fixture');t.append(jobMetricPanel("+JSON.stringify(metrics)+"));workspace.append(t);true");
 await until("document.querySelectorAll('.phase-test-fixture .job-phase-details').length===3");
 const layouts=[];for(const [w,h,mobile] of [[1440,900,false],[768,900,true],[390,844,true],[320,680,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await evaluate("for(const d of document.querySelectorAll('.phase-test-fixture .job-phase-details'))d.open=true;document.querySelector('.phase-test-fixture').scrollIntoView({block:'start',behavior:'instant'});true");await wait(300);
  const v=await evaluate("(()=>{const root=document.querySelector('.phase-test-fixture'),r=root.getBoundingClientRect();return {width:innerWidth,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,details:[...root.querySelectorAll('.job-phase-details')].map(x=>x.textContent),fit:[...root.querySelectorAll('.job-metric')].every(x=>{const b=x.getBoundingClientRect();return b.left>=r.left-1&&b.right<=r.right+1}),minSummary:Math.min(...[...root.querySelectorAll('.job-phase-details summary')].map(x=>x.getBoundingClientRect().height))}})()");assert.ok(v.overflow<=2&&v.fit&&v.minSummary>=(w<=760?44:32),JSON.stringify(v));assert.ok(v.details[0].includes('Загрузка модели')&&v.details[0].includes('Подготовка между этапами')&&v.details[2].includes('Импорт аудиодвижка'));layouts.push({w,overflow:v.overflow,minSummary:v.minSummary});if(w===1440||w===390){const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224','iteration3-phase-metrics-'+w+'.png'),Buffer.from(shot.data,'base64'))}}
 console.log(JSON.stringify({passed:true,layouts,phases:true}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}