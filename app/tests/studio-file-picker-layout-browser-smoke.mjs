import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-layout-smoke-')),profile=path.join(temp,'profile');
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



 const results=[],errors=[];ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.method==='Runtime.exceptionThrown')errors.push(x.params.exceptionDetails.text||'runtime')});
 await evaluate("(()=>{const original=window.fetch;window.fetch=(url,opts)=>{if(String(url)==='/v1/exchange')return Promise.resolve(new Response(JSON.stringify({input:[],output:[]}),{headers:{'Content-Type':'application/json'}}));if(String(url)==='/v1/file-library')return Promise.resolve(new Response(JSON.stringify({categories:['Архивы','Аудио','Видео','Документы','Другие','Изображения'].map(name=>({name,count:0})),files:[]}),{headers:{'Content-Type':'application/json'}}));return original(url,opts)};return true})()");
 for(const [w,h,mobile] of [[1440,900,false],[1024,740,false],[768,900,false],[390,844,true],[320,680,true]]){
   await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});
   await evaluate("void localFileBrowser({mode:'pick',accept:'image/*',limit:20971520});true");
   await until("document.querySelectorAll('.fb-folder-button').length>=10");
   await wait(300);
   const v=await evaluate("(()=>{const d=document.querySelector('.fb-dialog'),nav=d.querySelector('.fb-nav'),n=nav.getBoundingClientRect(),a=[...nav.querySelectorAll('.fb-folder-button')].map(e=>{const b=e.getBoundingClientRect(),s=e.querySelector('span'),r=s.getBoundingClientRect(),c=e.querySelector('small').getBoundingClientRect();return {text:s.textContent,w:r.width,h:r.height,row:b.height,inside:r.left>=b.left-1&&r.right<=c.left+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1,count:c.right<=b.right+1,x:b.x,y:b.y,bottom:b.bottom,vertical:r.height>38}});return {nav:n.width,overflow:nav.scrollWidth-nav.clientWidth,dialog:d.scrollWidth-d.clientWidth,labels:a,header:document.documentElement.scrollWidth-document.documentElement.clientWidth}})()");
      if(!mobile)assert.ok(v.overflow<=1&&v.dialog<=1&&v.labels.every(x=>x.w>=52&&x.inside&&x.count&&!x.vertical),JSON.stringify(v));
   else{const picker=await evaluate("(()=>{const s=document.querySelector('.fb-mobile-folders'),r=s.getBoundingClientRect();return {width:r.width,height:r.height,options:s.options.length,visible:getComputedStyle(s).display,hiddenRows:[...document.querySelectorAll('.fb-folder-button')].every(b=>getComputedStyle(b).display==='none')}})()");assert.ok(picker.width>=280&&picker.height>=44&&picker.options===11&&picker.visible!=='none'&&picker.hiddenRows&&v.dialog<=1,JSON.stringify(picker));await evaluate("(()=>{const s=document.querySelector('.fb-mobile-folders');s.value='out';s.dispatchEvent(new Event('change'));return true})()");await until("document.querySelector('.fb-crumb').textContent.includes('From Local Model')");v.mobilePicker=picker;}
   const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'picker-'+w+'.png'),Buffer.from(shot.data,'base64'));
   results.push({w,nav:v.nav,labels:v.labels.length,minTextWidth:mobile?null:Math.min(...v.labels.map(x=>x.w)),maxTextHeight:mobile?null:Math.max(...v.labels.map(x=>x.h)),mobilePicker:v.mobilePicker,overflow:v.overflow});
   await evaluate("document.querySelector('.fb-close').click();true");await until("!document.querySelector('.fb-dialog')");
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({results,errors,screenshots:temp},null,2));

}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}