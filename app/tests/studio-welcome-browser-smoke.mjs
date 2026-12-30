import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-welcome-smoke-')),profile=path.join(temp,'profile');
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


 await evaluate("go('chat');true");await until("!!document.querySelector('.chat-empty h2')");
 const readHeading=()=>evaluate("document.querySelector('.chat-empty h2')?.textContent");
 const first=await readHeading();
 assert.ok(first);
 assert.equal(await evaluate("document.querySelectorAll('.chat-empty h2').length"),1);
 await evaluate("render();true");await until("!!document.querySelector('.chat-empty h2')");
 assert.equal(await readHeading(),first,'stable across rerender');
 await evaluate("newChat();render();true");await until("!!document.querySelector('.chat-empty h2')");
 const second=await readHeading();
 assert.notEqual(first,second,'new chat has different heading');
 await evaluate("render();true");assert.equal(await readHeading(),second);
 const sequence=await evaluate("(()=>{const remaining=welcomeBag.length;return Array.from({length:remaining+CHAT_WELCOME_LINES.length*2},(_,i)=>chatWelcome('test-welcome-'+i))})()");
 const size=await evaluate("CHAT_WELCOME_LINES.length");
 assert.equal(size,50);
 assert.equal(new Set(sequence.slice(-size)).size,size,'each complete shuffle uses all headings');
 assert.equal(new Set(sequence.slice(-2*size,-size)).size,size);
 assert.ok(sequence.every((phrase,i)=>!i||phrase!==sequence[i-1]),'no adjacent repeats even across cycles');
 // Inspect the longest greeting at representative desktop and phone sizes.
 await evaluate("chatWelcomeById.set(currentChat().id,CHAT_WELCOME_LINES.reduce((a,b)=>a.length>b.length?a:b));render();true");
 const layouts=[];
 for(const [w,h,mobile] of [[1440,900,false],[390,844,true],[320,680,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});
  for(const light of [false,true]){
   await evaluate("document.documentElement.classList.toggle('light',"+light+");true");await wait(250);
   const layout=await evaluate("(()=>{const e=document.querySelector('.chat-empty'),h=e.querySelector('h2'),r=h.getBoundingClientRect(),p=e.getBoundingClientRect();return {text:h.textContent,left:r.left,right:r.right,top:r.top,bottom:r.bottom,parentLeft:p.left,parentRight:p.right,children:e.querySelectorAll('h2').length,overflow:h.scrollWidth>h.clientWidth+1}})()");
   assert.ok(layout.children===1&&!layout.overflow&&layout.left>=layout.parentLeft-1&&layout.right<=layout.parentRight+1&&layout.left>=0&&layout.right<=w+1,JSON.stringify(layout));
   const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'welcome-'+w+'-'+(light?'light':'dark')+'.png'),Buffer.from(shot.data,'base64'));
   layouts.push({w,light,...layout});
  }
 }
 console.log(JSON.stringify({passed:true,phrases:size,first,second,layouts:layouts.length,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}