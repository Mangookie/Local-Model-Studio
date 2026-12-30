// Real Studio browser UI against an isolated synthetic HTTP job boundary.
import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {startFixture} from './studio-browser-fixture.mjs';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-media-progress-smoke-')),profile=path.join(temp,'profile');
const {server,base}=await startFixture(root);
let child,ws;const pending=new Map(),errors=[];let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(180)}throw Error('UI timeout: '+expression)}
async function snapshot(name){const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,name+'.png'),Buffer.from(shot.data,'base64'))}
function job(id,kind,state='queued',more={}){return {id,kind:'workflow',state,created:Date.now(),model:'qwen3.5:4b',metrics:{totalMs:1000},workflow:{phase:'running',plan:[{id:'step-1',task:kind,state:'running',title:kind}]},...more}}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}else if(x.method==='Runtime.exceptionThrown')errors.push(x.params.exceptionDetails.exception?.description||x.params.exceptionDetails.text)});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'&&typeof window.StudioMediaGenerationProgress==='object'");
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioMediaGenerationProgress");
 const imgId='a0000000-0000-4000-8000-000000000001',vidId='a0000000-0000-4000-8000-000000000002',file=imgId+'.png';
 const initial=job(imgId,'image');
 await evaluate("window.fixtureJob="+JSON.stringify(initial)+";window.fixturePosts=[];window.fixtureFile="+JSON.stringify(file)+";const old=window.fetch;window.fetch=async (u,o={})=>{const p=String(u),method=String(o.method||'GET').toUpperCase();if(p==='/v1/workflow/jobs'&&method==='POST'){window.fixturePosts.push(JSON.parse(o.body));return new Response(JSON.stringify(window.fixtureJob),{status:202,headers:{'Content-Type':'application/json'}})}if(p.startsWith('/v1/jobs/'+window.fixtureJob.id)&&method==='GET')return new Response(JSON.stringify(window.fixtureJob),{status:200,headers:{'Content-Type':'application/json'}});if(p==='/'+'v1/files/'+window.fixtureFile){await new Promise(r=>setTimeout(r,700));const canvas=document.createElement('canvas');canvas.width=192;canvas.height=144;const c=canvas.getContext('2d');c.fillStyle='#cca074';c.fillRect(0,0,192,144);c.fillStyle='#56402f';c.fillRect(22,24,148,96);const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));return new Response(blob,{status:200,headers:{'Content-Type':'image/png'}})}return old(u,o)};newChat();go('chat');true");
 await until("!!document.querySelector('.chat-composer textarea')");
 async function submit(prompt){await evaluate("(()=>{const p=document.querySelector('.chat-composer textarea');p.value="+JSON.stringify(prompt)+";p.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.send-button').click();return true})()");await until("currentChat().pending&&!!document.querySelector('.studio-media-generation-host .studio-media-generation')")}
 await submit('Создай изображение звёздного неба.');
 await until("window.fixturePosts.length===1&&document.querySelector('.studio-media-generation-host .studio-media-generation').dataset.phase==='queued'");
 assert.equal(await evaluate("document.querySelector('.studio-media-generation-host .studio-media-generation').hasAttribute('aria-valuenow')"),false);
 await evaluate("window.sameProgress=document.querySelector('.studio-media-generation-host .studio-media-generation');window.fixtureJob={...window.fixtureJob,state:'running',mediaKind:'image',mediaPhase:'sampling',metrics:{totalMs:18700},mediaProgress:{kind:'image',scope:'sampling',completed:8,total:20,percent:99,batchIndex:1,batchCount:1}};true");
 await until("document.querySelector('.studio-media-generation-host .studio-media-generation')?.getAttribute('aria-valuenow')==='40'");
 const active=await evaluate("(()=>{const p=document.querySelector('.studio-media-generation-host .studio-media-generation');return {same:p===window.sameProgress,number:p.querySelector('.studio-media-generation-number').textContent,detail:p.querySelector('.studio-media-generation-hint').textContent,animation:getComputedStyle(p.querySelector('.studio-media-dot-wave')).animationName,width:p.getBoundingClientRect().width,field:p.querySelector('.studio-media-generation-field').getBoundingClientRect().height}})()");
 assert.ok(active.same);assert.equal(active.number,'40%');assert.match(active.detail,/8\/20/);assert.match(active.detail,/18/);assert.equal(active.animation,'studio-media-sweep');assert.ok(active.width>300&&active.field>170);
 const motion1=await evaluate("getComputedStyle(document.querySelector('.studio-media-dot-wave')).transform");await wait(430);const motion2=await evaluate("getComputedStyle(document.querySelector('.studio-media-dot-wave')).transform");assert.notEqual(motion1,motion2,'visible dots must actually move');
 await snapshot('image-chat-dark-1440');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});
 await wait(300);const mobile=await evaluate("(()=>{const p=document.querySelector('.studio-media-generation-host .studio-media-generation'),r=p.getBoundingClientRect();return {width:r.width,right:r.right,viewport:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}})()");
 assert.ok(mobile.width>150&&mobile.right<=mobile.viewport+2&&mobile.scroll<=mobile.viewport+2,JSON.stringify(mobile));await snapshot('image-chat-mobile-390');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 assert.equal(await evaluate("getComputedStyle(document.querySelector('.studio-media-dot-wave')).animationName"),'none');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});await wait(180);
 await evaluate("document.documentElement.classList.add('light');true");await snapshot('image-chat-light-1440');await evaluate("document.documentElement.classList.remove('light');true");
 // Missing telemetry after the sampling phase must never leave a stale value.
 await evaluate("window.fixtureJob={...window.fixtureJob,mediaPhase:'encoding',mediaProgress:undefined};true");
 await until("document.querySelector('.studio-media-generation-host .studio-media-generation')?.dataset.phase==='encoding'&&!document.querySelector('.studio-media-generation-host .studio-media-generation').hasAttribute('aria-valuenow')");
 await evaluate("window.fixtureJob={...window.fixtureJob,state:'done',mediaPhase:undefined,result:{phase:'done',steps:[{task:'image',state:'done',result:{file:window.fixtureFile}}],file:window.fixtureFile},resultAvailable:true};true");
 await until("!currentChat().pending&&!!document.querySelector('.studio-chat-media')&&!document.querySelector('.studio-media-generation-host')");
 // Scroll card into view to exercise the actual lazy binary loader.
 await evaluate("document.querySelector('.studio-chat-media').scrollIntoView();true");
 await until("!!document.querySelector('.studio-chat-media img')&&document.querySelector('.studio-chat-media img').naturalWidth===192");
 assert.ok(await evaluate("document.querySelector('.studio-chat-media img').classList.contains('studio-media-result-reveal')&&!document.querySelector('.studio-chat-media .studio-media-generation')"));
 await snapshot('image-chat-result-1440');
 // The exact compound request has real text and narration stages; neither
 // should be labeled as image generation or preparation of an unrelated video.
 const compoundId='a0000000-0000-4000-8000-000000000003',compoundPlan=[{id:'text',task:'chat',state:'running'},{id:'voice',task:'speech',state:'pending'},{id:'pic',task:'image',state:'pending'},{id:'scale',task:'upscale',state:'pending'}];
 const compound=job(compoundId,'image','running',{workflow:{phase:'running',planSource:'compound_team',plan:compoundPlan}});
 await evaluate("window.fixtureJob="+JSON.stringify(compound)+";newChat();go('chat');true");await until("!!document.querySelector('.chat-composer textarea')");
 await submit('Создай небольшое стихотворение и по нему же сделай его озвучку различных его частей различными голосами, а также картинку по его мотивам 2048на2048 пикселей');
 await until("document.querySelector('.studio-media-generation-title')?.textContent==='Создаём текст'");
 assert.match(await evaluate("document.querySelector('.studio-media-generation-hint').textContent"),/озвучка.*изображение/);await snapshot('compound-author');
 await evaluate("window.fixtureJob={...window.fixtureJob,mediaKind:'image',mediaPhase:'sampling',mediaProgress:{kind:'image',scope:'sampling',completed:10,total:20},workflow:{...window.fixtureJob.workflow,plan:window.fixtureJob.workflow.plan.map(s=>({...s,state:s.id==='text'?'done':s.id==='voice'?'running':'pending'}))}};true");
 await until("document.querySelector('.studio-media-generation-title')?.textContent==='Создаём озвучку'");assert.equal(await evaluate("document.querySelector('.studio-media-generation').hasAttribute('aria-valuenow')"),false);assert.match(await evaluate("document.querySelector('.studio-media-generation-hint').textContent"),/Далее: изображение/);await snapshot('compound-speech');
 await evaluate("window.fixtureJob={...window.fixtureJob,workflow:{...window.fixtureJob.workflow,plan:window.fixtureJob.workflow.plan.map(s=>({...s,state:s.id==='pic'?'running':s.id==='scale'?'pending':'done'}))}};true");await until("document.querySelector('.studio-media-generation-title')?.textContent==='Создаём изображение'&&document.querySelector('.studio-media-generation').getAttribute('aria-valuenow')==='50'");
 await evaluate("window.fixtureJob={...window.fixtureJob,state:'done',mediaPhase:undefined,result:{phase:'failed',partial:true,detail:'Часть этапов не завершилась.',text:'Тестовый стих',steps:[{task:'chat',state:'done',result:{text:'Тестовый стих'}},{task:'image',state:'failed',error:'Windows заблокировала медиадвижок (код 4551).'}]},resultAvailable:true};true");
 await until("!currentChat().pending&&document.body.innerText.includes('Изображение не создано: Windows заблокировала медиадвижок')");
 const imagePlan=await evaluate("StudioMediaGenerationProgress.capture({kind:'workflow',state:'running',workflow:{phase:'analyzing'}},'Создай изображение кота')");assert.equal(imagePlan.kind,'image');assert.equal(imagePlan.phase,'planning');
 // Video has its own live card, and cancellation removes it.
 await evaluate("window.fixtureJob="+JSON.stringify(job(vidId,'video'))+";newChat();go('chat');true");
 await until("!!document.querySelector('.chat-composer textarea')");
 await submit('Создай ролик 6 секунд с озвучкой голосом Бая.');
 await evaluate("window.fixtureJob={...window.fixtureJob,state:'running',mediaKind:'video',mediaPhase:'sampling',metrics:{totalMs:4300},mediaProgress:{kind:'video',scope:'sampling',completed:2,total:12,batchIndex:2,batchCount:4}};true");
 await until("document.querySelector('.studio-media-generation-host .studio-media-generation')?.dataset.kind==='video'&&document.querySelector('.studio-media-generation-host .studio-media-generation').getAttribute('aria-valuenow')==='16'");
 assert.match(await evaluate("document.querySelector('.studio-media-generation-hint').textContent"),/2\/4.*2\/12/);await snapshot('video-chat-progress-1440');
 await evaluate("window.fixtureJob={...window.fixtureJob,state:'cancelling'};true");await until("document.querySelector('.studio-media-generation-host .studio-media-generation')?.dataset.phase==='cancelling'&&!document.querySelector('.studio-media-generation-host .studio-media-generation').hasAttribute('aria-valuenow')");
 await evaluate("window.fixtureJob={...window.fixtureJob,state:'cancelled',workflow:{phase:'cancelled',plan:[]},result:null};true");await until("!currentChat().pending&&!document.querySelector('.studio-media-generation-host')");
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({passed:true,actualPercent:active.number,animationTransformChanged:motion1!==motion2,compoundStages:true,mobile,errors,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(650);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(resolve=>child.once('exit',resolve)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
