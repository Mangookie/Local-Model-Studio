// Capture the real packaged companion UI in an isolated browser. The demo
// article and Studio responses are synthetic; no private site or account is read.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.argv[2]||'');if(!process.argv[2]||!(await fs.stat(output)).isDirectory())throw Error('Provide an existing output directory');
const chrome=process.env.STUDIO_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const tempRoot=await fs.realpath(os.tmpdir()),temp=await fs.mkdtemp(path.join(tempRoot,'studio-store-screenshots-')),profile=path.join(temp,'profile');
const demoFixture=lang=>`(()=>{
 Object.defineProperty(navigator,'language',{get:()=>${JSON.stringify(lang)},configurable:true});
 const f=window.fixture={listeners:[],shadow:null,position:{x:.65,y:.44},profile:{builtin:'pixelFox',size:88}};
 const original=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const s=original.call(this,o);if(o.mode==='closed')f.shadow=s;return s};
 const api={runtime:{id:'fixture-extension',onMessage:{addListener:fn=>f.listeners.push(fn),removeListener:fn=>f.listeners=f.listeners.filter(x=>x!==fn)},async sendMessage(m){
  if(m.type==='hello')return {ok:true,data:{enabled:true,connected:true,native:false,position:f.position}};
  if(m.type==='status')return {ok:true,data:{ok:true,displayName:'Studio Companion',model:'Local Studio',profile:f.profile,capabilities:{text:true,image:true}}};
  if(m.type==='get-config')return {ok:true,data:{endpoint:'',sites:[],blocked:[],allSites:false,connected:false}};
  if(m.type==='companion-position-get')return {ok:true,data:f.position};
  if(m.type==='companion-position-set'){f.position={x:m.x,y:m.y};return {ok:true,data:f.position}}
  return {ok:true,data:{}}
 }},permissions:{request:async()=>false}};
 Object.defineProperty(window,'chrome',{value:api,configurable:true});
})();`;
function page(lang){
 const ru=lang==='ru',L=(a,b)=>ru?a:b;
 return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${L('Пример страницы','Example page')}</title><style>
 *{box-sizing:border-box}body{margin:0;background:#211c19;color:#ede0d4;font:16px/1.6 system-ui,Segoe UI,sans-serif}
 header{height:82px;padding:24px 58px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #554236;background:#2c231e}
 .brand{font-weight:750;font-size:19px;letter-spacing:-.3px}.tag{border:1px solid #7d6050;color:#d9b199;font-size:13px;border-radius:20px;padding:4px 12px}
 main{max-width:640px;margin:50px 0 0 58px}h1{font-size:38px;line-height:1.12;letter-spacing:-1.6px;margin:10px 0 16px}
 .kicker{color:#dda78d;font-size:12px;letter-spacing:1.3px;font-weight:700;text-transform:uppercase}
 p{color:#cdb6a4;margin:0 0 16px}article{border:1px solid #584438;padding:24px;border-radius:16px;background:#302720;margin-top:22px}
 h2{margin:0 0 9px;font-size:21px}ul{margin:12px 0 0;padding-left:22px;color:#ead6c5}li{margin:6px 0}
 .fine{font-size:13px;color:#b29b88;margin-top:24px}::selection{background:#dda78d;color:#261c17}
 </style></head><body><header><span class="brand">${L('Рабочие заметки','Workspace notes')}</span><span class="tag">${L('Синтетический пример страницы','Synthetic example page')}</span></header>
 <main><div class="kicker">${L('Локальные инструменты','Local tools')}</div><h1>${L('Как организовать работу с локальными моделями','How to organize work with local models')}</h1><p>${L('На этой демонстрационной странице нет личных данных. Она показывает обычный сценарий: прочитать материал, выбрать нужный фрагмент и задать вопрос помощнику.','This demonstration page contains no personal data. It shows a regular workflow: read a document, choose a relevant excerpt and ask a companion.')}</p>
 <article><h2>${L('С чего начать','Where to start')}</h2><p id="example-text">${L('Лёгкая локальная модель подходит для коротких вопросов, а более крупной модели можно поручить задачи, которым нужны дополнительные рассуждения. Выбор зависит от сложности запроса и ресурсов компьютера.','A small local model is suitable for brief questions, while a larger model can handle tasks that need more reasoning. The choice depends on the request and available computer resources.')}</p><ul><li>${L('Сравните время ответа и качество.','Compare response time and quality.')}</li><li>${L('Передавайте только нужный контекст.','Share only the relevant context.')}</li><li>${L('Храните данные на доверенной Studio.','Keep data on your trusted Studio.')}</li></ul></article>
 <p class="fine">${L('Пример демонстрирует настоящий интерфейс расширения на вымышленном материале.','This example shows the real extension interface with fictional material.')}</p></main>
 <script src="/fixture.js?lang=${lang}"></script><script src="/content.js"></script></body></html>`
}
const server=createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://127.0.0.1'),lang=u.searchParams.get('lang')==='en'?'en':'ru',name=u.pathname.slice(1);
 if(u.pathname==='/fixture.js'){res.writeHead(200,{'Content-Type':'text/javascript;charset=utf-8'});return res.end(demoFixture(lang))}
 if(name==='options.html'){const source=await fs.readFile(path.join(root,name),'utf8');res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});return res.end(source.replace('<script type="module" src="options.mjs">','<script src="/fixture.js"></script><script type="module" src="options.mjs">'))}
 if(['content.js','options.mjs','protocol.mjs','ui.css'].includes(name)){res.writeHead(200,{'Content-Type':name.endsWith('.css')?'text/css;charset=utf-8':'text/javascript;charset=utf-8'});return res.end(await fs.readFile(path.join(root,name)))}
 res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(page(lang))
}catch{res.writeHead(500);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
let child,ws,sequence=0;const pending=new Map();
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function ev(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw Error('Browser eval failed: '+r.exceptionDetails.text);return r.result.value}
async function until(expression){for(let i=0;i<120;i++){if(await ev(expression))return;await wait(100)}throw Error('Timeout: '+expression)}
async function click(expression){const p=await ev("(()=>{const r="+expression+".getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");for(const type of ['mouseMoved','mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,...p,button:type==='mouseMoved'?'none':'left',clickCount:type==='mouseMoved'?0:1})}
async function screenshot(name){await wait(450);const b=Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64');assert.equal(b.readUInt32BE(16),1280);assert.equal(b.readUInt32BE(20),800);await fs.writeFile(path.join(output,name),b,{flag:'wx'});console.log(name+' '+b.length+' bytes 1280x800')}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--disable-component-update','--no-first-run','--no-default-browser-check','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{windowsHide:true,stdio:'ignore'});let port;
 for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(100)}assert.ok(port);
 const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await send('Page.navigate',{url:base+'/?lang=ru'});await until("typeof fixture!=='undefined'&&fixture.shadow?.querySelector('.avatar')?.dataset.builtin==='pixelFox'");await click("fixture.shadow.querySelector('.avatar')");await until("!fixture.shadow.querySelector('.agent-companion-ring').hasAttribute('hidden')");await screenshot('01-companion-menu-ru.png');
 await ev("(()=>{const s=getSelection(),r=document.createRange();r.selectNodeContents(document.querySelector('#example-text'));s.removeAllRanges();s.addRange(r);for(const fn of fixture.listeners.slice())fn({type:'studio-ask-selection'},{id:'fixture-extension'},()=>{});return true})()");await until("!fixture.shadow.querySelector('.panel').hidden&&!fixture.shadow.querySelector('.preview').hidden");await screenshot('02-companion-preview-ru.png');
 await send('Page.navigate',{url:base+'/?lang=en'});await until("typeof fixture!=='undefined'&&fixture.shadow?.querySelector('.avatar')?.dataset.builtin==='pixelFox'");await ev("(()=>{const s=getSelection(),r=document.createRange();r.selectNodeContents(document.querySelector('#example-text'));s.removeAllRanges();s.addRange(r);for(const fn of fixture.listeners.slice())fn({type:'studio-ask-selection'},{id:'fixture-extension'},()=>{});return true})()");await until("!fixture.shadow.querySelector('.panel').hidden&&!fixture.shadow.querySelector('.preview').hidden");await screenshot('03-companion-preview-en.png');
 await send('Page.navigate',{url:base+'/options.html'});await until("document.querySelector('#status')?.textContent.includes('Ключ не подключён')");assert.equal(await ev("document.querySelector('#key').value"),'');await screenshot('04-connection-settings-ru.png');
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:++sequence,method:'Browser.close'}));await wait(400);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),wait(2000)])}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const real=await fs.realpath(temp);assert.equal(path.dirname(real),tempRoot);assert.match(path.basename(real),/^studio-store-screenshots-/);await fs.rm(real,{recursive:true,force:true,maxRetries:3});
}
