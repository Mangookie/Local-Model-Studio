import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-design-live-')),profile=path.join(temp,'profile');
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
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:'http://127.0.0.1:8787/'});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 const key=(await fs.readFile(path.join(root,'data','access-token.txt'),'utf8')).trim();
 await evaluate("sessionStorage.setItem('localAIKey',"+JSON.stringify(key)+");true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");
 const styles=await evaluate("Array.from(document.styleSheets).map(s=>s.href||'').filter(h=>h.includes('studio-design.css')||h.includes('studio-startup.css'))");
 assert.equal(styles.length,2,'design and entry css served');
 const allPageIDs=await evaluate("Array.from(document.querySelectorAll('#nav button[data-page]')).map(b=>b.dataset.page)");
 assert.equal(allPageIDs.length,21);const pageIDs=process.argv.includes('--emblems')?allPageIDs.filter(p=>['projects','hooks','files'].includes(p)):allPageIDs;
 await evaluate("(()=>{const original=window.fetch;window.fetch=async (u,o={})=>{const p=String(u);if(p==='/v1/projects')return new Response(JSON.stringify({projects:[],binarySupported:true}),{status:200,headers:{'Content-Type':'application/json'}});if(p==='/v1/file-library')return new Response(JSON.stringify({categories:[{name:'',count:0}],files:[]}),{status:200,headers:{'Content-Type':'application/json'}});if(p==='/v1/exchange')return new Response(JSON.stringify({input:[],output:[]}),{status:200,headers:{'Content-Type':'application/json'}});return original(u,o)};return true})()");
 const issues=[],measurements=[],errors=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text||'runtime exception')});
 for(const base of [{width:1440,height:900,mobile:false},{width:768,height:1024,mobile:true},{width:390,height:844,mobile:true},{width:320,height:680,mobile:true},{width:844,height:390,mobile:true}]) for(const mode of ['dark','light']){
  const screen={...base,mode};
  await send('Emulation.setDeviceMetricsOverride',{width:screen.width,height:screen.height,deviceScaleFactor:1,mobile:screen.mobile});
  await send('Emulation.setTouchEmulationEnabled',{enabled:screen.mobile,maxTouchPoints:screen.mobile?5:1});
  await evaluate("document.documentElement.classList.toggle('light',"+String(screen.mode==='light')+");document.documentElement.dataset.resolvedTheme="+JSON.stringify(screen.mode)+";true");
  for(const page of pageIDs){
   await evaluate("go("+JSON.stringify(page)+");true");
   await until("document.querySelector('#page-title').textContent.trim().length>0&&document.querySelector('#workspace').children.length>0");
   await wait(125);
   if((screen.width===1440&&screen.mode==='dark')||(screen.width===390&&screen.mode==='light')){
    await wait(230);
    const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,screen.width+'-'+page+'.png'),Buffer.from(shot.data,'base64'));
   }
   const v=await evaluate("({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,title:document.querySelector('#page-title').textContent,workspace:document.querySelector('#workspace').getBoundingClientRect().width,secret:document.querySelector('#secret-panel-button').getBoundingClientRect().width})");
   measurements.push({screen:screen.width,theme:screen.mode,page,overflow:v.scroll-v.width});
   if(screen.width>650&&page==='projects'){const fits=await evaluate("(()=>{const e=document.querySelector('.px-deco'),i=e?.querySelector('svg');if(!i)return false;const a=e.getBoundingClientRect(),b=i.getBoundingClientRect();return b.width>15&&b.top>=a.top&&b.bottom<=a.bottom&&b.left>=a.left&&b.right<=a.right})()");if(!fits)issues.push({screen:screen.width,page,problem:'project icon clipped'});}
   if(screen.width<=650&&['projects','hooks','files'].includes(page)){const d=await evaluate("Array.from(document.querySelectorAll('.px-deco,.lh-orbit,.fv-hero-mark')).every(e=>getComputedStyle(e).display==='none')");if(!d)issues.push({screen:screen.width,page,problem:'decorative emblem overlaps mobile copy'});}
   if(v.scroll>v.width+3||v.workspace<=0||(page==='home'?v.secret<32:v.secret!==0))issues.push({screen:screen.width,theme:screen.mode,page,width:v.width,scroll:v.scroll,workspace:v.workspace,secret:v.secret});
  }
  await evaluate("go('home');true");await wait(250);
  
 }
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});await evaluate("go('chat');true");
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell').dataset.page==='chat'");
 assert.ok(await evaluate("document.querySelector('#login').classList.contains('hidden')"));
 console.log(JSON.stringify({views:measurements.length,pages:pageIDs.length,issues,errors,screenshots:temp}));
 assert.equal(errors.length,0);assert.equal(issues.length,0);

}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}