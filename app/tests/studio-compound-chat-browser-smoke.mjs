import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-compound-chat-smoke-')),profile=path.join(temp,'profile');
import {startFixture} from './studio-browser-fixture.mjs';
const {server,base}=await startFixture(root);
let child,ws;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(250)}throw Error('UI timeout: '+expression)}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 const key='audit-fixture';
 await evaluate("sessionStorage.setItem('localAIKey',"+JSON.stringify(key)+");true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");





 // Mock HTTP responses while exercising real chat UI and shared compound detector.
 const request='создай небольшое стихотворение и по нему же сделай его озвучку различных его частей различными голосами, а так же картинку по его мотивам 2048на2048 пикселей';
 const poem='Снег ложится на крыши домов.';
 const audio='11111111-1111-4111-8111-111111111111.wav',image='22222222-2222-4222-8222-222222222222.png';
 await evaluate("window.fixturePosts=[];window.fixtureJob=null;const old=window.fetch;window.fetch=async (u,o={})=>{if(['/v1/workflow/jobs','/v1/chat/completions'].includes(String(u))&&String(o.method).toUpperCase()==='POST'){window.fixturePosts.push({route:String(u),body:JSON.parse(o.body)});return new Response(JSON.stringify(window.fixtureJob),{status:202,headers:{'Content-Type':'application/json'}})}return old(u,o)};true");
 await until("typeof window.StudioCompoundMediaIntent?.isCompoundMediaRequest==='function'");
 const results=[];
 for(const [i,mode] of ['chat','quick','deep'].entries()){
   const partial=mode==='deep';const job={id:'a0000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),state:'done',kind:'workflow',model:'fixture',result:{phase:partial?'failed':'done',partial,planSource:mode==='deep'?'compound_team':'compound_auto',text:poem,detail:partial?'Image blocked.':'Done.',steps:[{task:'chat',title:'Poem',state:'done',result:{text:poem}},{task:'speech',title:'Audio',state:'done',result:{file:audio}},{task:'image',title:'Image',state:partial?'failed':'done',...(partial?{error:'Engine blocked'}:{result:{file:image}})}]}};
   await evaluate("window.fixtureJob="+JSON.stringify(job)+";newChat();go('chat');true");
   await until("!!document.querySelector('.chat-work-mode')&&!!document.querySelector('.chat-composer textarea')");
   const before=await evaluate("(()=>{const s=document.querySelector('.chat-work-mode');s.value="+JSON.stringify(mode)+";s.dispatchEvent(new Event('change',{bubbles:true}));const p=document.querySelector('.chat-composer textarea');p.value="+JSON.stringify(request)+";p.dispatchEvent(new Event('input',{bubbles:true}));return {mode:s.value,prompt:p.value,marker:document.querySelector('.studio-auto-marker')?.hidden,send:!document.querySelector('.send-button').disabled}})()");
   assert.equal(before.mode,mode);assert.equal(before.prompt,request);assert.equal(before.marker,true);assert.ok(before.send);
   await evaluate("document.querySelector('.send-button').click();true");
   await until("window.fixturePosts.length==="+(i+1)+"&&!currentChat().pending&&currentChat().messages.length===2");
   const receipt=await evaluate("(()=>({post:window.fixturePosts.at(-1),mode:document.querySelector('.chat-work-mode').value,messages:currentChat().messages.map(m=>({role:m.role,content:m.content})),status:currentChat().status,preview:!!document.querySelector('.conversation-message.assistant .studio-chat-media')}))()");
   assert.equal(receipt.post.route,'/v1/workflow/jobs');assert.equal(receipt.post.body.mode,'deep');
   assert.equal(receipt.post.body.workflowDispatch,mode==='deep'?'team':'auto');
   assert.equal(receipt.post.body.userPrompt,request);assert.equal(receipt.post.body.prompt,request);
   assert.equal(receipt.messages[0].content,request);assert.equal(receipt.mode,mode);assert.ok(receipt.preview);
   assert.match(receipt.messages[1].content,/Снег ложится/);assert.ok(receipt.messages[1].content.includes(audio));
   if(partial){assert.match(receipt.messages[1].content,/Работа завершена не полностью|completed partially/);assert.match(receipt.messages[1].content,/Image blocked/);assert.doesNotMatch(receipt.status,/Ответ готов|Answer ready/);assert.ok(!receipt.messages[1].content.includes(image))}
   else assert.ok(receipt.messages[1].content.includes(image));
   results.push({mode,dispatch:receipt.post.body.workflowDispatch,originalPrompt:true,partial});
 }
 assert.equal(await evaluate("chatExecutionMode({chatMode:'chat'},'Объясни, как создать стихотворение и озвучить его.')"),'chat');
 console.log(JSON.stringify({passed:true,results}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}