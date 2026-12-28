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




 await evaluate("window.fixtureSpellCalls=0;const realFetch=window.fetch;window.fetch=async (u,o={})=>{if(String(u)==='/v1/spellcheck'){window.fixtureSpellCalls++;await new Promise(r=>setTimeout(r,500));const text=JSON.parse(o.body).text,words=[['Превет','Привет','ru'],['Helo','Hello','en']];const errors=words.flatMap(([word,replacement,language])=>{const start=text.indexOf(word);return start<0?[]:[{start,length:word.length,suggestions:[replacement],language}]});return new Response(JSON.stringify({errors,languages:['ru','en'],limited:false}),{headers:{'Content-Type':'application/json'}})}return realFetch(u,o)};go('chat');true");
 await until("!!document.querySelector('.chat-composer textarea')&&!!document.querySelector('.studio-spell-mirror')");
 await evaluate("activeChatView.setDraft('Превет Helo, как дела?');true");await wait(250);await evaluate("window.beforeSpellBounds=[...document.querySelectorAll('.composer-add-tools button,.composer-send-tools button')].map(b=>[Math.round(b.getBoundingClientRect().left),Math.round(b.getBoundingClientRect().top)]);true");
 await until("document.querySelectorAll('.studio-spell-error').length===2");
 assert.equal(await evaluate("document.querySelector('.studio-spell-status').parentElement===document.querySelector('.studio-composer-rail')&&getComputedStyle(document.querySelector('.studio-composer-rail')).position==='absolute'"),true,'badge is attached to side rail, not the toolbar layout');
 assert.ok(await evaluate("(()=>{const b=document.querySelector('.studio-spell-status').getBoundingClientRect(),c=document.querySelector('.chat-composer').getBoundingClientRect();return b.top>=c.top&&b.top-c.top<=16})()"),'desktop badge is anchored near upper edge');
 const bounds=await evaluate("({before:window.beforeSpellBounds,after:[...document.querySelectorAll('.composer-add-tools button,.composer-send-tools button')].map(b=>[Math.round(b.getBoundingClientRect().left),Math.round(b.getBoundingClientRect().top)])})");assert.deepEqual(bounds.after,bounds.before,'No controls move when spelling findings appear');
 await evaluate("activeChatView.setDraft('Превет Helo, как дела? Ещё');true");
 assert.equal(await evaluate("document.querySelectorAll('.studio-spell-error').length"),2,'Known errors survive typing immediately');
 await evaluate("activeChatView.setDraft('Превет Helo, как дела?');true");
 const layouts=[];
 for(const [w,h] of [[1440,900],[390,844],[320,680]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile:w<500,deviceScaleFactor:1});await wait(250);
  const x=await evaluate(`(()=>{const t=document.querySelector('.chat-composer textarea'),m=document.querySelector('.studio-spell-mirror'),b=document.querySelector('.studio-spell-status'),a=t.getBoundingClientRect(),r=m.getBoundingClientRect(),s=b.getBoundingClientRect();return {w:innerWidth,dx:Math.abs(a.left-r.left),dy:Math.abs(a.top-r.top),tw:t.clientWidth,mw:r.width,th:t.clientHeight,mh:r.height,marks:m.querySelectorAll('.studio-spell-error').length,visible:!m.hidden,button:s.height,buttonRight:s.right,overflow:document.documentElement.scrollWidth>innerWidth}})()`);
  assert.ok(x.visible&&x.marks===2&&x.dx<2&&x.dy<2&&Math.abs(x.tw-x.mw)<2&&Math.abs(x.th-x.mh)<2,JSON.stringify(x));assert.ok(!x.overflow&&x.buttonRight<=w+1,JSON.stringify(x));if(w<500){assert.ok(x.button>=43.9,JSON.stringify(x))}
  assert.equal(await evaluate("(()=>{const b=document.querySelector('.studio-spell-status'),r=b.getBoundingClientRect();return b===document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)})()"),true,'badge is reachable and not clipped');
  layouts.push(x);
  const clip=await evaluate("(()=>{const r=document.querySelector('.chat-composer').getBoundingClientRect(),x=Math.max(0,r.left-54),y=Math.max(0,r.top-58);return {x,y,width:Math.min(innerWidth-x,r.width+108),height:Math.min(innerHeight-y,r.height+70),scale:1}})()");const shot=await send('Page.captureScreenshot',{format:'png',clip});await fs.writeFile(path.join(temp,'composer-'+w+'.png'),Buffer.from(shot.data,'base64'));
 }
 await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');const r=document.querySelector('.studio-spell-error').getBoundingClientRect();return !t.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2}))})()");await until("document.querySelector('.studio-spell-dialog[open]')");
 assert.equal(await evaluate("document.querySelectorAll('.studio-spell-row').length"),1,'Right click only selected underlined word');
 await evaluate("Array.from(document.querySelectorAll('.studio-spell-suggestion')).find(b=>b.textContent==='Привет').click();true");await until("document.querySelectorAll('.studio-spell-error').length===1");
 assert.equal(await evaluate("document.querySelector('.chat-composer textarea').value"),'Привет Helo, как дела?');
 await evaluate("document.querySelector('.studio-spell-status').click();true");await until("document.querySelector('.studio-spell-dialog[open]')");
 assert.equal(await evaluate("document.querySelectorAll('.studio-spell-row').length"),1);
 await evaluate("document.querySelector('.studio-spell-suggestion').click();true");await until("document.querySelectorAll('.studio-spell-error').length===0");
 assert.equal(await evaluate("document.querySelector('.chat-composer textarea').value"),'Привет Hello, как дела?');
 assert.equal(await evaluate("getComputedStyle(document.querySelector('.studio-spell-status')).display==='none'"),true,'no empty indicator or reserved space after correction');
 await evaluate("activeChatView.setDraft('Превет Helo, как дела?');true");await until("document.querySelectorAll('.studio-spell-error').length===2");
 await evaluate("document.querySelector('.studio-spell-status').click();true");await until("document.querySelector('.studio-spell-all')");
 assert.equal(await evaluate("document.querySelectorAll('.studio-spell-row').length"),2);
 await evaluate("document.querySelector('.studio-spell-all').click();true");await until("document.querySelectorAll('.studio-spell-error').length===0");
 assert.equal(await evaluate("document.querySelector('.chat-composer textarea').value"),'Привет Hello, как дела?');
 await evaluate("go('home');true");await wait(200);assert.equal(await evaluate("!!document.querySelector('.studio-spell-mirror')"),false);
 console.log(JSON.stringify({passed:true,layouts,calls:await evaluate('window.fixtureSpellCalls'),screenshots:temp,mountedInChat:true,manualReplacement:true,disposedOnNavigation:true}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}