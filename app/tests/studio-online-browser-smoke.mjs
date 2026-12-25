import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createOnlineAI} from '../online-ai.mjs';
const pub=new URL('../public/',import.meta.url), chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const t=await fs.mkdtemp(path.join(os.tmpdir(),'studio-online-smoke-')),profile=path.join(t,'profile');
const unit=createOnlineAI({json:(_,__,v)=>v,body:async req=>req.input,fetcher:async()=>{throw Error('Network forbidden in fixture')}});
const catalog=await unit.handle({method:'GET'},{},new URL('http://127.0.0.1/v1/online/catalog'));unit.close();
const fixture='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/online-ai.css"><style>body{margin:0;background:#211c19;--text:#f4e3d5;--muted:#c0a99b;--panel:#2b2420;--panel-2:#38302a;--field:#201c19;--border:#52463d;--accent:#dca988;--danger:#f5a2a2;font:16px sans-serif}</style><main></main><script src="/online-ai.js"></script><script>window.calls=[];window.downloads=[];window.fixtureCatalog='+JSON.stringify(catalog)+';window.fixtureApi=async (p,o)=>{calls.push({p,data:o?.body?JSON.parse(o.body):null});if(p==="/online/catalog"||p==="/online/catalog/refresh")return fixtureCatalog;if(p==="/online/session")return {session:"mock-opaque-handle",expiresAt:Date.now()+100000};if(p==="/online/disconnect")return {ok:true};if(p==="/online/completions")return {text:"fixture answer",model:"fixture model",elapsedMs:1000,usage:{inputTokens:3,outputTokens:4,costUSD:0}};if(p==="/projects")return {projects:[{id:"fixture",name:"Fixture Project"}]};if(p.startsWith("/projects/files"))return {files:[{path:"notes.md",size:5,textEditable:true}]};if(p.startsWith("/projects/read"))return {content:"notes"};if(p==="/projects/write")return {ok:true};throw Error("unexpected "+p)};window.show=(page)=>{const main=document.querySelector("main");main.replaceChildren();StudioOnline.render(main,{api:fixtureApi,raw:async()=>new Response("notes"),confirmAction:async ()=>true,toast:()=>{},go:show,downloadBlob:(b,n)=>downloads.push({b,n})},page)};show("online");</script>';
const server=http.createServer(async(req,res)=>{if(req.url==='/'){res.writeHead(200,{'content-type':'text/html;charset=utf-8'});res.end(fixture);return}if(['/online-ai.js','/online-ai.css'].includes(req.url)){res.writeHead(200,{'content-type':req.url.endsWith('.js')?'text/javascript;charset=utf-8':'text/css;charset=utf-8'});res.end(await fs.readFile(new URL(req.url.slice(1),pub)));return}res.writeHead(404);res.end()});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let child,ws;const pending=new Map();let seq=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function ev(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+r.exceptionDetails.text);return r.result.value}
async function until(expr){for(let i=0;i<80;i++){if(await ev(expr))return;await wait(100)}throw Error('Timeout: '+expr)}
try{
child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}assert.ok(port);
const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});await until("document.querySelectorAll('select')[0]?.options.length===3");
assert.equal(await ev("calls.filter(c=>c.p==='/online/completions').length"),0);
await ev("document.querySelector('input[type=password]').value='mock-secret-1234';[...document.querySelectorAll('button')].find(x=>x.textContent==='Подключить ключ').click();true");
await until("[...document.querySelectorAll('button')].some(x=>x.textContent==='Отправить запрос'&&!x.disabled)");
assert.equal(await ev("document.querySelector('input[type=password]').value"),'');
assert.equal(await ev("sessionStorage.getItem('studio.online.v1').includes('mock-secret-1234')"),false);
await ev("const q=document.querySelector('textarea');q.value='test prompt';q.dispatchEvent(new Event('input'));[...document.querySelectorAll('button')].find(x=>x.textContent==='Отправить запрос').click();true");
await until("document.querySelector('.oa-response')?.textContent.includes('fixture answer')");
assert.equal(await ev("calls.filter(c=>c.p==='/online/completions').length"),1);
assert.equal(await ev("calls.find(c=>c.p==='/online/completions').data.consent"),true);
for(const width of [1440,390,320]){await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await wait(150);assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true,'online overflow '+width)}
await ev("show('handoff');true");await until("document.querySelector('.oa-services')?.children.length===10&&document.querySelector('select')?.options.length===2");
assert.equal(await ev("document.querySelectorAll('.oa-services a[href^=\"https://chatgpt.com\"]')[0].rel"),'noopener noreferrer');
await ev("var project=document.querySelector('select');project.value='fixture';project.dispatchEvent(new Event('change'));true");await until("document.querySelector('.oa-file-list input')");
await ev("document.querySelector('.oa-file-list input').click();document.querySelector('textarea').value='Task';[...document.querySelectorAll('button')].find(x=>x.textContent==='Собрать локальный ZIP').click();true");await until("downloads.length===1");
const zip=await ev("downloads[0].b.arrayBuffer().then(b=>Array.from(new Uint8Array(b).slice(0,4)))");assert.deepEqual(zip,[0x50,0x4b,3,4]);
assert.equal(await ev("calls.filter(c=>c.p==='/online/completions').length"),1);
for(const width of [1440,390,320]){await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await wait(150);assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true,'handoff overflow '+width)}
await ev("[...document.querySelectorAll('button')].find(x=>x.textContent==='Перенести текст в Онлайн AI').click();true");await until("document.querySelector('textarea')?.value.includes('notes')&&document.querySelector('input[type=password]')");assert.equal(await ev("calls.filter(c=>c.p==='/online/completions').length"),1);
await ev("StudioOnline.clearSession()");assert.equal(await ev("sessionStorage.getItem('studio.online.v1')"),null);
console.log('PASS online desktop/mobile 1440/390/320: explicit mocked send, no persisted key, service links, selected project ZIP and text, logout cleanup.');
}finally{ws?.close();if(child){child.kill();await wait(1000)}await new Promise(r=>server.close(r));if(t.startsWith(path.join(os.tmpdir(),'studio-online-smoke-')))await fs.rm(t,{recursive:true,force:true}).catch(()=>{})}
