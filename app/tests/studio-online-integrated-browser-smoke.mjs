import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createOnlineAI} from '../online-ai.mjs';
const pub=new URL('../public/',import.meta.url), app=new URL('../',import.meta.url),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const t=await fs.mkdtemp(path.join(os.tmpdir(),'studio-online-integrated-')),profile=path.join(t,'profile');
const unit=createOnlineAI({json:(_,__,v)=>v,body:async req=>req.input,fetcher:async()=>{throw Error('Network forbidden in fixture')}});
const catalog=await unit.handle({method:'GET'},{},new URL('http://127.0.0.1/v1/online/catalog'));unit.close();
const localCatalog=JSON.parse(await fs.readFile(new URL('catalog.json',app),'utf8')).map(m=>({...m,installed:true,available:true,validation:{state:'passed'}}));
const calls=[],fixtureProject={id:'fixture-project',name:'Fixture Project',location:'Projects/Workspaces/Fixture',updated:'2026-12-23T12:00:00Z',section:'test'};
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf','.txt':'text/plain;charset=utf-8'};
const allowed=new Set(await fs.readdir(pub));
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://127.0.0.1'),p=u.pathname;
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
 else if(p==='/v1/online/catalog'||p==='/v1/online/catalog/refresh')result=catalog;
 else if(p==='/v1/online/session')result={session:'mock-opaque-handle',expiresAt:Date.now()+100000};
 else if(p==='/v1/online/disconnect')result={ok:true};
 else if(p==='/v1/online/completions')result={text:'fixture answer',model:'fixture model',elapsedMs:1000,usage:{inputTokens:3,outputTokens:4,costUSD:0}};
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
await ev("document.querySelector('button[data-page=online]').click();true");await until("document.querySelector('#workspace .oa-root select')?.options.length===3");
assert.equal(calls.filter(c=>c.p==='/v1/online/completions').length,0);
assert.equal(await ev("getComputedStyle(document.querySelector('#safe-mode-button')).display==='none'"),true);
await ev("document.querySelector('#workspace input[type=password]').value='mock-secret-1234';true");await click('Подключить ключ');await until(selector('Отправить запрос')+"&&!"+selector('Отправить запрос')+".disabled");
assert.equal(await ev("document.querySelector('#workspace input[type=password]').value"),'');
assert.equal(await ev("sessionStorage.getItem('studio.online.v1').includes('mock-secret-1234')"),false);
await ev("var q=document.querySelector('#workspace textarea');q.value='test prompt';q.dispatchEvent(new Event('input'));true");await click('Отправить запрос');await confirm(false);await wait(150);assert.equal(calls.filter(c=>c.p==='/v1/online/completions').length,0);
assert.equal(await ev("getComputedStyle(document.querySelector('#safe-mode-button')).display==='none'"),true);
await click('Отправить запрос');await confirm();await until("document.querySelector('.oa-response')?.textContent.includes('fixture answer')");
assert.equal(calls.filter(c=>c.p==='/v1/online/completions').length,1);assert.equal(calls.find(c=>c.p==='/v1/online/completions').data.consent,true);
for(const width of [1440,390,320]){await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await wait(200);assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true,'online overflow '+width)}
await ev("document.querySelector('button[data-page=handoff]').click();true");await until("document.querySelector('.oa-services')?.children.length===10&&document.querySelector('#workspace select')?.options.length===2");
assert.equal(await ev("document.querySelectorAll('.oa-services a[href^=\"https://chatgpt.com\"]')[0].rel"),'noopener noreferrer');
await ev("var project=document.querySelector('#workspace select');project.value='fixture-project';project.dispatchEvent(new Event('change'));true");await until("document.querySelector('.oa-file-list input')");
await ev("document.querySelector('.oa-file-list input').click();document.querySelector('#workspace textarea').value='Task';window.savedBlob=null;URL.createObjectURL=b=>{window.savedBlob=b;return 'blob:fixture'};HTMLAnchorElement.prototype.click=()=>{};true");
await click('Собрать локальный ZIP');await confirm();await until("window.savedBlob instanceof Blob");assert.deepEqual(await ev("savedBlob.arrayBuffer().then(b=>Array.from(new Uint8Array(b).slice(0,4)))"),[0x50,0x4b,3,4]);
assert.equal(calls.filter(c=>c.p==='/v1/projects/download').length,1);assert.equal(calls.filter(c=>c.p==='/v1/online/completions').length,1);
for(const width of [1440,390,320]){await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await wait(200);assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true,'handoff overflow '+width)}
await click('Перенести текст в Онлайн AI');await confirm();await until("document.querySelector('#workspace textarea')?.value.includes('notes')&&document.querySelector('#workspace input[type=password]')");assert.equal(calls.filter(c=>c.p==='/v1/online/completions').length,1);
await ev("document.querySelector('button[data-page=handoff]').click();true");await until("document.querySelector('#workspace select')?.options.length===2");
await ev("var project2=document.querySelector('#workspace select');project2.value='fixture-project';project2.dispatchEvent(new Event('change'));document.querySelector('.oa-card:last-child textarea').value='Answer from web';true");await click('Сохранить новый файл');await confirm();await until("document.querySelector('.oa-card:last-child .oa-status')?.textContent.length>0");
assert.equal(calls.find(c=>c.p==='/v1/projects/write').data.expectedSha256,null);assert.equal(calls.find(c=>c.p==='/v1/projects/write').data.text,'Answer from web');
await ev("StudioOnline.clearSession()");assert.equal(await ev("sessionStorage.getItem('studio.online.v1')"),null);
console.log('PASS integrated app/index desktop & mobile 1440/390/320: real nav/render, cancel and confirm dialog, mock send, no persisted key, ZIP, text transfer, new file import, logout cleanup.');
}finally{ws?.close();if(child){child.kill();await wait(1000)}await new Promise(r=>server.close(r));if(t.startsWith(path.join(os.tmpdir(),'studio-online-integrated-')))await fs.rm(t,{recursive:true,force:true}).catch(()=>{})}
