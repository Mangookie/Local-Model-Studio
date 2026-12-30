// Real Projects UI, synthetic local server and isolated Chrome profile. No user data.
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
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-project-panel-height-')),profile=path.join(temp,'profile');
const {server,base,setProjects,getProjectIndexCalls,setProjectIndexDelay,setProjectFiles}=await startFixture(root,{testProjectSearch:true});
setProjects([{id:'fixture-height',name:'Mathematics · fixture',origin:{id:'host',name:'Studio host',kind:'desktop'}}]);
let child,ws,sequence=0,checks=0;const pending=new Map();
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(150)}throw Error('UI timeout: '+expression)}
function check(value,label){assert.ok(value,label);checks++}
const geometry=()=>evaluate(`(()=>{const g=document.querySelector('.px-grid'),a=g.querySelector('aside.px-panel'),b=g.querySelector('article.px-panel'),r=[a,b].map(e=>{const x=e.getBoundingClientRect();return {top:x.top,bottom:x.bottom,left:x.left,right:x.right,height:x.height}});return {r,asidePosition:getComputedStyle(a).position,asideOverflow:getComputedStyle(a).overflowY,projectListOverflow:getComputedStyle(a.querySelector('.px-project-list')).overflowY,viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth}})()`);
async function sameHeight(label){await wait(400);const x=await geometry(),[a,b]=x.r;check(Math.abs(a.top-b.top)<=1&&Math.abs(a.bottom-b.bottom)<=1&&Math.abs(a.height-b.height)<=1,label+': '+JSON.stringify(x));check(x.asidePosition==='static'&&x.asideOverflow==='visible'&&x.projectListOverflow==='auto','scope/scroll: '+JSON.stringify(x));return x}
async function image(filename){await fs.writeFile(path.join(temp,filename),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'))}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");
 await evaluate("go('projects');true");await until("document.querySelector('.px-grid .px-detail-header')&&document.querySelector('.px-project-item[aria-current=true]')");
 await evaluate("document.querySelector('.px-grid').scrollIntoView({block:'start'});true");
 const initial=await sameHeight('initial');await image('desktop-normal.png');await evaluate('document.querySelector(\'.px-hero\').scrollIntoView({block:\'start\'});true');await wait(300);await image('desktop-header.png');await evaluate('document.querySelector(\'.px-grid\').scrollIntoView({block:\'start\'});true');
 check(await evaluate("!document.querySelector('.px-project-more,.px-trash')&&!document.querySelector('.px-group-label')&&document.querySelector('.px-context-section')&&document.querySelector('.px-top-controls .px-device-filter')&&document.querySelector('.px-note').nextElementSibling.classList.contains('px-semantic')"),'new project layout');
 await evaluate("(()=>{const b=document.querySelector('.px-project-item');b.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:240,clientY:405}));return true})()");
 await until("document.querySelector('.px-project-context-menu')");check(await evaluate("document.querySelector('.px-project-context-menu').textContent.includes('Удалить из библиотеки')&&document.querySelector('.px-project-context-menu').textContent.includes('Удалить с компьютера')"),'two separate actions');await wait(250);await image('context-menu.png');
 await evaluate("document.querySelector('.px-project-context-menu button').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));true");check(await evaluate("!document.querySelector('.px-project-context-menu')"),'escape closes');
 await evaluate("document.querySelectorAll('.px-create-mode')[1].click();true");await until("[...document.querySelectorAll('.px-link-box select option')].some(o=>o.value==='Fixture existing')");check(await evaluate("document.querySelector('.px-new-form .px-primary').hidden&&!document.querySelector('.px-link-box').hidden"),'link mode');await evaluate("document.querySelectorAll('.px-create-mode')[0].click();true");

 await evaluate("document.querySelector('.px-tree-folder[aria-label=\x22Папка src\x22]').click();true");check(await evaluate("document.querySelector('.px-destination-path').textContent.includes('src')&&!!document.querySelector('.px-tree-empty')"),'empty folder explicitly opens and becomes destination');
 await evaluate("(()=>{const form=document.querySelector('.px-new-entry');form.querySelector('input').value='nested';[...form.querySelectorAll('button')].find(x=>x.textContent.includes('Создать папку')).click();return true})()");
 await until("document.querySelector('.px-tree-folder[aria-label=\x22Папка src/nested\x22]')");check(await evaluate("document.querySelector('.px-destination-path').textContent.includes('nested')"),'nested folder created and selected');
 const requests=getProjectIndexCalls();await evaluate("go('home');go('projects');true");check(await evaluate("document.querySelector('.px-memory-ready .px-tree-folder[aria-label=\x22Папка src/nested\x22]')&&document.querySelector('.px-destination-path').textContent.includes('nested')"),'warm cache renders immediately with destination');check(getProjectIndexCalls()===requests,'warm navigation makes no index request');
 setProjectIndexDelay(950);setProjectFiles([{path:'demo.md',size:24},{path:'src/fresh.md',size:40}]);await evaluate("document.querySelector('[aria-label=\x22Обновить файлы с ПК\x22]').click();true");check(await evaluate("document.querySelector('.px-tree-folder[aria-label=\x22Папка src/nested\x22]')&&document.querySelector('.px-detail-header')"),'while refreshing existing tree remains mounted');await until("document.querySelector('.px-file-body strong')&&[...document.querySelectorAll('.px-file-body strong')].some(n=>n.textContent==='fresh.md')");check(await evaluate("document.querySelector('.px-destination-path').textContent.includes('nested')"),'background refresh preserves folder destination');setProjectIndexDelay(0);
 await evaluate("document.querySelector('.px-file-manage-head button').click();true");await evaluate("document.querySelector('[aria-label=\x22Выбрать для операции: src/nested\x22]').click();true");check(await evaluate("document.querySelector('.px-file-manage-actions').textContent.includes('Выбрано: 1')&&!document.querySelector('.px-file-manage-actions .px-danger').disabled"),'separate folder selection enables actions');await evaluate("document.querySelector('.px-file-manage').scrollIntoView({block:'start'});true");await wait(250);await image('file-selection.png');await evaluate("document.querySelector('.px-file-manage-head button').click();true");
 const insert=(panel,height)=>evaluate(`(()=>{const d=document.createElement('div');d.className='fixture-height-padding';d.style.height='${height}px';document.querySelector('.px-grid>${panel}').append(d);return true})()`);
 const clear=()=>evaluate("document.querySelectorAll('.fixture-height-padding').forEach(e=>e.remove());true");
 await insert('aside',1900);const left=await sameHeight('library grows');check(left.r[0].height>initial.r[0].height+500,'library growth');await clear();
 await insert('article',2000);const right=await sameHeight('detail grows');check(right.r[1].height>initial.r[1].height+500,'detail growth');await clear();
 await evaluate("document.querySelectorAll('.px-create-mode')[1].click();document.querySelector('.px-semantic').open=true;true");await sameHeight('expanded actual controls');await image('desktop-expanded.png');
 await evaluate("document.querySelectorAll('.px-create-mode')[0].click();document.querySelector('.px-semantic').open=false;true");await sameHeight('collapsed controls');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});await wait(450);
 const mobile=await geometry(),[a,b]=mobile.r;check(b.top>=a.bottom+2&&Math.abs(a.left-b.left)<=1&&Math.abs(a.right-b.right)<=1,'mobile stacked: '+JSON.stringify(mobile));check(Math.abs(a.height-b.height)>5,'mobile cards retain natural heights: '+JSON.stringify(mobile));check(mobile.scrollWidth<=mobile.viewport+1,'mobile overflow: '+JSON.stringify(mobile));await image('mobile.png');await evaluate("document.querySelector('.px-hero').scrollIntoView({block:'start'});document.documentElement.classList.add('light');true");await wait(300);await image('mobile-header-light.png');check(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'light/mobile overflow');await evaluate("document.documentElement.classList.remove('light');true");
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});await evaluate("go('chat');true");await until("document.querySelector('.chat-project-search')");await evaluate("document.querySelector('.chat-project-search').click();true");await until("document.querySelector('.chat-project-semantic-dialog[open] select')?.value==='fixture-height'");
 await evaluate("(()=>{const d=document.querySelector('.chat-project-semantic-dialog'),f=d.querySelector('.px-semantic-form');f.querySelector('input').value='fixture query';f.requestSubmit();return true})()");await until("document.querySelector('.chat-project-semantic-dialog .px-semantic-match')?.textContent.includes('Synthetic semantic match')");await evaluate("document.querySelector('.chat-project-semantic-dialog .px-semantic-match').click();true");check(await evaluate("document.querySelector('.px-chat-search-result').textContent.includes('Synthetic semantic match')"),'semantic result in chat');await wait(300);await image('chat-semantic.png');
 await evaluate("document.querySelector('.chat-project-semantic-dialog').close();true");check(await evaluate("!document.querySelector('.chat-project-semantic-dialog[open]')"),'close semantic dialog');
 console.log(JSON.stringify({passed:true,checks,initial,left,right,mobile,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
