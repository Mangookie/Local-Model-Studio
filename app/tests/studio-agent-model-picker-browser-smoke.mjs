import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-agent-picker-smoke-')),profile=path.join(temp,'profile');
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


 const checks=[];await evaluate("go('agent');true");await until("document.querySelector('.agent-dlg-model-picker')&&document.querySelector('.agent-dlg-model')?.options.length>2");
 const folder=temp;
 for(const [w,h,mobile] of [[1440,900,false],[768,900,true],[390,844,true],[320,680,true]]){
   await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});
   for(const light of [false,true]){
    setFreeGiB(8.2);await evaluate("document.documentElement.classList.toggle('light',"+light+");document.querySelector('.agent-dlg-studio .chat-model-trigger').click();true");
    await until("document.querySelector('.agent-dlg-model-picker')?.open");
    await wait(250);
    const geometry=await evaluate(`(()=>{const d=document.querySelector('.agent-dlg-model-picker'),l=d.querySelector('.chat-model-options'),r=d.getBoundingClientRect(),lr=l.getBoundingClientRect(),rows=[...l.querySelectorAll('button.chat-model-option')];return {count:rows.length,dialog:{left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height},list:{height:lr.height,scroll:l.scrollHeight,client:l.clientHeight,width:l.clientWidth,scrollWidth:l.scrollWidth,bottom:lr.bottom},viewport:[innerWidth,innerHeight],rows:rows.map((b,i)=>{const a=b.getBoundingClientRect(),label=b.firstElementChild,q=label.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(label);const rects=[...range.getClientRects()];return {name:label.textContent,display:getComputedStyle(b).display,top:a.top,bottom:a.bottom,left:a.left,right:a.right,height:a.height,labelWidth:q.width,labelBottom:q.bottom,inside:rects.every(t=>t.top>=a.top-1&&t.bottom<=a.bottom+1&&t.left>=a.left-1&&t.right<=a.right+1),next:i+1<rows.length?rows[i+1].getBoundingClientRect().top:null}})}})()`);
    assert.ok(geometry.count>=5,JSON.stringify(geometry));
    assert.ok(geometry.dialog.left>=0&&geometry.dialog.right<=geometry.viewport[0]+1&&geometry.dialog.top>=0&&geometry.dialog.bottom<=geometry.viewport[1]+1,JSON.stringify(geometry));
    assert.ok(geometry.list.scrollWidth<=geometry.list.width+1&&geometry.dialog.bottom-geometry.list.bottom<32,JSON.stringify(geometry));
    assert.ok(geometry.rows.every(x=>x.display==='flex'&&x.height>=44&&x.labelWidth>=x.right-x.left-55&&x.inside&&(x.next===null||x.next>=x.bottom-1)),JSON.stringify(geometry));
    const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(folder,'agent-picker-'+w+'-'+(light?'light':'dark')+'.png'),Buffer.from(shot.data,'base64'));
    await evaluate("(()=>{const s=document.querySelector('.agent-dlg-model-picker input');s.focus();s.value='qwen2.5-coder:1.5b';s.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
    assert.equal(await evaluate("document.querySelectorAll('.agent-dlg-model-picker button.chat-model-option').length"),1);
    const small=await evaluate("(()=>{const d=document.querySelector('.agent-dlg-model-picker'),l=d.querySelector('.chat-model-options'),r=d.getBoundingClientRect(),q=l.getBoundingClientRect();return {height:r.height,empty:r.bottom-q.bottom}})()");
    assert.ok(small.height<geometry.dialog.height&&small.empty<32,JSON.stringify(small));
    await evaluate("(()=>{const s=document.querySelector('.agent-dlg-model-picker input');s.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));return true})()");
    assert.equal(await evaluate("document.activeElement.dataset.modelId"),'qwen2.5-coder:1.5b');
    await evaluate("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));true");
    try{await until("!document.querySelector('.agent-dlg-model-picker').open&&document.querySelector('.agent-dlg-model').value==='qwen2.5-coder:1.5b'")}catch(e){console.error(JSON.stringify(await evaluate("({open:document.querySelector('.agent-dlg-model-picker').open,value:document.querySelector('.agent-dlg-model').value,focused:document.activeElement?.outerHTML?.slice(0,200),status:document.querySelector('.agent-dlg-context-state')?.textContent})")));throw e}
    await until("document.activeElement.classList.contains('chat-model-trigger')");
    await evaluate("document.querySelector('.agent-dlg-studio .chat-model-trigger').click();true");
    await until("document.querySelector('.agent-dlg-model-picker').open");
    await evaluate("(()=>{const s=document.querySelector('.agent-dlg-model-picker input');s.focus();s.value='no-matching-model-123';s.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
    assert.ok(await evaluate("document.querySelector('.agent-dlg-model-empty')&&document.querySelectorAll('.agent-dlg-model-picker button.chat-model-option').length===0"));
    await evaluate("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));true");
    await until("!document.querySelector('.agent-dlg-model-picker').open");
    checks.push({width:w,theme:light?'light':'dark',rows:geometry.count,height:geometry.dialog.height,filteredHeight:small.height,scroll:geometry.list.scroll>geometry.list.client});
   }
 }
 console.log(JSON.stringify({passed:true,layouts:checks.length,checks,screenshots:folder}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}