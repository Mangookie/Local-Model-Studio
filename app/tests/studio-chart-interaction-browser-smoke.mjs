import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-chart-interaction-smoke-')),profile=path.join(temp,'profile');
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
 const specs=[{type:'function',title:'Функции',series:[{name:'f(x)',expression:'a*x^2-1'},{name:'g(x)',expression:'x-1'}],parameters:[{name:'a',min:0,max:2,value:1,step:.05}],domain:[-3,3]},{type:'bar',title:'Данные',labels:['A','B'],series:[{values:[1,3]}]},{type:'line',title:'Линия',labels:['A','B'],series:[{values:[1,3]}]},{type:'pie',title:'Доли',labels:['A','B'],series:[{values:[1,3]}]},{type:'scatter',title:'Точки',series:[{points:[[0,1],[1,2],[2,4]]}]},{type:'histogram',title:'Диапазоны',labels:['0–2','2–4'],series:[{values:[1,3]}]}];
 await evaluate("(()=>{const log=document.querySelector('.conversation-log');log.replaceChildren();let msg=document.createElement('article');msg.className='conversation-message assistant';let body=document.createElement('div');body.className='message-body';for(const spec of "+JSON.stringify(specs)+")body.append(StudioCharts.render(spec));msg.append(body);log.append(msg);return true})()");
 await until("document.querySelector('.chart-feature')");await wait(600);
 assert.equal(await evaluate("document.querySelectorAll('input[aria-label^=Масштаб]').length"),0);
 let marks=await evaluate("[...document.querySelectorAll('.chart-feature')].map(e=>({x:Number(e.dataset.x),y:Number(e.dataset.y),label:e.getAttribute('aria-label')}))");
 assert.ok(marks.some(m=>Math.abs(m.x-1)<1e-6&&Math.abs(m.y)<1e-6&&m.label.includes('Пересечение')),JSON.stringify(marks));
 assert.ok(marks.some(m=>Math.abs(m.x)<1e-6&&Math.abs(m.y+1)<1e-6&&m.label.includes('Пересечение')));
 assert.ok(marks.some(m=>Math.abs(m.x+1)<1e-6&&m.label.includes('Корень')));
 await evaluate("(()=>{const m=document.querySelector('.chart-feature'),r=m.getBoundingClientRect(),p=document.querySelector('.chart-navigation');p.dispatchEvent(new PointerEvent('pointermove',{clientX:r.left+r.width/2,clientY:r.top+r.height/2,pointerId:100,pointerType:'mouse'}));return true})()");
 assert.match(await evaluate("document.querySelector('.chart-tip').textContent"),/Корень|Пересечение/);
 const pathExpr="document.querySelector('.chart-navigation path').getAttribute('d')";
 const first=await evaluate(pathExpr);
 await evaluate("(()=>{const p=document.querySelector('.chart-navigation'),r=p.getBoundingClientRect();p.dispatchEvent(new WheelEvent('wheel',{clientX:r.left+r.width*.5,clientY:r.top+r.height*.5,deltaY:-160,cancelable:true,bubbles:true}));return true})()");
 await wait(180);assert.notEqual(await evaluate(pathExpr),first);
 const zoomed=await evaluate(pathExpr);
 await evaluate("(()=>{const p=document.querySelector('.chart-navigation'),r=p.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;for(const [type,dx,dy] of [['pointerdown',0,0],['pointermove',60,20],['pointerup',60,20]])p.dispatchEvent(new PointerEvent(type,{clientX:x+dx,clientY:y+dy,pointerId:9,pointerType:'mouse',button:0,bubbles:true}));return true})()");
 await wait(150);assert.notEqual(await evaluate(pathExpr),zoomed);
 const panned=await evaluate(pathExpr);
 await evaluate("(()=>{const p=document.querySelector('.chart-navigation'),r=p.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;for(const [type,id,dx] of [['pointerdown',11,-30],['pointerdown',12,30],['pointermove',11,-80],['pointermove',12,80],['pointerup',11,-80],['pointerup',12,80]])p.dispatchEvent(new PointerEvent(type,{clientX:x+dx,clientY:y,pointerId:id,pointerType:'touch',bubbles:true}));return true})()");await wait(160);assert.notEqual(await evaluate(pathExpr),panned);
 await evaluate("Array.from(document.querySelectorAll('.studio-chart button')).find(e=>e.textContent==='Сброс вида').click();true");await wait(150);assert.ok(await evaluate(pathExpr)===first,'reset returns original viewport');
 const edit=await evaluate("(()=>{const i=document.querySelector('.chart-equation-input');i.value='y = x² - 4';i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return i.value})()");assert.equal(edit,'x^2-4');
 marks=await evaluate("[...document.querySelectorAll('.chart-feature')].map(e=>Number(e.dataset.x))");assert.ok(marks.some(n=>Math.abs(n-2)<1e-6)&&marks.some(n=>Math.abs(n+2)<1e-6));
 const edited=await evaluate(pathExpr);
 await evaluate("(()=>{const i=document.querySelector('.chart-equation-input');i.value='alert(1)';i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return true})()");assert.equal(await evaluate("document.querySelector('.chart-equation-input').getAttribute('aria-invalid')"),'true');assert.ok(await evaluate(pathExpr)===edited,'bad formula retains plotted equation');
 await evaluate("Array.from(document.querySelectorAll('.chart-equations button')).find(e=>e.textContent==='+ Функция').click();true");assert.equal(await evaluate("document.querySelectorAll('.chart-equation-input').length"),3);
 await evaluate("document.querySelector('[aria-label=\"Удалить формулу 3\"]').click();true");assert.equal(await evaluate("document.querySelectorAll('.chart-equation-input').length"),2);
 const checks=[];for(const [w,h,mobile] of [[1440,900,false],[768,900,true],[390,844,true],[320,680,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await wait(360);
  const a=await evaluate("(()=>{const c=document.querySelector('.studio-chart'),r=c.getBoundingClientRect(),p=c.querySelector('.chart-plot'),v=p.querySelector('svg'),x=v.getBoundingClientRect(),bad=[...c.querySelectorAll('path')].some(z=>/NaN|Infinity/.test(z.getAttribute('d')||''));return {w:innerWidth,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,card:r.width,plot:x.width,bad}})()");
  assert.ok(a.overflow<=1&&a.plot>150&&!a.bad,JSON.stringify(a));const all=await evaluate("[...document.querySelectorAll('.studio-chart .chart-plot svg')].map(v=>({width:v.getBoundingClientRect().width,invalid:[...v.querySelectorAll('path')].some(z=>/NaN|Infinity/.test(z.getAttribute('d')||''))}))");assert.equal(all.length,6);assert.ok(all.every(x=>x.width>150&&!x.invalid),JSON.stringify(all));checks.push(a);
 }
 await evaluate("document.querySelector('.studio-chart').scrollIntoView({block:'start',behavior:'instant'});true");const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'graph-mobile.png'),Buffer.from(shot.data,'base64'));
 await evaluate("go('home');true");await wait(200);assert.equal(await evaluate("document.querySelectorAll('.chart-plot').length"),0);console.log(JSON.stringify({passed:true,rootIntersection:true,hover:true,wheel:true,pan:true,pinch:true,sixChartTypes:true,formulaEdit:true,invalidRetainsGraph:true,customSeries:true,layouts:checks,screenshot:path.join(temp,'graph-mobile.png')}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}