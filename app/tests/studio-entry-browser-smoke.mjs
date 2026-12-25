import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-entry-smoke-')),profile=path.join(temp,'profile');
let child,ws,mode='ok',checks=0;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=10000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
function check(condition,label){assert.ok(condition,label);checks++}
const files=new Set(await fs.readdir(publicDir));
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf'};
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'),p=url.pathname;
 const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
 if(p==='/v1/models'){await wait(850);if(mode==='offline')return reply(503,{error:'fixture offline'});if(mode==='invalid')return reply(401,{error:'fixture invalid'});return reply(200,{data:[]})}
 if(p==='/v1/system/status')return reply(200,{gpu:null,ram:{used:4000000000,total:16000000000},models:0,total:0,queue:0,running:false});
 if(p==='/v1/jobs')return reply(200,[]);
 if(p.startsWith('/v1/'))return reply(200,{projects:[],files:[],data:[]});
 const f=p==='/'?'index.html':p.slice(1);if(!files.has(f)||f.includes('/')){res.writeHead(404);res.end();return}
 try{res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(await fs.readFile(path.join(publicDir,f)))}catch{res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');
 const errors=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text||'runtime exception')});
 await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 check(await evaluate("getComputedStyle(document.querySelector('#login')).visibility==='visible'&&getComputedStyle(document.querySelector('#startup-screen')).display==='none'"),'fresh login appears');
 await evaluate("sessionStorage.setItem('localAIKey','fixture-session');sessionStorage.setItem('localAIChatHistory.v2',JSON.stringify([{id:'audit-entry',title:'Fixture history',messages:[{role:'user',content:'Audit marker 42'}],draft:'Unsaved test draft'}]));sessionStorage.setItem('localAIActiveChat','audit-entry');sessionStorage.setItem('localAIPage.v1',JSON.stringify({page:'charts',scroll:0}));true");
 await send('Page.reload');
 await until("document.documentElement.dataset.boot==='recovering'&&getComputedStyle(document.querySelector('#startup-screen')).display==='grid'");
 check(await evaluate("getComputedStyle(document.querySelector('#login')).visibility==='hidden'&&getComputedStyle(document.querySelector('#shell')).visibility==='hidden'"),'no login or home flash on reload');
 await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell').dataset.page==='chat'");
 check(await evaluate("!document.querySelector('#shell').classList.contains('hidden')&&document.querySelector('#login').classList.contains('hidden')"),'legacy graph editor route migrates to chat');
 await evaluate("go('image');go('jobs');true");
 await send('Page.reload');
 await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell').dataset.page==='jobs'");
 check(await evaluate("jobsReturn?.page==='image'"),'restored queue return target');
 await evaluate("closeJobs();true");
 check(await evaluate("document.querySelector('#shell').dataset.page==='image'"),'queue returns to original section');
 mode='offline';await send('Page.reload');
 await until("document.querySelector('#startup-screen')?.dataset.state==='error'");
 check(await evaluate("sessionStorage.getItem('localAIKey')==='fixture-session'&&JSON.parse(sessionStorage.getItem('localAIChatHistory.v2')||'[]').some(c=>c.id==='audit-entry'&&c.messages.some(m=>m.content==='Audit marker 42')&&c.draft==='Unsaved test draft')"),'temporary outage preserves credentials and history in same tab');
 check(await evaluate("getComputedStyle(document.querySelector('#login')).visibility==='hidden'&&getComputedStyle(document.querySelector('#startup-actions')||document.querySelector('.startup-actions')).display!=='none'"),'retry screen, no false login');
 const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'offline.png'),Buffer.from(shot.data,'base64'));
 mode='ok';await evaluate("document.querySelector('#startup-retry').click();true");
 await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell').dataset.page==='image'");
 check(await evaluate("document.querySelector('#login').classList.contains('hidden')"),'retry opens original section');
 await evaluate("window.__returnFocus=document.querySelector('#safe-mode-button');__returnFocus.focus();if(document.activeElement!==__returnFocus)throw Error('Fixture launch control did not receive focus');window.__confirmed=null;confirmAction('Тест подтверждения','Только искусственные данные').then(v=>window.__confirmed=v);true");
 await until("document.querySelector('.confirm-card')&&document.activeElement.textContent==='Отмена'");
 check(await evaluate("(()=>{const d=document.querySelector('.confirm-card');return document.getElementById(d.getAttribute('aria-labelledby')).textContent==='Тест подтверждения'&&document.getElementById(d.getAttribute('aria-describedby')).textContent==='Только искусственные данные'})()"),'confirmation accessible name and description');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9,modifiers:8});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9,modifiers:8});
 check(await evaluate("document.activeElement.textContent==='Подтвердить'"),'Shift+Tab wraps within confirmation');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
 check(await evaluate("document.activeElement.textContent==='Отмена'"),'Tab wraps within confirmation');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await until("window.__confirmed===false&&!document.querySelector('.confirm-card')");await until("document.activeElement===window.__returnFocus");check(await evaluate("document.activeElement===window.__returnFocus"),'Esc closes and restores previous focus');
 await evaluate("toast('Ошибка тестового запроса',true);true");
 check(await evaluate("document.querySelector('.studio-toast[role=alert]')?.innerText.includes('Ошибка тестового запроса')"),'error accessible');
 await evaluate("document.querySelector('.toast-close').click();true");
 check(await evaluate("!document.querySelector('.studio-toast')"),'toast close');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:680,deviceScaleFactor:1,mobile:true});
 mode='offline';await send('Page.reload');
 await until("document.querySelector('#startup-screen')?.dataset.state==='error'");
 check(await evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+2&&getComputedStyle(document.querySelector('.startup-line span')).animationName==='none'"),'320px and reduced motion');
 mode='invalid';await evaluate("document.querySelector('#startup-retry').click();true");
 await until("document.documentElement.dataset.boot==='ready'&&!document.querySelector('#login').classList.contains('hidden')");
 check(await evaluate("!sessionStorage.getItem('localAIKey')&&JSON.parse(sessionStorage.getItem('localAIChatHistory.v2')||'[]').some(c=>c.id==='audit-entry'&&c.messages.some(m=>m.content==='Audit marker 42')&&c.draft==='Unsaved test draft')"),'invalid key clears credential only');
 mode='ok';await evaluate("document.querySelector('#key').value='fixture-session';document.querySelector('#login-form').requestSubmit();true");
 await until("document.querySelector('#shell').dataset.page==='image'&&!document.querySelector('#shell').classList.contains('hidden')");
 check(await evaluate("sessionStorage.getItem('localAIKey')==='fixture-session'"),'reauth restores original page');
 check(errors.length===0,'no uncaught runtime errors');
 console.log(JSON.stringify({checks,errors,screenshots:temp}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}