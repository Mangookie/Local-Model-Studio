import {fileURLToPath as studioPath} from 'node:url';

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
const publicDir=process.env.STUDIO_PUBLIC_DIR||studioPath(new URL('../public/',import.meta.url)),appOverride=process.argv[2]||path.join(publicDir,'app.js');
const chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-chat-recovery-test-')),profile=path.join(temp,'profile');
let child,ws,posts=0,mode='normal',checks=0;const pending=new Map(),jobs=new Map(),received=[];
let seq=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
function check(value,label){assert.ok(value,label);checks++}
const files=new Set(await fs.readdir(publicDir));
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf'};
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'),p=url.pathname;
 const reply=(status,data)=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))}};
 if(p==='/v1/models')return reply(200,{data:[{id:'fixture-model',label:'Fixture model',kind:'chat',installed:true,available:true,tier:'Fast',size:'1 GB',description:'Fixture only'}]});
 if(p==='/v1/system/status')return reply(200,{gpu:null,ram:{used:4000000000,total:16000000000},models:1,total:1,queue:0,running:false});
 if(p==='/v1/jobs'){const requestId=url.searchParams.get('requestId');return reply(200,[...jobs.values()].filter(j=>!requestId||j.request?.clientRequestId===requestId).map(({result,...meta})=>({...meta,resultAvailable:!!result})));}
 if(p==='/v1/chat/completions'||p==='/v1/workflow/jobs'){
  let data='';for await(const chunk of req)data+=chunk;const body=JSON.parse(data);posts++;received.push(body);
  const job={id:randomUUID(),kind:p.includes('workflow')?'workflow':'chat',state:'running',model:body.model||'fixture-model',request:{clientRequestId:body.clientRequestId,historyScope:body.historyScope}};
  jobs.set(job.id,job);if(mode==='delay')await wait(3000);return reply(202,job);
 }
 if(p.startsWith('/v1/jobs/')){
  const job=jobs.get(p.split('/').pop());if(!job)return reply(404,{error:'missing job'});if(mode==='offline')return reply(503,{error:'fixture disconnected'});return reply(200,job);
 }
 if(p==='/v1/chat-history')return reply(200,{revision:0,chats:[]});
 if(p.startsWith('/v1/'))return reply(200,{projects:[],files:[],data:[]});
 const f=p==='/'?'index.html':p.slice(1);if(!files.has(f)||f.includes('/')){res.writeHead(404);res.end();return}
 try{res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(await fs.readFile(f==='app.js'?appOverride:path.join(publicDir,f)))}catch{res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');
 const errors=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text||'runtime exception')});
 await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 await evaluate("sessionStorage.setItem('localAIKey','fixture-session');sessionStorage.setItem('localAIPage.v1',JSON.stringify({page:'chat'}));true");
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('.chat-composer textarea')");
 const first=await evaluate("currentChat().id");
 await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.value='Оригинальный черновик';t.dispatchEvent(new Event('input'));setDraftFiles(currentChat(),[new File(['fixture own draft bytes'],'draft.txt',{type:'text/plain'})]);return true})()");
 await until("draftFlights.size===0");
 await evaluate("newChat();render();true");const second=await evaluate("currentChat().id");
 check(first!==second,'new chat ID distinct');
 await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.value='Второй черновик';t.dispatchEvent(new Event('input'));return true})()");
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('.chat-composer textarea')");
 check(await evaluate("currentChat().id==="+JSON.stringify(second)+"&&document.querySelector('.chat-composer textarea').value==='Второй черновик'"),'active draft persists');
 check(await evaluate("chatSessions.some(c=>c.id==="+JSON.stringify(first)+"&&c.draft==='Оригинальный черновик'&&draftFiles(c).length===1)"),'previous draft and attachment restored');
 check(await evaluate("(async()=>await draftFiles(chatSessions.find(c=>c.id==="+JSON.stringify(first)+"))[0].text()==='fixture own draft bytes')()"),'recovered draft bytes exactly match');
 await evaluate("activeChatId="+JSON.stringify(first)+";setDraftFiles(currentChat(),[]);saveChats(false);render();true");
 check(await evaluate("document.querySelector('.chat-composer textarea').value==='Оригинальный черновик'"),'switch back renders saved draft');
 mode='delay';
 await evaluate("document.querySelector('.send-button').click();true");
 const submitted=Date.now();while(!posts&&Date.now()-submitted<8000)await wait(50);assert.equal(posts,1);
 check(received[0].historyScope==='chat'&&typeof received[0].clientRequestId==='string','private request metadata');
 check(await evaluate("currentChat().pending&&currentChat().requestId&&!currentChat().jobId"),'request ID saved ahead of POST acknowledgement');
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&chatSessions.some(c=>c.id==="+JSON.stringify(first)+"&&c.pending&&c.jobId)");
 check(posts===1,'reload did not resubmit');
 mode='offline';
 await until("chatSessions.some(c=>c.id==="+JSON.stringify(first)+"&&c.pending&&c.status.includes('Связь'))");
 check(await evaluate("chatSessions.find(c=>c.id==="+JSON.stringify(first)+").jobId.length===36"),'disconnect preserves active job ID');
 await evaluate("activeChatId="+JSON.stringify(second)+";render();go('home');true");
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&current==='home'");
 const job=[...jobs.values()][0];job.state='done';job.result={text:'Ответ восстановлен без повторной отправки.',tokens:5,seconds:1};mode='normal';
 await until("chatSessions.some(c=>c.id==="+JSON.stringify(first)+"&&!c.pending&&c.messages.some(m=>m.role==='assistant'&&m.content==='Ответ восстановлен без повторной отправки.'))",20000);
 check(posts===1,'background recovery remained one job');
 await evaluate("go('chat');activeChatId="+JSON.stringify(first)+";render();true");
 check(await evaluate("currentChat().messages.filter(m=>m.role==='assistant').length===1&&document.querySelector('.conversation-log').textContent.includes('Ответ восстановлен')"),'answer visible once');
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('.conversation-log')");
 check(await evaluate("currentChat().messages.filter(m=>m.role==='assistant').length===1"),'terminal result remains deduplicated');
 await evaluate("go('home');const c=chatSessions.find(x=>x.id==="+JSON.stringify(second)+");c.messages=Array.from({length:65},(_,i)=>({role:i%2?'assistant':'user',content:String(i).padStart(3,'0')+'x'.repeat(99997)}));saveChats(false);true");
 await evaluate("(async()=>{await recoveryFlight;return true})()");
 check(await evaluate("sessionStorage.getItem('localAIChatHistory.v2').length<6500000"),'quota fallback exercised');
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&current==='home'");
 check(await evaluate("chatSessions.length===2&&chatSessions.find(c=>c.id==="+JSON.stringify(second)+").messages.length===65&&chatSessions.find(c=>c.id==="+JSON.stringify(first)+").messages.length===2"),'encrypted fallback keeps all chats and 65 messages');
 check(await evaluate("chatSessions.find(c=>c.id==="+JSON.stringify(second)+").messages.at(-1).content.endsWith('xxxxx')"),'large message preserved');
 check(errors.length===0,'no uncaught runtime errors');
 console.log(JSON.stringify({passed:true,checks,posts,errors}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
