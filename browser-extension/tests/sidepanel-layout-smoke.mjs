// Real Companion markup and CSS, entirely synthetic content, no extension API or user data.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer} from 'node:http';
const root=fileURLToPath(new URL('../',import.meta.url));
const chrome=process.env.STUDIO_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-sidepanel-layout-')),profile=path.join(temp,'profile');
const fixture=`
const $=id=>document.getElementById(id);
window.fixtureMode=location.search==='?mode=settings'?'settings':'dialog';
$('dialog-panel').hidden=fixtureMode!=='dialog';$('settings-panel').hidden=fixtureMode!=='settings';
$('memory-count').textContent='24 сообщения · 3 архива';
for(const label of ['Автоматически (по задаче)','Qwen 3.5 · 9B','Synthetic model with very long descriptive name'])$('model').append(new Option(label,label));
$('context-messages').value=24;$('archive-after').value=60;$('reasoning').checked=true;$('auto-archive').checked=true;
for(let i=0;i<8;i++){const e=document.createElement('div');e.className='entry '+(i%2?'assistant':'user');e.textContent=i%2?'Это пример ответа агента, сохранённый в общей истории Studio. Он может быть достаточно длинным, чтобы проверить перенос строк.':'Помоги разобрать пример и объясни это простыми словами.';$('history').append(e)}
$('draft').value='Уточни, пожалуйста, последний пункт.';$('pending').textContent='Локальная задача выполняется…';$('status').textContent='Текстовый запрос добавлен к диалогу.';$('cancel').hidden=false;
if(fixtureMode==='settings'){$('settings-status-host').append($('status'));$('status').textContent='Настройки сохранены.'}
document.documentElement.dataset.fixture='ready';
`;
const server=createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://127.0.0.1').pathname;
 if(pathname==='/sidepanel.mjs'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});res.end(fixture);return}
 const name=pathname.slice(1);
 if(!['sidepanel.html','sidepanel.css','ui.css'].includes(name)){res.writeHead(404);res.end();return}
 try{res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html; charset=utf-8':'text/css; charset=utf-8','Cache-Control':'no-store'});res.end(await fs.readFile(path.join(root,name)))}catch{res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
let child,ws,sequence=0,checks=0;const pending=new Map(),reports=[],errors=[];
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
function check(value,label){assert.ok(value,label);checks++}
const shot=async(name)=>{const r=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,name+'.png'),Buffer.from(r.data,'base64'))};
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=420,700','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}else if(x.method==='Runtime.exceptionThrown')errors.push(x.params.exceptionDetails.text)});
 await send('Page.enable');await send('Runtime.enable');
 for(const [width,height] of [[320,600],[350,680],[420,700],[480,720],[600,800],[900,850]]){
  await send('Emulation.setDeviceMetricsOverride',{width,height,mobile:false,deviceScaleFactor:1});
  for(const theme of ['dark','light']){
   await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:theme},{name:'prefers-reduced-motion',value:'reduce'}]});
   for(const mode of ['dialog','settings']){
    await send('Page.navigate',{url:base+'/sidepanel.html'+(mode==='settings'?'?mode=settings':'')});
    await until("document.documentElement.dataset.fixture==='ready'");
    const metrics=await evaluate(`(()=>{const $=s=>document.querySelector(s),box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}},visible=e=>e&&e.getClientRects().length&&getComputedStyle(e).display!=='none',mode=window.fixtureMode;
    const screen={w:innerWidth,h:innerHeight},body={scroll:document.body.scrollWidth,client:document.body.clientWidth,scrollH:document.body.scrollHeight,clientH:document.body.clientHeight},outer=box($(mode==='settings'?'#settings-panel':'#dialog-panel'));
    const controls=[...document.querySelectorAll(mode==='settings'?'#settings-panel :is(button,input,select)':'#dialog-panel :is(button,textarea)')].filter(visible).map(e=>({id:e.id,box:box(e),label:e.getAttribute('aria-label')||e.textContent||e.labels?.[0]?.textContent}));
    const scroll=$(mode==='settings'?'.settings-body':'#history'),footer=$(mode==='settings'?'.settings-footer':'#compose'),r=box(footer),s=box(scroll);
    return {screen,body,outer,controls,footer:r,scroll:s,scrollH:scroll.scrollHeight,clientH:scroll.clientHeight,overflowStyle:getComputedStyle(scroll).overflowY,headerVisible:visible($('.companion-topbar')),modelVisible:visible($('#model')),historyVisible:visible($('#history')),saveVisible:visible($('.save-settings')),statusInside:!!$('#status')?.closest(mode==='settings'?'#settings-form':'#compose'),topButtons:[...document.querySelectorAll('.companion-topbar button')].filter(visible).map(e=>e.id),buttons:mode==='dialog'?[box($('#send')),box($('#cancel'))]:[],numbers:mode==='settings'?[box($('#context-messages')),box($('#archive-after'))]:[],switches:mode==='settings'?[...document.querySelectorAll('.settings-switches .settings-toggle')].map(box):[],theme:getComputedStyle(document.documentElement).colorScheme};})()`);
    const label=width+'x'+height+' '+theme+' '+mode;
    check(metrics.body.scroll<=metrics.body.client+1&&metrics.body.scrollH<=metrics.body.clientH+1,label+' body overflow '+JSON.stringify(metrics.body));
    check(metrics.footer.bottom<=height+1&&metrics.footer.y>=0&&metrics.scroll.bottom<=metrics.footer.y+2,label+' pinned footer + independent scroll '+JSON.stringify(metrics));
    check(metrics.scrollH>=metrics.clientH&&metrics.overflowStyle==='auto',label+' scroll only content');
    check(metrics.controls.every(c=>c.box.x>=-1&&c.box.right<=width+1&&c.label),label+' controls fit and are labelled');
    check(metrics.statusInside,label+' status belongs to its view');
    if(mode==='settings'){
      check(!metrics.headerVisible&&metrics.modelVisible&&!metrics.historyVisible&&metrics.saveVisible,label+' separate memory view, no chat header');
      check(Math.abs(metrics.numbers[0].h-metrics.numbers[1].h)<=1&&Math.abs(metrics.numbers[0].y-metrics.numbers[1].y)<=1&&Math.abs(metrics.switches[0].h-metrics.switches[1].h)<=1,label+' aligned paired numeric and switch controls');
      if(width>=350&&height>=680)check(metrics.scrollH<=metrics.clientH+1,label+' complete memory form fits without unnecessary scrolling');
    }else{
      check(metrics.headerVisible&&metrics.historyVisible&&!metrics.modelVisible&&metrics.topButtons.join(',')==='open-studio',label+' chat only Open Studio');
      check(Math.abs(metrics.buttons[0].h-metrics.buttons[1].h)<=1,label+' same-row action heights');
    }
    check(metrics.theme===theme,label+' theme');
    reports.push({label,footer:metrics.footer,scroll:metrics.scroll,scrollH:metrics.scrollH,clientH:metrics.clientH});
    if([320,420,600].includes(width))await shot(mode+'-'+width+'-'+theme);
   }
  }
 }
 check(errors.length===0,'no uncaught errors');
 console.log(JSON.stringify({passed:true,checks,views:reports.length,screenshots:temp,reports}));
}finally{
 server.closeAllConnections();await new Promise(r=>server.close(r));
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
