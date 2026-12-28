import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
await fs.mkdir(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224'),{recursive:true});
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-mobile-nav-smoke-')),profile=path.join(temp,'profile');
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


 const pages=await evaluate("[...document.querySelectorAll('#nav button[data-page]')].map(b=>b.dataset.page)");assert.equal(pages.length,20);
 const checks=[];
 for(const [w,h,mobile] of [[1440,900,false],[768,900,true],[390,844,true],[320,680,true],[390,480,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await wait(250);
  const desktop=w>760;
  if(desktop){assert.equal(await evaluate("getComputedStyle(document.querySelector('#mobile-nav-toggle')).display"),'none');assert.notEqual(await evaluate("getComputedStyle(document.querySelector('#nav')).display"),'none');checks.push({w,h,desktop:true});continue}
  for(const theme of ['dark','light']){
   await evaluate("document.documentElement.classList.toggle('light',"+(theme==='light')+");go('home');true");await wait(200);
   const before=await evaluate("document.querySelector('main').getBoundingClientRect().top");
   assert.equal(await evaluate("getComputedStyle(document.querySelector('#nav')).display"),'none');
   await evaluate("document.querySelector('#mobile-nav-toggle').click();true");await until("document.querySelector('#mobile-nav-toggle').getAttribute('aria-expanded')==='true'");await wait(220);
   const layout=await evaluate("(()=>{const n=document.querySelector('#nav'),r=n.getBoundingClientRect(),rows=[...n.querySelectorAll('button[data-page]')];return {visible:rows.length,minTarget:Math.min(...rows.map(b=>b.getBoundingClientRect().height)),allFit:rows.every(b=>b.getBoundingClientRect().left>=r.left-1&&b.getBoundingClientRect().right<=r.right+1),menu:[r.left,r.right,r.top,r.bottom],viewport:[innerWidth,innerHeight],overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,mainTop:document.querySelector('main').getBoundingClientRect().top,groups:n.querySelectorAll('.nav-group').length,active:n.querySelectorAll('[aria-current=page]').length,scroll:n.scrollHeight>n.clientHeight}})()");
   assert.ok(layout.visible===20&&layout.minTarget>=44&&layout.allFit&&layout.menu[0]>=0&&layout.menu[1]<=w+1&&layout.menu[3]<=h+1&&layout.overflow<=1&&Math.abs(layout.mainTop-before)<1&&layout.groups===3&&layout.active===1,JSON.stringify(layout));
   if(w===390&&h===844){const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224','iteration4-mobile-menu-'+theme+'.png'),Buffer.from(shot.data,'base64'))}
   await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));true");assert.equal(await evaluate("document.querySelector('#mobile-nav-toggle').getAttribute('aria-expanded')"),'false');
   assert.equal(await evaluate("document.activeElement.id"),'mobile-nav-toggle');
   await evaluate("document.querySelector('#mobile-nav-toggle').click();document.querySelector('main').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));true");assert.equal(await evaluate("document.querySelector('#mobile-nav-toggle').getAttribute('aria-expanded')"),'false');
   const sequence=w===390&&h===844&&theme==='dark'?pages:['chat','models','jobs'];
   for(const p of sequence){await evaluate("document.querySelector('#mobile-nav-toggle').click();document.querySelector('#nav button[data-page="+JSON.stringify(p)+"]').click();true");await until("document.querySelector('#shell').dataset.page==="+JSON.stringify(p));assert.equal(await evaluate("document.querySelector('#mobile-nav-toggle').getAttribute('aria-expanded')"),'false');assert.equal(await evaluate("document.querySelector('#nav [aria-current=page]').dataset.page"),p)}
   checks.push({w,h,theme,layout,visited:sequence.length});
  }
 }
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});await evaluate("go('image');true");await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell').dataset.page==='image'");assert.equal(await evaluate("document.querySelector('.mobile-nav-current').textContent"),'Изображения');
 console.log(JSON.stringify({passed:true,checks,restored:true}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}