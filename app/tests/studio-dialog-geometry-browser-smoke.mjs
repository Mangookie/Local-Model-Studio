import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-layout-smoke-')),profile=path.join(temp,'profile');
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
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:'http://127.0.0.1:8787/'});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 const key=(await fs.readFile(path.join(root,'data','access-token.txt'),'utf8')).trim();
 await evaluate("sessionStorage.setItem('localAIKey',"+JSON.stringify(key)+");true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");

 const findings=[];
 for(const screen of [{w:1440,h:900,mobile:false},{w:390,h:844,mobile:true},{w:320,h:680,mobile:true},{w:844,h:390,mobile:true}]){
   await send('Emulation.setDeviceMetricsOverride',{width:screen.w,height:screen.h,deviceScaleFactor:1,mobile:screen.mobile});
   await evaluate("document.querySelector('#secret-panel-button').click();true");
   await until("document.querySelector('dialog.secret-vault-dialog')?.open");
   await wait(350);
   const get="(()=>{const d=document.querySelector('dialog.secret-vault-dialog'),r=d.getBoundingClientRect(),last=[...d.children].filter(x=>getComputedStyle(x).display!=='none').at(-1).getBoundingClientRect();return {width:r.width,height:r.height,emptyBottom:Math.round(r.bottom-last.bottom),content:d.scrollHeight,visible:d.clientHeight,form:!d.querySelector('.secret-vault-form')?.classList.contains('hidden')}})()";
   const initial=await evaluate(get);
   assert.ok(initial.height<screen.h-8,JSON.stringify(initial));
   assert.ok(initial.emptyBottom<60,JSON.stringify(initial));
   await evaluate("document.querySelector('.secret-vault-option').click();true");
   await wait(350);
   const open=await evaluate(get);
   assert.ok(open.height<=screen.h-8&&open.width<=screen.w-8,JSON.stringify(open));
   // Short landscape is permitted to scroll; only empty space is forbidden.
   assert.ok(open.emptyBottom<60&&open.form,JSON.stringify(open));
   if(screen.w===1440)assert.ok(open.height<550,JSON.stringify(open));
   const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'dialog-'+screen.w+'.png'),Buffer.from(shot.data,'base64'));
   assert.equal(await evaluate("document.querySelector('.secret-pin-input').value"),'');
   await evaluate("document.querySelector('dialog.secret-vault-dialog').close();true");
   findings.push({screen,initial,open});
 }
 console.log(JSON.stringify({findings,screenshots:temp},null,2));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}