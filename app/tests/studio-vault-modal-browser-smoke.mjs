import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
await fs.mkdir(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224'),{recursive:true});
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-vault-modal-smoke-')),profile=path.join(temp,'profile');
import {startFixture} from './studio-browser-fixture.mjs';
const {server,base,getVaultRequests}=await startFixture(root,{testVault:true});const remote=await startFixture(root);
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


 await send('Network.enable');await send('Network.setBlockedURLs',{urls:['*://127.0.0.1:8788/*','https://*']});
 await evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(value)=>{window.__fixtureClipboardOK=/^[a-f0-9]{64}$/.test(value)}}});true");
 await evaluate("go('devices');true");await until("document.querySelector('.sd-root #secret-panel-button')");
 const layouts=[];
 for(const [w,h,mobile] of [[1440,900,false],[768,900,true],[390,844,true],[320,680,true],[390,480,true],[320,480,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await wait(150);
  for(const light of [false,true]){
   await evaluate("document.documentElement.classList.toggle('light',"+light+");document.querySelector('#secret-panel-button').click();true");await until("document.querySelector('.secret-vault-dialog')?.open");
   await evaluate("document.querySelector('.secret-vault-option').click();true");await wait(300);
   const check=await evaluate("(()=>{const d=document.querySelector('.secret-vault-dialog'),r=d.getBoundingClientRect(),f=d.querySelector('form'),p=f.querySelector('.secret-pin-input'),c=getComputedStyle(p),last=f.getBoundingClientRect();return {w:innerWidth,h:innerHeight,bounds:[r.left,r.right,r.top,r.bottom],contentHeight:Math.round(d.scrollHeight),clientHeight:d.clientHeight,blank:r.bottom-last.bottom,buttons:[...d.querySelectorAll('button')].map(b=>b.getBoundingClientRect().height),hidden:c.webkitTextFillColor==='rgba(0, 0, 0, 0)'&&c.caretColor==='rgba(0, 0, 0, 0)',pinType:p.type,copyOnly:!d.querySelector('.secret-vault-value')}})()");
   assert.ok(check.bounds[0]>=0&&check.bounds[1]<=w+1&&check.bounds[2]>=0&&check.bounds[3]<=h+1&&check.blank<36&&check.hidden&&check.pinType==='password'&&check.copyOnly,JSON.stringify(check));
   if(w<=760)assert.ok(Math.min(...check.buttons)>=44,JSON.stringify(check));
   if(w===390&&h===844){const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224','iteration4-secret-'+(light?'light':'dark')+'.png'),Buffer.from(shot.data,'base64'))}
   await evaluate("(()=>{const p=document.querySelector('.secret-pin-input');p.value='2';p.dispatchEvent(new Event('input',{bubbles:true}));return true})()");assert.equal(await evaluate("document.querySelector('.secret-pin-mask').textContent"),'Ввод принят');await wait(700);assert.equal(await evaluate("document.querySelector('.secret-pin-mask').textContent"),'PIN не отображается');
   await evaluate("document.querySelector('.secret-vault-form').requestSubmit();true");assert.equal(await evaluate("document.querySelector('.secret-vault-notice').dataset.state"),'error');assert.equal(getVaultRequests(),0);
   await evaluate("document.querySelector('.secret-vault-dialog').close();true");await until("!document.querySelector('.secret-vault-dialog')");assert.equal(await evaluate("document.activeElement.id"),'secret-panel-button');layouts.push({w,h,light,check});
  }
 }
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});await evaluate("document.querySelector('#secret-panel-button').click();document.querySelector('.secret-vault-option').click();true");await evaluate("document.querySelector('.secret-pin-input').value='1110';document.querySelector('.secret-vault-form').requestSubmit();true");await until("document.querySelector('.secret-vault-notice').dataset.state==='error'&&!document.querySelector('.secret-reveal-button').disabled");assert.equal(getVaultRequests(),1);assert.equal(await evaluate("document.querySelector('.secret-pin-input').value"),'');
 await evaluate("document.querySelector('.secret-pin-input').value='2468';document.querySelector('.secret-vault-form').requestSubmit();true");await until("document.querySelector('.secret-vault-notice').dataset.state==='success'");assert.equal(getVaultRequests(),2);assert.equal(await evaluate("window.__fixtureClipboardOK===true"),true);assert.equal(await evaluate("document.querySelector('.secret-pin-input').value"),'');assert.equal(await evaluate("/[a-f0-9]{64}/.test(document.querySelector('.secret-vault-dialog').innerText)"),false);
 await evaluate("document.querySelector('.secret-vault-dialog').close();true");await send('Page.navigate',{url:remote.base});await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')");await evaluate("go('devices');true");await until("document.querySelector('.sd-root #secret-panel-button')");await evaluate("document.querySelector('#secret-panel-button').click();true");await until("document.querySelector('.secret-vault-dialog')?.open");assert.equal(await evaluate("!!document.querySelector('.secret-vault-form')"),false);assert.match(await evaluate("document.querySelector('.secret-vault-dialog').innerText"),/обоих ключей/);assert.equal(remote.getVaultRequests(),0);
 console.log(JSON.stringify({passed:true,layouts,syntheticCopy:true,invalidBlocked:true,remoteCopyBlocked:true,realVaultRequests:0}));
}finally{
 server.close();server.closeAllConnections();remote.server.close();remote.server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}