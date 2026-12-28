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
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-math-layout-test-')),profile=path.join(temp,'profile');
const css='body{margin:0;padding:12px;background:#28211d;color:#e6d9cd;font:15px/1.75 Arial,sans-serif;--text:#e6d9cd;--field:#211b17;--border:#5d4c40}main{max-width:780px;margin:0 auto;min-width:0}p{margin:6px 0;overflow-wrap:anywhere}.baseline{inline-size:0;block-size:0;display:inline-block;vertical-align:baseline}.letter{font-family:"Cambria Math",serif}.measure{background:#332921;padding:8px}';
const mathSource=(await fs.readFile(path.join(publicDir,'studio-charts.js'),'utf8')).split('/* Native MathML renderer.')[1];
assert.ok(mathSource,'math renderer not found');
const js='/* Native MathML renderer.'+mathSource;
const appSource=await fs.readFile(path.join(publicDir,'app.js'),'utf8'),formatter=appSource.slice(appSource.indexOf('function dollarMathCandidate('),appSource.indexOf('async function poll(job,info,id)'));assert.ok(formatter.includes('function formattedText('));
const formatting='function element(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}'+formatter+';window.TestFormattedText=formattedText;';
const fixture='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/studio-charts.css"><style>'+css+'</style><main><p id="prose">Проверка формулы: до </p><p id="long">Длинное уравнение: </p><div id="blocks"></div><p id="security"></p><div id="numbering"></div></main><script src="/math.js"></script><script src="/formatter.js"></script><script>window.fill=function(){const p=document.querySelector("#prose");for(const [i,t] of ["b^2","x_{1,2}=\\\\frac{-b\\\\pm\\\\sqrt{b^2-4ac}}{2a}","\\\\alpha_1 \\\\leq \\\\beta^2"].entries()){const mark=document.createElement("span");mark.className="baseline";p.append(mark,StudioMath.render(t),document.createTextNode(" после "+i+" "));}document.querySelector("#long").append(StudioMath.render(Array.from({length:38},(_,i)=>"x_"+i).join("+")));const b=document.querySelector("#blocks");b.append(StudioMath.render("f(x)=15x^2-3x+3",true),StudioMath.render("\\\\sum_{k=1}^{n}k^2=\\\\frac{n(n+1)(2n+1)}{6}",true));document.querySelector("#security").append(StudioMath.render("\\\\text{<img src=x onerror=alert(1)>}"));};fill();</script><script>document.querySelector("#numbering").append(TestFormattedText('+JSON.stringify('1. При $b=1$:\n$$f(x)=x^2$$\n2. При $b=4$:\n$$f(x)=15x^2-3x+3$$\n3. При $b=2$:')+')); </script>';
const server=createServer(async(req,res)=>{const u=new URL(req.url,'http://127.0.0.1').pathname;if(u==='/'){res.writeHead(200,{'content-type':'text/html;charset=utf-8'});res.end(fixture);return}if(u==='/formatter.js'){res.writeHead(200,{'content-type':'text/javascript;charset=utf-8'});res.end(formatting);return}if(u==='/math.js'){res.writeHead(200,{'content-type':'text/javascript;charset=utf-8'});res.end(js);return}if(u==='/studio-charts.css'){res.writeHead(200,{'content-type':'text/css;charset=utf-8'});res.end(await fs.readFile(path.join(publicDir,'studio-charts.css')));return}res.writeHead(404);res.end()});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let child,ws,sequence=0;const pending=new Map();
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
async function ev(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(150)}assert.ok(port);
 const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 for(let i=0;i<80&&!await ev('document.querySelectorAll("#numbering ol").length===3');i++)await wait(60);
 const candidates={actual:''};
 const layouts=[];
 for(const [name,style] of Object.entries(candidates)){
  await ev('document.querySelector("#candidate")?.remove();var s=document.createElement("style");s.id="candidate";s.textContent='+JSON.stringify(style)+';document.head.append(s);true');
  for(const w of [1440,390,320]){
   await send('Emulation.setDeviceMetricsOverride',{width:w,height:900,deviceScaleFactor:1,mobile:w<500});await wait(150);
   const layout=await ev('(()=>{const d=document.documentElement;const bounds=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,b:r.bottom}};return {viewport:innerWidth,scroll:d.scrollWidth,prose:Array.from(document.querySelectorAll("#prose .studio-math")).map((e,i)=>({baseline:bounds(document.querySelectorAll(".baseline")[i]).y,outer:bounds(e),math:bounds(e.querySelector("math")),op:bounds(e.querySelector("mo")||e.querySelector("mi"))})),long:bounds(document.querySelector("#long .studio-math")),longScroll:document.querySelector("#long .studio-math").scrollWidth,block:bounds(document.querySelector(".studio-math-display")),safe:!document.querySelector("#security img")}})()');
   assert.equal(layout.scroll,w,'math must not widen viewport');assert.equal(layout.viewport,w);assert.ok(Math.abs(layout.prose[0].math.b-layout.prose[0].baseline)<1.5,'superscript formula baseline misaligned');assert.ok(layout.long.w<=w&&layout.longScroll>layout.long.w,'long equations remain scrollable within the message');assert.equal(layout.safe,true,'math text cannot create HTML');assert.equal(await ev('document.querySelectorAll("mfrac").length===2&&!!document.querySelector("msqrt")&&!!document.querySelector("msubsup")&&document.querySelector("#prose").textContent.includes("≤")'),true,'native fractions, square roots, scripts and Greek inequality must render');assert.deepEqual(await ev('Array.from(document.querySelectorAll("#numbering ol"),ol=>ol.start)'),[1,2,3],'numbering stays correct across display equations');layouts.push({name,w,...layout});if(w===320){const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'math.png'),Buffer.from(shot.data,'base64'))}
  }
 }
 console.log(JSON.stringify({passed:true,layouts,screenshot:path.join(temp,'math.png')}));
}finally{ws?.close();if(child){child.kill();await wait(300)}server.close();server.closeAllConnections();const rp=await fs.realpath(profile).catch(()=>null),rt=await fs.realpath(temp);if(rp&&path.dirname(rp)===rt&&path.basename(rp)==='profile')await fs.rm(rp,{recursive:true,force:true,maxRetries:3}).catch(()=>{})}
