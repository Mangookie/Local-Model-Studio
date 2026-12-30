import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createPersonas} from '../agent-personas.mjs';
import {createPersonaVoicePreview} from '../persona-voice.mjs';
const catalog={fast:[{id:'winrt_a206e3cbb182c3af',label:'Microsoft Irina · женский',language:'ru'},{id:'winrt_fed0a46982e5f0bd',label:'Microsoft Pavel · мужской',language:'ru',gender:'male'},{id:'sapi_dac5df3cd814aa72',label:'Microsoft Zira · женский',language:'en',gender:'female'}],natural:[{id:'aidar',label:'Айдар · мужской',language:'ru'},{id:'en_0',label:'English 001',language:'en'}],naturalBlocked:true};
for(let i=0;i<150;i++)catalog.natural.push({id:'test_voice_'+i,label:'Fixture voice '+i,language:i%2?'ru':'en',gender:i%2?'female':'male'});
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-persona-voice-browser-'));const profile=path.join(temp,'browser'),data=path.join(temp,'data');await fs.mkdir(data);
const previewRequests=[],localPreview=createPersonaVoicePreview();
const personas=createPersonas({dataDirectory:data,voiceCatalog:()=>catalog,voicePreview:q=>{previewRequests.push(q);return localPreview(q)}, json:(res,status,value)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value))},body:async(req)=>{let buf='';for await(const chunk of req)buf+=chunk;return JSON.parse(buf)}});
const created=await createPersonas({dataDirectory:data,voiceCatalog:()=>catalog,json:(_,__,v)=>v,body:req=>req.input}).handle({method:'POST',input:{op:'create',revision:0,name:'Fixture',builtin:'pixelFox'}},{},new URL('http://127.0.0.1/v1/personas/change'));const second=created.activeId;await createPersonas({dataDirectory:data,voiceCatalog:()=>catalog,json:(_,__,v)=>v,body:req=>req.input}).handle({method:'POST',input:{op:'update',revision:created.revision,profile:'default',changes:{voice:{speechEngine:'natural',voice:'en_0',language:'en'}}}},{},new URL('http://127.0.0.1/v1/personas/change'));
const root=new URL('../public/',import.meta.url),bootstrap='window.StudioPersonas.render(document.querySelector("main"),{api:async(r,o)=>{const a=await fetch("/v1"+r,o),v=await a.json();if(!a.ok)throw Object.assign(Error(v.error),{status:a.status});return v},confirmAction:async()=>false});';
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://127.0.0.1');if(u.pathname.startsWith('/v1/personas'))return personas.handle(req,res,u);
 if(u.pathname==='/'){res.writeHead(200,{'content-type':'text/html;charset=utf-8'});return res.end('<!doctype html><html lang="ru"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/studio-design.css"><link rel="stylesheet" href="/persona.css"><style>body{margin:0;padding:8px;--panel:#28211d;--field:#312823;--border:#5d4c42;--accent:#d8aa8e;--muted:#a8978e;--text:#f4e3d6;--danger:#ff7777;color:var(--text);background:var(--field);font:14px system-ui}input,select,button{box-sizing:border-box;font:inherit;color:var(--text);background:var(--panel);border:1px solid var(--border);border-radius:8px;padding:8px}</style><main></main><script src="/studio-audio-player.js"></script><script src="/persona.js"></script><script src="/bootstrap.js"></script></html>')}
 if(u.pathname==='/bootstrap.js'){res.writeHead(200,{'content-type':'text/javascript'});return res.end(bootstrap)}
 if(['/persona.js','/persona.css','/studio-audio-player.js','/studio-design.css'].includes(u.pathname)){res.writeHead(200,{'content-type':u.pathname.endsWith('.js')?'text/javascript;charset=utf-8':'text/css'});return res.end(await fs.readFile(new URL(u.pathname.slice(1),root)))}
 res.writeHead(404);res.end();
}catch{res.writeHead(500);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let child,ws;const pending=new Map();let seq=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function ev(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
async function until(expr){for(let i=0;i<80;i++){if(await ev(expr))return;await wait(100)}throw Error('Timeout: '+expr)}
try{
 const chrome=process.env.STUDIO_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});let port;
 for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(150)}assert.ok(port);
 const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port});

 await until("document.querySelector('.persona-voice-trigger')");
 assert.equal(await ev("StudioPersonas.getActive().profile.id"),second);
 assert.deepEqual(await ev("Array.from(document.querySelectorAll('.persona-section-links button')).map(b=>b.textContent)"),['Настройки персонажа','Голос персонажа','Правила','Создать с AI']);
 await ev("document.querySelector('.persona-rules-trigger').click();true");await until("document.querySelector('.persona-rules-base')?.textContent.includes('Fixture')");await ev("document.querySelector('.persona-rules-extra').value='Keep replies short';document.querySelector('.persona-rules-dialog .persona-button').click();true");await until("!document.querySelector('.persona-rules-dialog')&&StudioPersonas.getActive().profile.rules==='Keep replies short'");
 assert.equal(await ev("!!document.querySelector('.persona-voice-card')"),false,'voice is not an inline card');
 assert.equal(await ev("document.querySelectorAll('.persona-create select').length"),0,'new character chooses an avatar not a dropdown');
 assert.equal(await ev("document.querySelectorAll('.persona-settings select').length"),1,'only position remains a dropdown');
 assert.equal(await ev("document.querySelectorAll('.persona-create-choice').length"),9);
 assert.equal(await ev("document.querySelectorAll('.persona-gallery-choice').length"),0);
 const openVoice=async()=>{await ev("document.querySelector('.persona-voice-trigger').click();true");await until("document.querySelector('.persona-voice-dialog[open]')&&document.querySelectorAll('.persona-voice-form select')[2]?.options.length>=2")};
 const choose=v=>ev("document.querySelector('.persona-voice-available-list [data-voice-id=\\\"'+"+JSON.stringify(v)+"+'\\\"]').click();true");
 await openVoice();await choose(catalog.fast[1].id);
 assert.ok(await ev("document.querySelector('.persona-voice-overview').textContent.includes('3')&&document.querySelector('.persona-voice-sample-text').textContent.includes('Привет')"));
 await ev("document.querySelector('.persona-voice-sample-play').click();true");await until("document.querySelector('.persona-voice-sample-row .studio-audio-player:not([hidden]) audio')?.src.startsWith('blob:')");assert.equal(previewRequests.length,1);assert.ok(await ev("document.querySelector('.persona-voice-sample-row .studio-audio-player:not([hidden]) .studio-audio-play')&&[...document.querySelectorAll('.persona-voice-sample-row audio')].every(a=>a.hidden&&!a.controls)"));
 await ev("document.querySelector('.persona-voice-sample-play').click();true");await until("document.querySelector('.persona-voice-sample-row .studio-audio-player:not([hidden]) audio')?.src.startsWith('blob:')");assert.equal(previewRequests.length,1,'cached preview not generated again');
 await choose(catalog.fast[2].id);assert.ok(await ev("document.querySelector('.persona-voice-sample-text').textContent.includes('Hello')&&!document.querySelector('.persona-voice-sample-play').disabled&&document.querySelector('.persona-voice-samples p').textContent.includes('подмены нет')"),'English sample remains the actual voice and is explicitly labeled');
 await ev("document.querySelectorAll('.persona-voice-sample-play')[1].click();true");await until("document.querySelectorAll('.persona-voice-sample-row audio')[1]?.src.startsWith('blob:')");assert.equal(previewRequests.at(-1).voice,catalog.fast[2].id);assert.equal(previewRequests.at(-1).language,'en');assert.equal(previewRequests.at(-1).phrase,1);
 await choose(catalog.fast[1].id);await ev("document.querySelector('.persona-voice-form').requestSubmit();true");
 await until("StudioPersonas.getActive().profile.voice.voice==="+JSON.stringify(catalog.fast[1].id)+"&&!document.querySelector('.persona-voice-dialog')");
 await ev("document.querySelectorAll('.persona-profile')[0].click();true");await until("StudioPersonas.getActive().profile.id==='default'");assert.equal(await ev("StudioPersonas.getActive().profile.voice.voice"),'en_0');
 await openVoice();assert.ok(await ev("document.querySelector('.persona-voice-note').textContent.includes('заблокирован Windows')&&[...document.querySelectorAll('.persona-voice-sample-play')].every(b=>b.disabled)&&!document.querySelector('.persona-voice-blocked').open&&document.querySelector('.persona-voice-controls button').disabled"));await ev("document.querySelector('.persona-voice-blocked').open=true;true");await until("document.querySelectorAll('.persona-voice-blocked-list .is-unavailable').length===152");assert.ok(await ev("(()=>{const list=document.querySelector('.persona-voice-blocked-list');return !list.querySelector('button')&&list.scrollHeight>list.clientHeight&&list.clientHeight<=240})()"),'152 blocked voices remain in a bounded independently scrolling list');await ev("document.querySelector('.persona-voice-close').click();true");await until("!document.querySelector('.persona-voice-dialog')");assert.equal(await ev("StudioPersonas.getActive().profile.voice.voice"),'en_0');
 await ev("document.querySelectorAll('.persona-profile')[1].click();true");await until("StudioPersonas.getActive().profile.id==="+JSON.stringify(second));await openVoice();await until("document.querySelectorAll('.persona-voice-form select')[2]?.value==="+JSON.stringify(catalog.fast[1].id));
 await ev("document.querySelector('.persona-voice-close').click();true");await until("!document.querySelector('.persona-voice-dialog')");
 await ev("document.querySelector('.persona-create-choice[data-builtin=pixelBot]').click();true");
 assert.ok(await ev("document.querySelector('.persona-preview-avatar .persona-pixel-art[data-builtin=pixelBot]')"));
 await ev("document.querySelector('.persona-reaction[data-action=working]').click();true");
 assert.ok(await ev("document.querySelector('.persona-preview-avatar .persona-work-scene')"));
 await ev("document.querySelector('.persona-settings').requestSubmit();true");
 await until("StudioPersonas.getActive().profile.builtin==='pixelBot'");
 await send('Page.reload');await until("document.querySelector('.persona-voice-trigger')");await openVoice();await until("document.querySelectorAll('.persona-voice-form select')[2]?.value==="+JSON.stringify(catalog.fast[1].id));
 for(const width of [1440,390,320]){await send('Emulation.setDeviceMetricsOverride',{width,height:900,mobile:width<500,deviceScaleFactor:1});await wait(150);const layout=await ev("(()=>{const box=document.querySelector('.persona-voice-card'),rect=box.getBoundingClientRect();return rect.left>=0&&rect.right<=innerWidth+1&&[...box.querySelectorAll('select,button')].every(e=>e.getBoundingClientRect().right<=rect.right+1)})()");assert.equal(layout,true,'Voice card fits '+width);if(process.env.VOICE_PICKER_QA){await fs.mkdir(process.env.VOICE_PICKER_QA,{recursive:true});await fs.writeFile(path.join(process.env.VOICE_PICKER_QA,'picker-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'))}}
 await ev("document.querySelector('.persona-voice-close').click();true");await until("!document.querySelector('.persona-voice-dialog')");
 for(const width of [1440,390,320]){await send('Emulation.setDeviceMetricsOverride',{width,height:900,mobile:width<500,deviceScaleFactor:1});await wait(150);const layout=await ev("(()=>{const root=document.querySelector('.persona-root');return document.documentElement.scrollWidth<=innerWidth+1&&[...root.querySelectorAll('.persona-card,.persona-section-link,.persona-create-choice,.persona-gallery-choice')].every(e=>{const r=e.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1})})()");assert.equal(layout,true,'Character workspace fits '+width)}
 await ev("document.querySelectorAll('.persona-gallery-mode')[1].click();document.querySelector('.persona-create input').value='Gallery fixture';document.querySelector('.persona-create-choice[data-builtin=pixelGhost]').click();document.querySelector('.persona-create').requestSubmit();true");await until("StudioPersonas.getActive().profile.builtin==='pixelGhost'&&StudioPersonas.getActive().profile.name==='Gallery fixture'");
 console.log('Persona page and voice browser: three actions, modal, visual galleries, preview states, profile isolation, reload, policy notice and 1440/390/320 widths passed.');

}finally{
 ws?.close();if(child){child.kill();await new Promise(r=>{if(child.exitCode!==null)r();else{child.once('exit',r);setTimeout(r,1500)}})}
 server.close();const actual=await fs.realpath(temp);assert.equal(path.dirname(actual),await fs.realpath(os.tmpdir()));assert.ok(path.basename(actual).startsWith('studio-persona-voice-browser-'));await fs.rm(actual,{recursive:true,force:true,maxRetries:5,retryDelay:200})
}
