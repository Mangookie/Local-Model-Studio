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
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-language-smoke-')),profile=path.join(temp,'profile');
let child,ws,mode='ok',checks=0;let language=null,posts=0,owner=true,languageError=false;let projects=[{id:'p1',name:'Fixture project',origin:{id:'host',name:'Studio host'}}];const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=10000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
function check(condition,label){assert.ok(condition,label);checks++}
const files=new Set(await fs.readdir(publicDir));
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf'};
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'),p=url.pathname;
 const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
 if(p==='/v1/language'){if(languageError)return reply(503,{error:'fixture unavailable'});if(req.method==='POST'){const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));posts++;if(!owner)return reply(403,{error:'owner only'});if(language)return reply(409,{error:'locked'});language=body.language;}return reply(200,{language,configured:language!==null,canChoose:owner&&!language,default:'en'});}
 if(p==='/v1/models'){await wait(850);if(mode==='offline')return reply(503,{error:'fixture offline'});if(mode==='invalid')return reply(401,{error:'fixture invalid'});return reply(200,{data:[]})}
 if(p==='/v1/projects')return reply(200,{projects,binarySupported:true});
 if(p==='/v1/system/status')return reply(200,{gpu:null,ram:{used:4000000000,total:16000000000},models:0,total:0,queue:0,running:false});
 if(p==='/v1/jobs')return reply(200,[]);
 if(p==='/v1/speech/voices'){
 const packages=JSON.parse(await fs.readFile(new URL('../speech-voices.json',import.meta.url),'utf8')).packages;
 const groups=packages.map(p=>({engine:p.engine,label:p.label,language:p.language,voices:(p.voices??Array.from({length:p.range.end-p.range.start+1},(_,i)=>({id:p.range.prefix+i,label:p.range.labelPrefix+' '+String(i+1).padStart(3,'0')}))).map(v=>({id:v.id,label:v.label,language:p.language,engine:p.engine}))}));
 return reply(200,{groups,total:groups.reduce((n,g)=>n+g.voices.length,0)});

 }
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
 check(await evaluate("document.documentElement.lang==='en'&&document.querySelector('.login-card h2').textContent==='Sign in to Studio'"),'first login English');
 await evaluate("sessionStorage.setItem('localAIKey','fixture-session');true");await send('Page.reload');
 await until("document.querySelector('#studio-language-dialog')?.open");
 check(await evaluate("document.querySelector('#studio-language-title').textContent==='Make Studio yours.'"),'owner dialog appears in English');
 await wait(350);{const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'language-choice-desktop.png'),Buffer.from(shot.data,'base64'));}
 check(await evaluate("document.querySelector('input[value=en]').checked&&!document.querySelector('input[value=ru]').checked"),'default English option');
 await evaluate("document.querySelector('#studio-language-dialog form').requestSubmit();true");
 await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell').dataset.page==='home'");
 check(language==='en'&&posts===1,'one English setting recorded');
 check(await evaluate("document.querySelector('#studio-language [data-language-name]').textContent==='English'&&document.querySelector('#page-title').textContent==='Home'&&document.querySelector('.home-headline').textContent.includes('Your models.')"),'English home and locked pill');
 await wait(350);{const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'english-home.png'),Buffer.from(shot.data,'base64'));}
 await evaluate("go('chat');true");await until("document.querySelector('.chat-empty h2')");
 check(await evaluate("newChat().title==='New chat'"),'new default title in English');
 await until("document.querySelectorAll('.px-sidebar-select').length===1");
 check(await evaluate("document.querySelector('.px-sidebar-projects .px-device-filter').hidden&&!document.querySelector('.px-sidebar-projects .px-sidebar-group')"),'single-device toolbar hides redundant device filter and origin heading');
 check(await evaluate("[...document.querySelectorAll('.px-sidebar-projects .px-sidebar-action')].every(b=>b.getAttribute('aria-label')&&b.textContent.trim()==='')"),'actions remain named icon-only buttons');
 await wait(350);{const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'english-chat-compact-projects.png'),Buffer.from(shot.data,'base64'));}
 projects.push({id:'p2',name:'Laptop project',origin:{id:'laptop',name:'Fixture laptop'}});
 await evaluate("document.querySelector('.px-sidebar-action').click();true");await until("document.querySelectorAll('.px-sidebar-select').length===2");
 check(await evaluate("!document.querySelector('.px-sidebar-projects .px-device-filter').hidden"),'multiple devices retain filter');
 await evaluate("document.querySelector('.px-sidebar-projects .px-device-filter').open=true;document.querySelector('.px-sidebar-projects input[data-project-device=laptop]').click();true");await until("document.querySelectorAll('.px-sidebar-select').length===1");
 check(await evaluate("!document.querySelector('.px-sidebar-projects input[data-project-device=laptop]').checked"),'device hiding still works');
 projects.pop();await evaluate("document.querySelector('.px-sidebar-action').click();true");await until("!document.querySelector('.px-sidebar-projects input[data-project-device=laptop]')");
 check(await evaluate("!document.querySelector('.px-sidebar-projects .px-device-filter').hidden"),'hidden preference retains restoration controls');
 await evaluate("document.querySelector('.px-sidebar-projects .px-device-filter-actions button').click();true");
 check(await evaluate("document.querySelector('.px-sidebar-projects .px-device-filter').hidden"),'Show all clears preference and hides redundant filter');
 check(await evaluate("(()=>{const c=newChat();c.title='Главная';render();return c.title==='Главная'})()"),'user text preserved');
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'");
 check(await evaluate("!document.querySelector('#studio-language-dialog')&&document.documentElement.lang==='en'"),'reload inherits locked language');
 check(posts===1,'reload never posts');
 language=null;owner=false;await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'");
 check(await evaluate("!document.querySelector('#studio-language-dialog')&&document.documentElement.lang==='en'&&document.querySelector('#studio-language').title.includes('owner')"),'device cannot choose');
 languageError=true;await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'");
 check(await evaluate("document.documentElement.lang==='en'&&!StudioI18n.configured&&document.querySelector('#studio-language').title.includes('unavailable')"),'real language error never marks configured or assumes Russian');
 languageError=false;
 language='ru';await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'");
 check(await evaluate("document.documentElement.lang==='ru'&&document.querySelector('#studio-language [data-language-name]').textContent==='Русский'"),'other device inherits Russian');
 check(await evaluate("newChat().title==='Новый чат'"),'new Russian title');
 language=null;owner=true;await send('Page.reload');await until("document.querySelector('#studio-language-dialog')?.open");
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:680,mobile:true,deviceScaleFactor:1});
 check(await evaluate("(()=>{const r=document.querySelector('#studio-language-dialog').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1})()"),'modal fits mobile');
 await wait(350);{const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'language-choice-mobile.png'),Buffer.from(shot.data,'base64'));}
 await evaluate("document.querySelector('#studio-language-dialog input[value=ru]').click();document.querySelector('#studio-language-dialog form').requestSubmit();true");await until("document.documentElement.dataset.boot==='ready'");
 check(language==='ru'&&posts===2,'Russian choice recorded once');
 check(await evaluate("document.documentElement.lang==='ru'&&!document.querySelector('#studio-language-dialog')"),'Russian UI after selection');
 check(errors.length===0,'no uncaught runtime errors');
 console.log(JSON.stringify({checks,errors,screenshots:temp}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}