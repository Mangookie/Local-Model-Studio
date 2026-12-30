// Screenshots of actual Chrome extension management in a disposable profile.
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import {setTimeout as wait} from 'node:timers/promises';import assert from 'node:assert/strict';
const output=path.resolve(process.argv[2]||'');if(!process.argv[2]||!(await fs.stat(output)).isDirectory())throw Error('Provide output directory');
const root=await fs.realpath(os.tmpdir()),base=await fs.mkdtemp(path.join(root,'companion-install-guide-'));
const chrome=process.env.STUDIO_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
try{for(const lang of ['en','ru']){
 const profile=path.join(base,lang),child=spawn(chrome,['--headless=new','--disable-gpu','--disable-background-networking','--disable-component-update','--no-first-run','--no-default-browser-check','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'--lang='+lang,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
 let ws;try{
 let port;for(let i=0;i<100;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(100)}assert.ok(port);
 const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 const pending=new Map();let seq=0;ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{let id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
 const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value};
 const until=async expression=>{for(let i=0;i<120;i++){if(await ev('Boolean('+expression+')'))return;await wait(100)}throw Error('Timed out: '+expression)};
 const screenshot=async(name)=>{await wait(450);const b=Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64');assert.equal(b.readUInt32BE(16),1280);assert.equal(b.readUInt32BE(20),800);await fs.writeFile(path.join(output,name),b);console.log(name,b.length)};
 await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:'chrome://extensions/'});const toolbar="document.querySelector('extensions-manager')?.shadowRoot?.querySelector('extensions-toolbar')?.shadowRoot";
 await until(toolbar+"?.querySelector('#devMode')");await screenshot('guide-chrome-developer-'+lang+'.png');
 const toggle=toolbar+".querySelector('#devMode')";await ev(toggle+'.click();true');await until(toolbar+"?.querySelector('#loadUnpacked')&&"+toolbar+".querySelector('#loadUnpacked').getBoundingClientRect().width>0");await screenshot('guide-chrome-load-'+lang+'.png');
 console.log('Chrome language',lang,await ev('document.documentElement.lang'));
 }finally{if(ws?.readyState===WebSocket.OPEN){try{ws.send(JSON.stringify({id:999,method:'Browser.close'}));await wait(350);ws.close()}catch{}}if(child.exitCode===null){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),wait(2000)])}}
}}finally{const real=await fs.realpath(base);assert.equal(path.dirname(real),root);assert.match(path.basename(real),/^companion-install-guide-/);await fs.rm(real,{recursive:true,force:true,maxRetries:3})}