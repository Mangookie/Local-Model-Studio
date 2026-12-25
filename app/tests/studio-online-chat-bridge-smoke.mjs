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

assert.equal(await ev("typeof StudioOnline.sendFromChat==='function'&&typeof StudioOnline.chatConfig==='function'"),true);
assert.equal(await ev("StudioOnline.chatConfig().connected"),false);
const total=()=>calls.filter(c=>c.p==='/v1/online/completions').length;
async function bridge(prompt){await ev("window.bridgeResult=StudioOnline.sendFromChat({api,confirmAction,go},"+JSON.stringify(prompt)+").then(value=>({value})).catch(error=>({error:error.message,status:error.status||0})); true")}
await bridge('Не отправлять этот текст.');await confirm(false);
assert.deepEqual(await ev("bridgeResult"),{value:null});assert.equal(total(),0);
assert.notEqual(await ev("document.querySelector('#page-title').textContent"),'Онлайн AI');
await bridge('Не отправлять при подключении.');await confirm(true);
assert.deepEqual(await ev("bridgeResult"),{value:null});assert.equal(total(),0);
await until("document.querySelector('#workspace .oa-root select')?.options.length===3");
await ev("document.querySelector('#workspace input[type=password]').value='mock-secret-1234';true");await click('Подключить ключ');await until("StudioOnline.chatConfig().connected");
const openrouter=await ev("StudioOnline.chatConfig()");
assert.equal(openrouter.provider,'openrouter');assert.equal(openrouter.model,'openrouter/free');assert.ok(!('key' in openrouter)&&!('session' in openrouter));
const localText='Синтетический запрос, без истории и файлов.';
await bridge(localText);await until("document.querySelector('.confirm-card')");assert.equal(await ev("document.querySelector('.confirm-card').textContent.includes('без истории, файлов и материалов проекта')"),true);
await confirm(false);assert.deepEqual(await ev("bridgeResult"),{value:null});assert.equal(total(),0);assert.equal(await ev("StudioOnline.chatConfig().pending"),false);
await bridge(localText);await confirm(true);const result=await ev("bridgeResult");assert.equal(result.value.text,'fixture answer');assert.equal(result.value.provider,'openrouter');assert.equal(result.value.billing,'free-only');
assert.equal(total(),1);const freeCall=calls.find(c=>c.p==='/v1/online/completions').data;assert.deepEqual(freeCall.messages,[{role:'user',content:localText}]);assert.equal(freeCall.consent,true);assert.equal(freeCall.billingConsent,false);assert.equal(freeCall.model,'openrouter/free');
await ev("var providerSelect=document.querySelector('#workspace .oa-root select');providerSelect.value='groq';providerSelect.dispatchEvent(new Event('change'));true");
await ev("document.querySelector('#workspace input[type=password]').value='mock-groq-4321';true");await click('Подключить ключ');await until("StudioOnline.chatConfig().connected&&StudioOnline.chatConfig().provider==='groq'");
await bridge('Платный запрос только после согласия.');await until("document.querySelector('.confirm-card')");assert.equal(await ev("document.querySelector('.confirm-card').textContent.includes('списание средств')"),true);
await confirm(false);assert.deepEqual(await ev("bridgeResult"),{value:null});assert.equal(total(),1);
await bridge('Платный запрос только после согласия.');await confirm(true);const paid=await ev("bridgeResult");assert.equal(paid.value.billing,'account-dependent');assert.equal(total(),2);
const paidCall=calls.filter(c=>c.p==='/v1/online/completions').at(-1).data;assert.equal(paidCall.provider,'groq');assert.equal(paidCall.billingConsent,true);assert.equal(paidCall.consent,true);assert.deepEqual(paidCall.messages,[{role:'user',content:'Платный запрос только после согласия.'}]);
await ev("window.bridgeResult=StudioOnline.sendFromChat({api,confirmAction,go},'a'.repeat(60001)).then(value=>({value})).catch(error=>({error:error.message}));true");assert.ok((await ev("bridgeResult")).error.includes('60 000'));assert.equal(total(),2);
await ev("StudioOnline.clearSession()");assert.equal(await ev("StudioOnline.chatConfig().connected"),false);assert.equal(await ev("sessionStorage.getItem('studio.online.v1')"),null);
console.log('PASS main-chat online bridge: no connection/no send; consent denial; free-only route; explicit billable consent; current raw text only; key/session not exposed; length guard; session clear. Mock provider, no real external calls.');
}finally{ws?.close();if(child){child.kill();await wait(1000)}await new Promise(r=>server.close(r));if(t.startsWith(path.join(os.tmpdir(),'studio-online-integrated-')))await fs.rm(t,{recursive:true,force:true}).catch(()=>{})}
