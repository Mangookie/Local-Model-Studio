import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-select-picker-smoke-')),profile=path.join(temp,'profile');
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



 const selector='.catalog-filters select[aria-label="Доступность"]';
 const supports=await evaluate("CSS.supports('appearance','base-select')&&CSS.supports('selector(::picker(select))')");assert.equal(supports,true);
 const results=[];
 const snapshot=()=>evaluate("(()=>{const s=document.querySelector("+JSON.stringify(selector)+"), b=s.getBoundingClientRect(),p=getComputedStyle(s,'::picker(select)'),o=s.options[1],q=getComputedStyle(o),r=o.getBoundingClientRect();return {w:innerWidth,theme:document.documentElement.dataset.resolvedTheme,appearance:getComputedStyle(s).appearance,open:s.matches(':open'),value:s.value,pickerRadius:p.borderRadius,pickerBackground:p.backgroundColor,transitionDuration:p.transitionDuration,optionRadius:q.borderRadius,optionHeight:r.height,optionRect:{left:r.left,right:r.right,top:r.top,bottom:r.bottom},pickerOpacity:p.opacity,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,selectRect:{x:b.left+b.width/2,y:b.top+b.height/2},selectedBackground:getComputedStyle(s.selectedOptions[0]).backgroundColor}})()");
 async function clickAt(x,y){await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1})}
 async function keyPress(key,code,vk){await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk});await send('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk})}
 for(const theme of ['dark','light']){
  for(const [w,h] of [[1440,900],[390,844],[320,680]]){
   await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile:w<500,deviceScaleFactor:1});
   await evaluate("(()=>{localStorage.setItem('localAITheme','"+theme+"');window.themeMode='"+theme+"';document.documentElement.classList.toggle('light','"+theme+"'==='light');document.documentElement.dataset.resolvedTheme='"+theme+"';go('models');return true})()");
   await until("!!document.querySelector('.catalog-filters select[aria-label=\"Доступность\"]')");
   await evaluate("(()=>{let s=document.querySelector("+JSON.stringify(selector)+");s.value='all';s.dispatchEvent(new Event('change',{bubbles:true}));s.scrollIntoView({block:'center'});return true})()");
   await wait(300);const closed=await snapshot();assert.equal(closed.appearance,'base-select');assert.ok(closed.overflow<=1,JSON.stringify(closed));
   await clickAt(closed.selectRect.x,closed.selectRect.y);await until("document.querySelector("+JSON.stringify(selector)+").matches(':open')");await wait(300);
   const opened=await snapshot();assert.equal(opened.pickerRadius,'14px');assert.equal(opened.optionRadius,'9px');assert.ok(opened.optionHeight>=(w<500?44:36)-1,JSON.stringify(opened));assert.ok(opened.optionRect.left>=-1&&opened.optionRect.right<=w+1&&opened.optionRect.top>=-1&&opened.optionRect.bottom<=h+1,JSON.stringify(opened));assert.equal(opened.pickerOpacity,'1');assert.notEqual(opened.transitionDuration,'0s');
   await clickAt((opened.optionRect.left+opened.optionRect.right)/2,(opened.optionRect.top+opened.optionRect.bottom)/2);await until("document.querySelector("+JSON.stringify(selector)+").value==='installed'");await wait(300);assert.equal((await snapshot()).open,false);
   results.push({theme,w,optionHeight:opened.optionHeight,background:opened.pickerBackground,selected:await evaluate("document.querySelector("+JSON.stringify(selector)+").value")});
  }
 }
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});await evaluate("go('models');true");await until("!!document.querySelector('.catalog-filters select[aria-label=\"Доступность\"]')");
 await evaluate("(()=>{const s=document.querySelector("+JSON.stringify(selector)+");s.value='all';s.focus();window.__selectEvents=[];s.addEventListener('change',()=>window.__selectEvents.push(s.value));return true})()");
 await wait(100);assert.equal(await evaluate('document.activeElement?.getAttribute("aria-label")'),'Доступность');await clickAt((await snapshot()).selectRect.x,(await snapshot()).selectRect.y);await until("document.querySelector("+JSON.stringify(selector)+").matches(':open')");await keyPress('ArrowDown','ArrowDown',40);await keyPress('Enter','Enter',13);await wait(300);let k=await snapshot();assert.equal(k.value,'installed');assert.deepEqual(await evaluate('window.__selectEvents'),['installed']);assert.equal(k.open,false);
 await clickAt((await snapshot()).selectRect.x,(await snapshot()).selectRect.y);await until("document.querySelector("+JSON.stringify(selector)+").matches(':open')");await keyPress('Escape','Escape',27);await wait(300);assert.equal((await snapshot()).open,false);assert.equal((await snapshot()).value,'installed');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await wait(100);assert.equal((await snapshot()).transitionDuration,'0s');
 await send('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});await wait(100);assert.notEqual((await snapshot()).appearance,'base-select');
 console.log(JSON.stringify({passed:true,results,keyboard:true,changeEvent:true,escape:true,reducedMotion:true,forcedColorsFallback:true}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}