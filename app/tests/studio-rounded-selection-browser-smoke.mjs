import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-chat-keyboard-smoke-')),profile=path.join(temp,'profile');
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



 await evaluate("go('chat');true");
 await until("!!document.querySelector('.chat-composer')");
 await evaluate(`(()=>{const log=document.querySelector('.conversation-log')||document.querySelector('#workspace');const fixture=document.createElement('article');fixture.className='conversation-message user';fixture.id='rounded-selection-fixture';const content=userMathContent('Пять красных яблок лежат на деревянном столе.');content.id='rounded-selection-original';fixture.append(content);log.prepend(fixture);const a=document.createElement('article');a.className='conversation-message assistant';a.append(formattedText('Длинный текст для проверки выделения на нескольких строках. Здесь **важные слова** и дополнительные слова.\\n\\nВторой абзац для проверки.'));a.id='rounded-selection-assistant';log.prepend(a);return true})()`);
 const setSelection=(selector)=>evaluate(`(()=>{const target=document.querySelector(${JSON.stringify(selector)});target.scrollIntoView({block:'center'});const r=document.createRange();r.selectNodeContents(target);const s=getSelection();s.removeAllRanges();s.addRange(r);return s.toString()})()`);
 const state=()=>evaluate(`(()=>{const s=getSelection(),p=[...document.querySelectorAll('.studio-selection-piece')],l=document.querySelector('.studio-selection-layer');return {text:s.toString(),fine:matchMedia('(any-pointer:fine)').matches,visible:l?.classList.contains('is-visible')||false,active:!!document.querySelector('.studio-rounded-selection'),count:p.length,radii:p.map(x=>getComputedStyle(x).borderRadius),pointer:l&&getComputedStyle(l).pointerEvents,rects:p.map(x=>{const r=x.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]}),anim:p[0]&&getComputedStyle(p[0]).animationName,copy:l?.classList.contains('is-copied')||false}})()`);
 const selected=await setSelection('#rounded-selection-original');await wait(300);const desktop=await state();
 assert.ok(desktop.fine&&desktop.active&&desktop.visible&&desktop.count===1,JSON.stringify(desktop));assert.equal(desktop.text,selected);assert.equal(desktop.radii[0],'7px');assert.equal(desktop.pointer,'none');const darkContrast=await evaluate("(()=>{const e=document.querySelector('#rounded-selection-original');return {text:getComputedStyle(e).color,selected:getComputedStyle(e,'::selection').color,bg:getComputedStyle(e,'::selection').backgroundColor}})()");assert.equal(darkContrast.selected,darkContrast.text,JSON.stringify(darkContrast));await fs.writeFile(path.join(temp,'selection-dark.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
await evaluate("document.documentElement.classList.add('light');true");await wait(150);const lightContrast=await evaluate("(()=>{const e=document.querySelector('#rounded-selection-original');return {text:getComputedStyle(e).color,selected:getComputedStyle(e,'::selection').color,bg:getComputedStyle(e,'::selection').backgroundColor}})()");assert.equal(lightContrast.selected,lightContrast.text,JSON.stringify(lightContrast));await fs.writeFile(path.join(temp,'selection-light.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));await evaluate("document.documentElement.classList.remove('light');true");
 await send('Browser.grantPermissions',{origin:new URL(base).origin,permissions:['clipboardReadWrite','clipboardSanitizedWrite']});
 await send('Page.bringToFront');await send('Input.dispatchKeyEvent',{type:'keyDown',key:'c',code:'KeyC',windowsVirtualKeyCode:67,nativeVirtualKeyCode:67,modifiers:2});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'c',code:'KeyC',windowsVirtualKeyCode:67,nativeVirtualKeyCode:67,modifiers:2});await wait(200);const copied=await state();assert.equal(copied.text,selected);assert.ok(copied.copy);assert.equal(await evaluate('navigator.clipboard.readText()'),selected);
 const multi=await setSelection('#rounded-selection-assistant .message-body');await wait(300);const multiline=await state();assert.ok(multiline.count>=2&&multiline.active&&multiline.text===multi,JSON.stringify(multiline));
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await wait(150);assert.equal((await state()).anim,'none');
 await evaluate("getSelection().removeAllRanges();true");await wait(250);const cleared=await state();assert.ok(!cleared.active&&!cleared.visible&&cleared.count===0,JSON.stringify(cleared));
 await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.value='Native draft';t.focus();t.select();return true})()");await wait(200);assert.equal((await state()).active,false);
 await evaluate("document.querySelector('.chat-composer textarea').blur();true");await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});await wait(300);await setSelection('#rounded-selection-original');await wait(300);const mobile=await state();assert.ok(!mobile.active&&!mobile.visible&&mobile.text===selected,JSON.stringify(mobile));
 console.log(JSON.stringify({passed:true,desktop,copied:{textMatches:true,pulse:copied.copy},multiline,cleared,mobileNativeSelection:true,reducedMotion:true,darkContrast,lightContrast,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}