import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const chrome=process.env.STUDIO_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-stream-motion-test-')),profile=path.join(temp,'profile');
const html='<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/chat-scroll.css"><style>body{margin:0;background:#211c19;color:#eee;font:16px/1.6 sans-serif}.conversation-log{width:min(700px,95vw);height:300px;overflow:auto;overflow-anchor:none;margin:20px auto;background:#302822;padding:8px;box-sizing:border-box}.conversation-message{margin:10px 0}.chat-live-text{white-space:pre-wrap;overflow-wrap:anywhere;word-break:normal}.studio-chart{height:80px;background:#584844;padding:12px;border-radius:12px}</style><div class="conversation-log" id="log"><article class="conversation-message assistant chat-live-answer"><div class="chat-live-text" id="body"></div></article></div><script src="/chat-scroll.js"></script>';
const server=createServer(async(req,res)=>{
 const file=new URL(req.url,'http://127.0.0.1').pathname;
 if(file==='/'){res.writeHead(200,{'content-type':'text/html;charset=utf-8'});res.end(html);return}
 if(!['/chat-scroll.js','/chat-scroll.css'].includes(file)){res.writeHead(404);res.end();return}
 res.writeHead(200,{'content-type':file.endsWith('.js')?'text/javascript;charset=utf-8':'text/css;charset=utf-8'});res.end(await fs.readFile(path.join(publicDir,file.slice(1))));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let child,ws,sequence=0,checks=0;const pending=new Map();
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
async function ev(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
function check(v,label){assert.ok(v,label);checks++}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(150)}assert.ok(port);
 const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 for(let i=0;i<80&&!await ev('!!window.StudioChatStreamMotion');i++)await wait(50);
 await ev("window.b=document.querySelector('#body');window.l=document.querySelector('#log');window.m=StudioChatStreamMotion;true");
 check(await ev("m.write(b,'Первая строка',l,true);b.textContent==='Первая строка'&&b.querySelector('.studio-stream-chunk')!==null"),'first chunk immediately visible');
 await wait(260);
 check(await ev("window.first=b.firstChild;first.nodeType===3&&b.textContent==='Первая строка'"),'old span settles to text node');
 check(await ev("m.write(b,b.textContent+' — продолжение',l,true);b.firstChild===first&&b.textContent==='Первая строка — продолжение'"),'old visible text node stays stable');
 check(await ev("Array.from({length:25},(_,i)=>m.write(b,b.textContent+' '+i,l,true));b.querySelectorAll('.studio-stream-chunk').length<=8&&b.textContent.endsWith('24')"),'rapid chunks bounded, no dropped text');
 await wait(280);
 check(await ev("b.querySelectorAll('.studio-stream-chunk').length===0&&b.textContent.endsWith('24')"),'settled chunks removed');
 check(await ev("m.write(b,'Исправленный вариант',l,true);b.textContent==='Исправленный вариант'&&!b.querySelector('.studio-stream-chunk')"),'non-prefix corrections replace safely without replay');
 check(await ev("m.write(b,'<img src=x onerror=alert(1)>',l,true);!b.querySelector('img')&&b.textContent.startsWith('<img')"),'untrusted model result remains literal text');
 await ev("m.write(b,'строка\\n'.repeat(300),l,true);true");await wait(300);
 check(await ev("Math.abs(l.scrollHeight-l.scrollTop-l.clientHeight)<2"),'bounded smooth auto-follow reaches bottom');
 await ev("l.dispatchEvent(new WheelEvent('wheel',{deltaY:-300}));m.cancelFollow(l);l.scrollTop=70;window.reading=l.scrollTop;m.write(b,b.textContent+'новая строка',l,false);true");await wait(280);
 check(await ev("l.scrollTop===reading&&b.textContent.endsWith('новая строка')"),'reader away from end is not pulled down');
 check(await ev("const a=document.createElement('article');a.className='conversation-message assistant message-arrival';const c=document.createElement('div');c.className='studio-chart';a.append(c);l.append(a);m.decorate(a,true);a.classList.contains('studio-chat-finalized')&&getComputedStyle(c).animationName==='studioStreamRich'&&getComputedStyle(a).animationName==='none'"),'final replaces live without text flash, rich result animates');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 check(await ev("m.write(b,b.textContent+' reduced',l,false);!b.querySelector('.studio-stream-chunk')&&getComputedStyle(l.querySelector('.studio-chart')).animationName==='none'"),'reduced motion disables reveal');
 await send('Emulation.setEmulatedMedia',{features:[]});
 await ev("document.documentElement.classList.add('motion-off');m.write(b,b.textContent+' off',l,false);true");
 check(await ev("!b.querySelector('.studio-stream-chunk')&&getComputedStyle(l.querySelector('.studio-chart')).animationName==='none'"),'Studio motion off respected');
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:680,deviceScaleFactor:1,mobile:false});await wait(100);
 check(await ev("document.documentElement.scrollWidth<=innerWidth&&l.scrollWidth<=l.clientWidth+1"),'320px layout has no horizontal overflow');
 const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'motion-fixture.png'),Buffer.from(shot.data,'base64'));
 console.log(JSON.stringify({passed:true,checks,screenshot:path.join(temp,'motion-fixture.png')}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
