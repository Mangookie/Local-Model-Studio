// Synthetic browser checks for grouped chat navigation and consistent cursor.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {startFixture} from './studio-browser-fixture.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const chrome=process.env.STUDIO_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-sidebar-frame-')),profile=path.join(temp,'profile');
const fixture=await startFixture(root,{testHistory:true});
const {server,base}=fixture;
fixture.setProjects([{id:'fixture-math',name:'Mathematics'}]);
let child,ws,sequence=0;const pending=new Map();
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
async function screenshot(name){await fs.writeFile(path.join(temp,name),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'))}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'");
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'");await evaluate("go('chat');true");
 await until("document.querySelector('.px-sidebar-select[data-project=fixture-math]')");
 // Empty pinned/archive groups do not create decorative empty frames.
 assert.ok(await evaluate("Array.from(document.querySelectorAll('.history-disclosure')).every(e=>e.hidden)"));
 await evaluate("(()=>{const a=newChat();a.title='Pinned dialogue';a.pinned=true;const b=newChat();b.title='Archived dialogue';b.archived=true;const d=newChat();d.title='Ordinary dialogue';activeChatView.history();return true})()");
 await evaluate("document.querySelector('.px-sidebar-select[data-project=fixture-math]').click();true");
 await until("document.querySelector('.px-sidebar-chat-toggle')?.getAttribute('aria-expanded')==='true'&&currentChat().projectId==='fixture-math'");
 const checks=[];
 for(const [w,h,mobile] of [[1440,900,false],[390,844,true],[320,680,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await wait(250);
  if(mobile){await evaluate("document.querySelector('.chat-history-toggle').click();true");await until("document.querySelector('.chat-history-dialog[open] .px-sidebar-projects')");await wait(450)}
  for(const light of [false,true]){
   await evaluate("document.documentElement.classList.toggle('light',"+light+");true");
   const v=await evaluate(`(()=>{const p=document.querySelector('.px-sidebar-projects'),a=p.querySelector('.px-sidebar-chat-toggle'),groups=[p,...document.querySelectorAll('.history-items>.history-disclosure:not([hidden]),.history-items>.history-dialogue-group:not([hidden])')],rs=groups.map(g=>{const s=getComputedStyle(g),r=g.getBoundingClientRect();return {border:s.borderTopWidth,color:s.borderTopColor,left:r.left,right:r.right,cursor:s.cursor}});const pseudo=getComputedStyle(a,'::before');const field=document.querySelector('.chat-composer textarea');const chart=document.createElement('div');chart.className='chart-navigation chart-panning';document.body.append(chart);const cursors=[getComputedStyle(a).cursor,getComputedStyle(field).cursor,getComputedStyle(chart).cursor,getComputedStyle(document.querySelector('.studio-nav-group-toggle')).cursor,pseudo.cursor];chart.remove();return {rs,cursors,arrow:getComputedStyle(a).borderTopColor,overflow:document.documentElement.scrollWidth-innerWidth,expanded:a.getAttribute('aria-expanded')}})()`);
   assert.equal(v.rs.length,4);assert.ok(v.rs.every(r=>r.border==='1px'&&r.color!=='rgba(0, 0, 0, 0)'&&r.left>=-1&&r.right<=w+1),JSON.stringify(v));assert.ok(v.rs.every(r=>Math.abs(r.left-v.rs[0].left)<=1&&Math.abs(r.right-v.rs[0].right)<=1),JSON.stringify(v.rs));assert.equal(await evaluate("Boolean(document.querySelector('.history-dialogue-heading .line-icon')&&document.querySelector('.history-dialogue-heading .history-disclosure-count'))"),true);assert.deepEqual(v.cursors,['default','text','default','default','default'],JSON.stringify(v));assert.equal(v.arrow,'rgba(0, 0, 0, 0)');assert.ok(v.overflow<=1);assert.equal(v.expanded,'true');
   // Keyboard focus remains visible as a gentle fill, not a bright outline.
   await evaluate("document.querySelector('.px-sidebar-chat-toggle').focus();true");
   await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',text:'\r',windowsVirtualKeyCode:13});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
   await until("document.querySelector('.px-sidebar-chat-toggle').getAttribute('aria-expanded')==='false'");
   const arrow=await evaluate("(()=>{const a=document.querySelector('.px-sidebar-chat-toggle'),s=getComputedStyle(a);return {outline:s.outlineStyle,border:s.borderTopColor,transform:getComputedStyle(a,'::before').transform}})()");
   assert.equal(arrow.outline,'none');assert.equal(arrow.border,'rgba(0, 0, 0, 0)');await evaluate("document.querySelector('.px-sidebar-chat-toggle').click();true");await until("document.querySelector('.px-sidebar-chat-toggle').getAttribute('aria-expanded')==='true'");await wait(280);
   await screenshot(w+'-'+(light?'light':'dark')+'.png');checks.push({w,light});
  }
  if(mobile)await evaluate("document.querySelector('.chat-history-dialog').close();true");
 }
 console.log(JSON.stringify({passed:true,checks,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(650);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
