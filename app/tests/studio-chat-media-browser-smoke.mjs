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
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-chat-media-smoke-')),profile=path.join(temp,'profile');
let child,ws,mode='ok',checks=0;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.text||'runtime error'));return r.result.value;}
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
 if(p.startsWith('/v1/files/')&&p.endsWith('.wav')){const b=Buffer.alloc(44+16000*2*3);b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);res.writeHead(200,{'Content-Type':'audio/wav'});return res.end(b)}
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
 const fixtureFile='11111111-1111-4111-8111-111111111111.wav',fence=String.fromCharCode(96).repeat(3);
 await evaluate("(()=>{const c=currentChat();c.messages.push({role:'assistant',model:'aidar',content:"+JSON.stringify('Тестовая фраза\n\n'+fence+'studio-media\n'+JSON.stringify({file:fixtureFile})+'\n'+fence)+"});c.projectId='fixture-project';updateChat(c);return true})()");
 await until("document.querySelector('.studio-chat-media[open] .studio-audio-player audio')?.duration===3");
 check(await evaluate("document.querySelectorAll('.conversation-message.assistant .save-result-button').length===1&&!document.querySelector('.conversation-message.assistant .message-actions')"),'single file saving toolbar, no redundant message copy or save buttons');
 check(await evaluate("document.querySelector('.studio-chat-media .download-result').download==='"+fixtureFile+"'&&!document.body.textContent.includes('Показать и скачать результат')"),'instant preview, real link');
 check(await evaluate("document.querySelector('.studio-chat-media .studio-file-actions').children.length===3"),'three distinct file actions');
 for(const [w,h,mobile] of [[1440,900,false],[390,844,true],[320,680,true]]){
   await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile});await wait(250);
   const layout=await evaluate("(()=>{const c=document.querySelector('.studio-chat-media'),a=c.querySelector('.studio-audio-player'),b=c.getBoundingClientRect(),x=a.getBoundingClientRect(),m=c.closest('.message-body').getBoundingClientRect();return {left:Math.abs(m.left-b.left)<3,right:b.right<=m.right+2,inside:x.left>=b.left&&x.right<=b.right,scroll:document.documentElement.scrollWidth-document.documentElement.clientWidth,cardWidth:b.width,bodyWidth:m.width}})()");
   check(layout.left&&layout.right&&layout.inside&&layout.scroll<=2&&Math.abs(layout.cardWidth-layout.bodyWidth)<3,JSON.stringify(layout));
   const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'media-'+w+'.png'),Buffer.from(shot.data,'base64'));
 }
 await evaluate("document.querySelector('.studio-audio-play').click();true");await until("!document.querySelector('.studio-audio-player audio').paused");check(await evaluate("document.querySelector('.studio-audio-play').getAttribute('aria-label')==='Пауза'"),'play');
 await evaluate("document.querySelector('.studio-audio-play').click();true");await until("document.querySelector('.studio-audio-player audio').paused");check(await evaluate("document.querySelector('.studio-audio-play').getAttribute('aria-label')==='Воспроизвести'"),'pause');
 await evaluate("document.querySelector('.studio-audio-volume').click();true");check(await evaluate("document.querySelector('.studio-audio-player audio').muted"),'mute');
 await evaluate("(()=>{const e=document.querySelector('.studio-audio-seek');e.value=1.5;e.dispatchEvent(new Event('input'));return true})()");check(await evaluate("Math.abs(document.querySelector('.studio-audio-player audio').currentTime-1.5)<.1"),'seek');
 await evaluate("document.querySelector('.studio-chat-media>summary').click();true");await until("!document.querySelector('.studio-chat-media').open");check(await evaluate("document.querySelector('.studio-audio-player audio').paused"),'collapse pauses media');
 await evaluate("document.querySelector('.studio-chat-media>summary').click();true");await until("document.querySelector('.studio-chat-media').open");check(await evaluate("document.querySelectorAll('.studio-chat-media .studio-audio-player').length===1"),'reopen without reloading');
 check(errors.length===0,'no uncaught runtime errors');
 console.log(JSON.stringify({checks,errors,screenshots:temp}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}