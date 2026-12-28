import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
await fs.mkdir(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224'),{recursive:true});
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-chart-responsive-smoke-')),profile=path.join(temp,'profile');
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


 await evaluate("go('chat');true");await until("!!document.querySelector('.conversation-log')");
 const specs=[{type:'function',title:'Функция',series:[{name:'f(x)',expression:'a*x^2+b'}],parameters:[{name:'a',min:-2,max:2,value:1,step:.05},{name:'b',min:-3,max:3,value:0,step:.1}],domain:[-5,5]},{type:'bar',title:'Сравнение',labels:['Январь','Февраль','Март','Апрель','Май','Июнь'],series:[{name:'A',values:[1,3,2,4,5,3]}]},{type:'line',title:'Динамика',labels:['Январь','Февраль','Март','Апрель'],series:[{name:'A',values:[1,4,2,5]}]},{type:'pie',title:'Доли',labels:['A','B','C'],series:[{name:'Всего',values:[2,3,5]}]},{type:'scatter',title:'Точки',series:[{name:'A',points:[[0,1],[1,3],[2,2],[3,4]]}]},{type:'histogram',title:'Диапазоны',labels:['0–2','2–4','4–6','6–8'],series:[{name:'A',values:[1,4,3,1]}]}];
 await evaluate("(()=>{const log=document.querySelector('.conversation-log');log.replaceChildren();let msg=document.createElement('article');msg.className='conversation-message assistant';let body=document.createElement('div');body.className='message-body';for(const spec of "+JSON.stringify(specs)+")body.append(StudioCharts.render(spec));msg.append(body);log.append(msg);return true})()");
 const checks=[];
 for(const [w,h,mobile] of [[1440,900,false],[768,900,true],[390,844,true],[320,680,true],[1440,900,false]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await wait(450);
  const layout=await evaluate("(()=>{const cards=[...document.querySelectorAll('.studio-chart')];return {w:innerWidth,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,plots:cards.map(c=>{const p=c.querySelector('.chart-plot'),v=p.querySelector('svg'),r=v.getBoundingClientRect(),box=v.viewBox.baseVal,labels=[...v.querySelectorAll('text')],scale=r.width/box.width;return {title:c.querySelector('h3').textContent,client:r.width,height:r.height,viewWidth:box.width,minFont:Math.min(...labels.map(x=>parseFloat(getComputedStyle(x).fontSize)*scale)),invalid:[...v.querySelectorAll('path')].some(x=>/NaN|Infinity/.test(x.getAttribute('d')||'')),bounded:r.width<=p.getBoundingClientRect().width+1}})}})()");
  assert.ok(layout.overflow<=1&&layout.plots.length===specs.length&&layout.plots.every(p=>p.client>150&&p.height>=190&&p.minFont>=9.5&&!p.invalid&&p.bounded&&Math.abs(Math.max(260,Math.min(760,Math.round(p.client)))-p.viewWidth)<=30),JSON.stringify(layout));checks.push(layout);
 }
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});await wait(200);await evaluate("document.querySelector('.studio-chart').scrollIntoView({block:'start',behavior:'instant'});true");const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(root,'data','qa','STUDIO-AUDIT-EVIDENCE-20261224','iteration4-responsive-graph.png'),Buffer.from(shot.data,'base64'));
 await evaluate("go('home');true");await wait(300);assert.equal(await evaluate("document.querySelectorAll('.chart-plot').length"),0);console.log(JSON.stringify({passed:true,types:specs.length,views:checks.length,checks}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}