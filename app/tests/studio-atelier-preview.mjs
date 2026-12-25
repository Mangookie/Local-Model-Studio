import {fileURLToPath as studioPath} from 'node:url';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-design-live-')),profile=path.join(temp,'profile');
const pub=path.join(root,'app/public'),allowed=new Set(await fs.readdir(pub));
const catalog=JSON.parse(await fs.readFile(path.join(root,'app/catalog.json'),'utf8')).map(m=>({...m,installed:true,available:true,validation:{state:'passed'},resource:m.kind==='chat'?{available:true,requiredGiB:4.2,freeGiB:8.1}:undefined}));
const fixtureProject={id:'fixture-project',name:'Демо-проект',location:'Projects/Workspaces/Демо-проект',updated:'2026-12-23T12:00:00Z',section:'Рабочие'};
const mockApi=p=>{
 if(p==='/v1/models')return {data:catalog};
 if(p==='/v1/system/status')return {running:false,queue:0,gpu:{name:'GPU · preview',used:800,total:3072,load:7,temp:42},ram:{used:7*1024**3,total:16*1024**3},models:catalog.length,total:catalog.length};
 if(p==='/v1/projects')return {projects:[fixtureProject],binarySupported:true};
 if(p==='/v1/projects/files')return {files:[{path:'README.md',size:1200,modified:'2026-12-23T12:00:00Z'}],folders:[],project:fixtureProject};
 if(p==='/v1/projects/folders')return {folders:[],root:'Projects/Workspaces'};
 if(p==='/v1/projects/trash')return {projects:[]};
 if(p==='/v1/file-library')return {categories:[{name:'Работа',count:1}],files:[{name:'reference.md',category:'Работа',size:2400,modified:'2026-12-23T12:00:00Z'}]};
 if(p==='/v1/exchange')return {input:[],output:[]};
 if(p==='/v1/jobs')return [];
 if(p==='/v1/guide')return {text:'# Руководство\n\n## Начало\nЛокальные модели и файлы.\n\n## Проекты\nВыберите проект и задайте вопрос.'};
 if(p==='/v1/hooks')return {hooks:[]};
 return {};
};
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8'};
const server=http.createServer(async(req,res)=>{
 try{
  const p=new URL(req.url,'http://127.0.0.1').pathname;if(req.method!=='GET'){res.writeHead(405);res.end();return}
  if(p.startsWith('/v1/')){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(mockApi(p)));return}
  const name=p==='/'?'index.html':p.slice(1);if(!allowed.has(name)){res.writeHead(404);res.end();return}
  res.writeHead(200,{'content-type':mime[path.extname(name)]||'application/octet-stream','cache-control':'no-store'});res.end(await fs.readFile(path.join(pub,name)));
 }catch{res.writeHead(500);res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const mockBase='http://127.0.0.1:'+server.address().port+'/';
let child,ws;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(250)}throw Error('UI timeout: '+expression)}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--renderer-process-limit=1','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:mockBase});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 await evaluate("document.documentElement.classList.remove('light');document.documentElement.dataset.resolvedTheme='dark';true");await wait(280);const loginShot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'1440-login.png'),Buffer.from(loginShot.data,'base64'));
 const key='fixture-key-not-real';
 await evaluate("sessionStorage.setItem('localAIKey',"+JSON.stringify(key)+");true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");
 const styles=await evaluate("Array.from(document.styleSheets).map(s=>s.href||'').filter(h=>h.includes('studio-design.css')||h.includes('studio-startup.css'))");
 assert.equal(styles.length,2,'design and entry css served');
 const pageIDs=await evaluate("Array.from(document.querySelectorAll('#nav button[data-page]')).map(b=>b.dataset.page)");
 assert.equal(pageIDs.length,21);
 const issues=[],measurements=[],errors=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text||'runtime exception')});
 for(const base of [{width:1440,height:900,mobile:false},{width:390,height:844,mobile:true}]) for(const mode of [base.mobile?'light':'dark']){
  const screen={...base,mode};
  await send('Emulation.setDeviceMetricsOverride',{width:screen.width,height:screen.height,deviceScaleFactor:1,mobile:screen.mobile});
  await send('Emulation.setTouchEmulationEnabled',{enabled:screen.mobile,maxTouchPoints:screen.mobile?5:1});
  await evaluate("document.documentElement.classList.toggle('light',"+String(screen.mode==='light')+");document.documentElement.dataset.resolvedTheme="+JSON.stringify(screen.mode)+";true");
  for(const page of pageIDs){
   await evaluate("go("+JSON.stringify(page)+");true");
   await until("document.querySelector('#page-title').textContent.trim().length>0&&document.querySelector('#workspace').children.length>0");
   await wait(125);
   if((screen.width===1440&&screen.mode==='dark')||(screen.width===390&&screen.mode==='light')){
    await wait(400);
    const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,screen.width+'-'+page+'.png'),Buffer.from(shot.data,'base64'));
   }
   const v=await evaluate("({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,title:document.querySelector('#page-title').textContent,workspace:document.querySelector('#workspace').getBoundingClientRect().width,secret:document.querySelector('#secret-panel-button').getBoundingClientRect().width})");
   measurements.push({screen:screen.width,theme:screen.mode,page,overflow:v.scroll-v.width});
   if(v.scroll>v.width+3||v.workspace<=0||(page==='home'?v.secret<32:v.secret!==0))issues.push({screen:screen.width,theme:screen.mode,page,width:v.width,scroll:v.scroll,workspace:v.workspace,secret:v.secret});
  }
  await evaluate("go('home');true");await wait(250);
 await evaluate("go('chat');true");await wait(120);
await evaluate("document.querySelector('.chat-model-trigger').click();true");await until("document.querySelector('.chat-model-dialog[open]')");await wait(400);
const ms=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,screen.width+'-model-dialog.png'),Buffer.from(ms.data,'base64'));await evaluate("document.querySelector('.chat-model-dialog[open]').close();true");
await evaluate("document.querySelector('#secret-panel-button').click();true");await until("document.querySelector('.secret-vault-dialog[open]')");await wait(400);
const ss=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,screen.width+'-secret-dialog.png'),Buffer.from(ss.data,'base64'));await evaluate("document.querySelector('.secret-vault-dialog[open]').close();true");
  
 }
 await evaluate("go('chat');true");
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell').dataset.page==='chat'");
 assert.ok(await evaluate("document.querySelector('#login').classList.contains('hidden')"));
 console.log(JSON.stringify({views:measurements.length,pages:pageIDs.length,issues,errors,screenshots:temp}));
 assert.equal(errors.length,0);assert.equal(issues.length,0);

}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}