import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {createSpellcheck} from '../spellcheck.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-spellcheck-ui-')),profile=path.join(temp,'profile');
const service=createSpellcheck({root});let calls=0;
const fixture=`<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/studio-design.css"><link rel="stylesheet" href="/spellcheck.css"></head><body><main style="width:min(900px,100%);margin:0 auto;padding:10px"><div class="chat-composer" id="composer"><textarea id="draft" rows="3" aria-label="Запрос"></textarea><div id="actions" class="composer-controls"></div></div></main><script src="/spellcheck.js"></script><script>window.handle=StudioSpellcheck.mount(document.querySelector('#draft'),{statusHost:document.querySelector('#actions'),api:async(r,o)=>{const res=await fetch('/v1'+r,{...o,headers:{'Content-Type':'application/json'}});const data=await res.json();if(!res.ok){const e=Error(data.error);e.status=res.status;throw e;}return data},debounce:100});</script></body></html>`;
const files=new Set(['style.css','studio-design.css','spellcheck.css','spellcheck.js','manrope-variable.ttf']);
const server=http.createServer(async(req,res)=>{try{
 const p=new URL(req.url,'http://127.0.0.1').pathname;
 if(p==='/'){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(fixture);return}
 if(p==='/v1/spellcheck'){calls++;const chunks=[];for await(const chunk of req)chunks.push(chunk);const data=await service.check(JSON.parse(Buffer.concat(chunks).toString('utf8')));res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(data));return}
 if(!files.has(p.slice(1))){res.writeHead(404);res.end();return}
 res.writeHead(200,{'Content-Type':p.endsWith('.js')?'text/javascript;charset=utf-8':p.endsWith('.css')?'text/css;charset=utf-8':'application/octet-stream'});res.end(await fs.readFile(path.join(root,'app','public',p.slice(1))));
 }catch(e){if(!res.headersSent)res.writeHead(e.status||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'fixture error'}))}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/';
let child,ws;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function ev(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+r.exceptionDetails.text);return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await ev(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}assert.ok(port);
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'&&window.handle");
 await ev("document.querySelector('#draft').value='Превет, как дила? Helo, how ar you?';document.querySelector('#draft').dispatchEvent(new Event('input',{bubbles:true}));true");
 await until("document.querySelectorAll('.studio-spell-error').length===4");
 const layouts=[];
 for(const [w,h] of [[1440,900],[390,844],[320,680]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile:w<500,deviceScaleFactor:1});
  for(const theme of ['dark','light']){
   await ev("document.documentElement.classList.toggle('light',"+(theme==='light')+");document.documentElement.classList.toggle('dark',"+(theme==='dark')+");true");await wait(200);
   const v=await ev(`(()=>{const t=document.querySelector('#draft'),m=document.querySelector('.studio-spell-mirror'),b=document.querySelector('.studio-spell-status'),a=t.getBoundingClientRect(),r=m.getBoundingClientRect(),s=b.getBoundingClientRect();return {w:innerWidth,dx:Math.abs(a.left-r.left),dy:Math.abs(a.top-r.top),tw:t.clientWidth,mw:r.width,th:t.clientHeight,mh:r.height,marks:[...m.querySelectorAll('.studio-spell-error')].map(e=>[e.textContent,getComputedStyle(e).textDecorationStyle]),pointer:getComputedStyle(m).pointerEvents,spell:t.spellcheck,button:s.height,overflow:document.documentElement.scrollWidth>innerWidth}})()`);
   assert.ok(v.dx<1.5&&v.dy<1.5&&Math.abs(v.tw-v.mw)<2&&Math.abs(v.th-v.mh)<2,JSON.stringify(v));assert.equal(v.pointer,'none');assert.equal(v.spell,false);assert.equal(v.overflow,false);assert.ok(v.button>=32);if(w<500)assert.ok(v.button>=43.9,JSON.stringify(v));
   assert.deepEqual(v.marks.map(x=>x[0]),['Превет','дила','Helo','ar']);assert.ok(v.marks.every(x=>x[1]==='wavy'));
   layouts.push({w,theme,aligned:true,marks:v.marks.length,button:v.button});
  }
 }
 await ev("document.querySelector('.studio-spell-status').click();true");await until("document.querySelector('.studio-spell-dialog[open]')");
 const dialog=await ev("(()=>{const r=document.querySelector('.studio-spell-dialog').getBoundingClientRect();return {left:r.left,right:r.right,width:innerWidth,visible:document.querySelectorAll('.studio-spell-suggestion').length}})()");
 assert.ok(dialog.left>=0&&dialog.right<=dialog.width+1&&dialog.visible>0,JSON.stringify(dialog));
 await ev("Array.from(document.querySelectorAll('.studio-spell-suggestion')).find(b=>b.textContent==='Привет').click();true");
 await until("document.querySelectorAll('.studio-spell-error').length===3");
 assert.equal(await ev("document.querySelector('#draft').value"),'Привет, как дила? Helo, how ar you?');
 await ev("window.handle.dispose();true");assert.equal(await ev("!!document.querySelector('.studio-spell-mirror')"),false);
 console.log(JSON.stringify({passed:true,layouts,realCalls:calls,manualReplacement:true,dispose:true}));
}finally{
 service.close();server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
