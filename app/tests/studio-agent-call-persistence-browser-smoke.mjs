import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-agent-call-persistence-')),profile=path.join(temp,'profile');
import {startFixture} from './studio-browser-fixture.mjs';
const {server,base,setFreeGiB}=await startFixture(root);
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


 const probe=`(()=>{window.callProbe={active:false,starts:0,ends:0,spoken:[],turn:null};window.StudioAgentCall={mount:o=>{const panel=document.createElement('div');panel.className='agent-call-panel';panel.hidden=true;const end=document.createElement('button');end.textContent='End';panel.append(end);o.host.append(panel);let active=false;const say=s=>{window.callProbe.active=active;o.onStatus({state:s,active,muted:false})};window.callProbe.turn=data=>o.onTurn(data);const widget={active:()=>active,readyForReply:()=>true,start(){active=true;panel.hidden=false;callProbe.starts++;say('listening');return true},stop(){active=false;panel.hidden=true;callProbe.ends++;say('idle')},dispose(){active=false;panel.remove()},moveTo(host){host.append(panel)},setBusy(){},setPhase(){},playReply:m=>{window.callProbe.spoken.push(m);return Promise.resolve(true)}};end.onclick=()=>widget.stop();return widget}}})();`;
 await evaluate(probe);await evaluate("go('agent');true");await until("document.querySelector('.agent-dlg-call')&&!document.querySelector('.agent-dlg-call').disabled");await evaluate("document.querySelector('.agent-dlg-call').click();true");await until("callProbe.active&&sessionStorage.getItem('studio-agent-call-session.v1')");
 await evaluate("window.originalCallPanel=document.querySelector('.agent-call-panel');window.originalSession=sessionStorage.getItem('studio-agent-call-session.v1');go('home');true");await until("document.querySelector('.agent-call-dock .agent-call-panel:not([hidden])')&&callProbe.active");assert.ok(await evaluate("document.querySelector('.agent-call-dock .agent-call-panel')===originalCallPanel&&sessionStorage.getItem('studio-agent-call-session.v1')===originalSession"));
 await evaluate("callProbe.turn({text:'Synthetic background voice prompt'})");await until("callProbe.spoken.length===1");assert.ok(await evaluate("callProbe.spoken[0].content.includes('Синтетический')"));
 await evaluate("go('agent');true");await until("!document.querySelector('.agent-call-dock')&&document.querySelector('.agent-dlg-studio .agent-call-panel:not([hidden])')");assert.ok(await evaluate("document.querySelector('.agent-call-panel')===originalCallPanel&&callProbe.active&&callProbe.starts===1"));
 await evaluate("go('models');true");await until("document.querySelector('.agent-call-dock .agent-call-panel:not([hidden])')");await evaluate("document.querySelector('.agent-call-dock button').click();true");await until("!document.querySelector('.agent-call-dock')&&!sessionStorage.getItem('studio-agent-call-session.v1')");assert.equal(await evaluate("callProbe.ends"),1);
 await evaluate("go('agent');true");await until("document.querySelector('.agent-dlg-call')&&!document.querySelector('.agent-dlg-call').disabled");await evaluate("document.querySelector('.agent-dlg-call').click();true");await until("callProbe.active&&sessionStorage.getItem('studio-agent-call-session.v1')");
 // The synthetic backend does not advertise an active entry in dialog metadata. Supply
 // the active entry as the real ownership-scoped backend does, without touching live history.
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`const oldFetch=window.fetch;window.fetch=async(...args)=>{const r=await oldFetch(...args),u=new URL(String(args[0]),location.href);if(u.pathname==='/v1/agent-dialog'&&(!args[1]?.method||args[1].method==='GET')){const b=await r.json(),cid=sessionStorage.getItem('studio-agent-call-session.v1');if(cid)b.callActivity={id:cid,status:'active',summaryStatus:'none'};return new Response(JSON.stringify(b),{status:r.status,headers:r.headers})}return r};`});
 await send('Page.reload');await until("document.readyState==='complete'&&typeof window.StudioAgentDialog==='object'");await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')");await evaluate("go('home');true");await evaluate(probe);await evaluate("go('agent');true");await until("document.querySelector('.agent-dlg-call-notice')?.textContent.includes('Продолжить')");assert.ok(await evaluate("!callProbe.active&&callProbe.starts===0&&!document.querySelector('.agent-call-panel:not([hidden])')"));await evaluate("Array.from(document.querySelectorAll('.agent-dlg-call-status-actions button')).find(b=>b.textContent==='Завершить').click();true");await until("!sessionStorage.getItem('studio-agent-call-session.v1')");assert.equal(await evaluate("callProbe.starts"),0);
 console.log('SPA navigation, background reply, restored panel, end from dock, explicit end after reload without opening mic passed.');
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}