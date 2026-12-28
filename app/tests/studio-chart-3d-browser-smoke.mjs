import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const chrome=process.env.STUDIO_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-chart3d-test-')),profile=path.join(temp,'profile');
const html='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/studio-charts.css"><style>html{--panel:#302822;--panel-2:#362b24;--field:#211c19;--border:#5d4b40;--accent:#d2a183;--muted:#b9a496;--text:#f2e6d9}body{margin:8px;background:var(--field);color:var(--text);font:14px/1.5 system-ui,sans-serif}main{max-width:810px;margin:auto}button,input{box-sizing:border-box;background:var(--field);color:var(--text);border:1px solid var(--border);border-radius:8px}button{cursor:pointer}input{min-width:0}fieldset{box-sizing:border-box}</style><main id="stage"></main><script src="/studio-charts.js"></script><script>window.card=StudioChart3D.render({type:"surface3d",title:"Волна",expression:"sin(x)*cos(y)",xDomain:[-4,4],yDomain:[-4,4]});stage.append(card);</script>';
const server=createServer(async(req,res)=>{const file=new URL(req.url,'http://127.0.0.1').pathname;if(file==='/'){res.writeHead(200,{'content-type':'text/html;charset=utf-8'});res.end(html);return}if(!['/studio-charts.js','/studio-charts.css'].includes(file)){res.writeHead(404);res.end();return}res.writeHead(200,{'content-type':file.endsWith('.js')?'text/javascript;charset=utf-8':'text/css;charset=utf-8'});res.end(await fs.readFile(path.join(publicDir,file.slice(1))))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let child,ws,sequence=0,checks=0;const pending=new Map(),errors=[];
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
async function ev(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
function check(v,label){assert.ok(v,label);checks++}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-background-networking','--disable-extensions','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(150)}assert.ok(port);
 const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}else if(x.method==='Runtime.exceptionThrown')errors.push(x.params.exceptionDetails.text)});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 for(let i=0;i<80&&!await ev('!!window.card');i++)await wait(50);
 await wait(300);const initial=await ev("(()=>{const r=card.querySelector('canvas').getBoundingClientRect();return {size:r.width,view:card.getSurfaceView(),summary:card.getSurfaceSummary(),rect:[r.left,r.top,r.width,r.height],png:card.querySelector('canvas').toDataURL().length}})()");
 check(initial.size>300&&initial.summary.faces>500&&initial.png>10000,'initial rendered surface contains bounded mesh');
 const [left,top,w,h]=initial.rect,x=left+w*.55,y=top+h*.52;
 await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x+65,y:y+30,buttons:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x+65,y:y+30,button:'left',clickCount:1});await wait(150);
 check(await ev('card.getSurfaceView().yaw!==-.78'),'pointer rotation changes view');
 await send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:-120});await wait(150);check(await ev('card.getSurfaceView().zoom>1'),'wheel zoom');
 await ev("card.querySelector('canvas').focus();card.querySelector('canvas').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp'}));true");check(await ev('card.getSurfaceView().pitch!==.7'),'keyboard rotation');
 await ev("Array.from(card.querySelectorAll('button')).find(b=>b.textContent==='Сброс вида').click();true");check(await ev('card.getSurfaceView().zoom===1&&card.getSurfaceView().yaw===-.78'),'reset view');
 await ev("card.querySelector('.chart3d-equation input').value='x^2+y^2';card.querySelector('.chart3d-form').requestSubmit();true");await wait(100);check(await ev("card.getSurfaceSpec().expression==='x^2+y^2'&&card.getSurfaceSummary().max>10"),'editable formula recomputes mesh');
 const old=await ev('card.getSurfaceSpec().expression');
 await ev("card.querySelector('.chart3d-equation input').value='window.alert(1)';card.querySelector('.chart3d-form').requestSubmit();true");check(await ev("!card.querySelector('.chart3d-error').hidden&&card.getSurfaceSpec().expression==='x^2+y^2'"),'invalid formula error preserves previous mesh');
 await ev("card.querySelector('.chart3d-equation input').value='sqrt(x^2+y^2)';card.querySelector('.chart3d-domain input').value='-2';card.querySelector('.chart3d-form').requestSubmit();true");check(await ev('card.getSurfaceSpec().xDomain[0]===-2&&card.getSurfaceSpec().expression==="sqrt(x^2+y^2)"'),'editable domains');
 await send('Page.captureScreenshot',{format:'png'}).then(shot=>fs.writeFile(path.join(temp,'surface-desktop.png'),Buffer.from(shot.data,'base64')));
 for(const width of [390,320]){await send('Emulation.setDeviceMetricsOverride',{width,height:750,deviceScaleFactor:1,mobile:true});await wait(200);const layout=await ev("({scroll:document.documentElement.scrollWidth,width:innerWidth,canvas:card.querySelector('canvas').getBoundingClientRect().width})");check(layout.scroll<=width+1&&layout.canvas>200,'no mobile overflow '+width)}
 await send('Page.captureScreenshot',{format:'png'}).then(shot=>fs.writeFile(path.join(temp,'surface-mobile.png'),Buffer.from(shot.data,'base64')));
 check(errors.length===0,'no uncaught browser errors');console.log(JSON.stringify({passed:true,checks,mesh:initial.summary,screenshots:temp}));
}finally{server.close();server.closeAllConnections();try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{})}
