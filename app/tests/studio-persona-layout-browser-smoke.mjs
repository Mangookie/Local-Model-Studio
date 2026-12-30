// Device-calendar and rendering smoke test on synthetic HTTP fixture.
import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {startFixture} from './studio-browser-fixture.mjs';
const root=studioPath(new URL('../../',import.meta.url));
const chrome=process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-persona-layout-')),profile=path.join(temp,'profile');
const {server,base}=await startFixture(root);
let child,ws;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(180)}throw Error('UI timeout: '+expression)}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 const errors=[];
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}else if(x.method==='Runtime.exceptionThrown')errors.push(x.params.exceptionDetails.exception?.description||x.params.exceptionDetails.text)});
 await send('Page.enable');await send('Runtime.enable');
 // Newer app versions require a persisted owner choice; mock only this fixture endpoint.
 await send('Page.addScriptToEvaluateOnNewDocument',{source:"(()=>{const original=window.fetch,reply=value=>Promise.resolve(new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));let state={revision:0,activeId:'fixture-fox',limits:{profiles:8,assetBytes:2097152,totalBytes:20971520},profiles:[{id:'default',name:'Fixture Orbit',builtin:'orbit',visible:false,position:'right',x:.92,y:.83,size:76,assets:{}},{id:'fixture-fox',name:'Fixture Fox',builtin:'pixelFox',visible:true,position:'right',x:.92,y:.83,size:76,assets:{}}]};window.fetch=(input,init)=>{const u=String(input);if(u.includes('/v1/language'))return reply({language:'ru',configured:true,canChoose:false,default:'en'});if(u.endsWith('/v1/personas/change')){const v=JSON.parse(init.body);(window.__personaMutations??=[]).push(v);if(v.op==='create'){const p={id:'fixture-new',name:v.name,builtin:v.builtin,visible:true,position:'right',size:76,assets:{}};state.profiles.push(p);state.activeId=p.id}if(v.op==='select')state.activeId=v.profile;if(v.op==='update')Object.assign(state.profiles.find(p=>p.id===v.profile),v.changes);state.revision++;return reply(state)}if(u.endsWith('/v1/personas'))return reply(state);return original(input,init)}})()"});
 await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");
 await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");
 await until("typeof heroGlobe!=='undefined'&&heroGlobe?.snapshot().frames>1");

 await evaluate("go('personas');true");await until("document.querySelector('.persona-root .persona-profile')&&window.StudioPersonas.getActive().profile?.id");
 const active=await evaluate("StudioPersonas.getActive()");assert.equal(active.profile.id,'fixture-fox');
 assert.equal(await evaluate("document.querySelector('.persona-preview-name').textContent"),'Fixture Fox');
 assert.equal(await evaluate("document.querySelectorAll('.persona-reaction').length>=6"),true);
 await evaluate("window.__personaEvents=0;window.addEventListener('studio:persona-change',()=>window.__personaEvents++);StudioPersonas.setAction('working');true");
 assert.equal(await evaluate("StudioPersonas.getActive().action"),'working');assert.ok(await evaluate("__personaEvents>=1"));
 await evaluate("document.querySelector('.persona-reaction[data-action=recording]').click();true");
 assert.equal(await evaluate("document.querySelector('.persona-preview-label').textContent"),'Запись речи');
 await evaluate("document.querySelector('.persona-visibility').click();true");
 await until("StudioAgentCompanion.isVisible()===false&&!document.querySelector('.persona-checkbox input').checked");
 await evaluate("document.querySelector('.persona-visibility').click();true");
 await until("StudioAgentCompanion.isVisible()===true&&document.querySelector('.persona-checkbox input').checked");
 await evaluate("document.querySelectorAll('.persona-profile')[0].click();true");await until("StudioPersonas.getActive().profile.id==='default'&&document.querySelector('.persona-preview-name').textContent==='Fixture Orbit'");
 await evaluate("document.querySelectorAll('.persona-profile')[1].click();true");await until("StudioPersonas.getActive().profile.id==='fixture-fox'&&document.querySelector('.persona-preview-name').textContent==='Fixture Fox'");
 assert.equal(await evaluate("document.querySelectorAll('.persona-create-gallery').length"),1);
 assert.equal(await evaluate("document.querySelector('.persona-appearance .persona-gallery')===null"),true);
 assert.equal(await evaluate("window.__personaMutations?.filter(v=>v.op==='update'&&('visible' in v.changes||'position' in v.changes)).length||0"),0);
 await evaluate("document.querySelector('.persona-create-gallery [data-builtin=pixelCat]').click();true");
 assert.equal(await evaluate("document.querySelector('.persona-create-gallery [data-builtin=pixelCat]').getAttribute('aria-pressed')"),'true');
 await evaluate("document.querySelector('.persona-create-submit').click();true");await until("StudioPersonas.getActive().profile.builtin==='pixelCat'");
 await evaluate("document.querySelector('.persona-create-gallery [data-builtin=pixelFox]').click();document.querySelector('.persona-create-submit').click();true");await until("StudioPersonas.getActive().profile.builtin==='pixelFox'");
 await evaluate("(()=>{const sel=document.querySelector('.persona-appearance select');sel.value='left';sel.dispatchEvent(new Event('change'));return true})()");await until("StudioAgentCompanion.getPlacement()==='left'");
 const beforeReset=await evaluate("window.__personaMutations.length");
 await evaluate("document.querySelector('.persona-reset-position').click();true");await until("StudioAgentCompanion.getPlacement()==='right'&&document.querySelector('.persona-appearance select').value==='right'");
 assert.equal(await evaluate("window.__personaMutations.length"),beforeReset,'Position reset must stay local');
 await evaluate("document.querySelector('.persona-appearance input[type=text]').value='Fixture Fox Updated';document.querySelector('.persona-appearance input[type=text]').dispatchEvent(new Event('input'));document.querySelector('.persona-appearance button[type=submit]').click();true");await until("StudioPersonas.getActive().profile.name==='Fixture Fox Updated'");
 await evaluate("document.querySelector('.persona-appearance input[type=text]').value='Fixture Fox';document.querySelector('.persona-appearance input[type=text]').dispatchEvent(new Event('input'));document.querySelector('.persona-appearance button[type=submit]').click();true");await until("StudioPersonas.getActive().profile.name==='Fixture Fox'");
 assert.ok(await evaluate("window.__personaMutations.filter(v=>v.op==='update').every(v=>Object.keys(v.changes).every(k=>['builtin','name','size'].includes(k)))"));
 const layouts=[];
 for(const [w,h,mobile] of [[1440,900,false],[768,900,false],[390,844,true],[320,760,true]]){
   await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});
   for(const light of [false,true]){
     await evaluate("document.documentElement.classList.toggle('light',"+light+");document.querySelector('.persona-preview-box').scrollIntoView({block:'center',behavior:'instant'});true");await wait(300);
     const result=await evaluate("(()=>{const root=document.querySelector('.persona-root'),stage=root.querySelector('.persona-stage'),hero=root.querySelector('.persona-hero'),lib=root.querySelector('.persona-library'),sr=stage.getBoundingClientRect(),lr=lib.getBoundingClientRect(),hr=hero.getBoundingClientRect();return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth+1,stageRight:sr.right,libraryRight:lr.right,heroHeight:hr.height,desktop:sr.right<=lr.left+1,mobile:sr.bottom<=lr.top+1,profileCount:root.querySelectorAll('.persona-profile').length,reactCount:stage.querySelectorAll('.persona-reaction').length}})()");
     assert.ok(!result.overflow&&result.stageRight<=w+1&&result.libraryRight<=w+1&&result.profileCount===2&&result.reactCount===6&&result.heroHeight<210,JSON.stringify(result));
     assert.ok(w<=850?result.mobile:result.desktop,JSON.stringify(result));
const equalLower=await evaluate("(()=>{const cards=[...document.querySelectorAll('.persona-lower > .persona-card')];const [a,b]=cards.map(c=>c.getBoundingClientRect());return {sameRow:Math.abs(a.top-b.top)<2,equalHeight:Math.abs(a.height-b.height)<2,stacked:b.top>=a.bottom-1};})()");
assert.ok(w<=850?equalLower.stacked:equalLower.sameRow&&equalLower.equalHeight,JSON.stringify(equalLower));
const equalPrimary=await evaluate("(()=>{const cards=[...document.querySelectorAll('.persona-primary > .persona-card')];const [a,b]=cards.map(c=>c.getBoundingClientRect());return {sameRow:Math.abs(a.top-b.top)<2,equalHeight:Math.abs(a.height-b.height)<2,stacked:b.top>=a.bottom-1};})()");
assert.ok(w<=850?equalPrimary.stacked:equalPrimary.sameRow&&equalPrimary.equalHeight,JSON.stringify(equalPrimary));
     const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'persona-stage-'+w+'-'+(light?'light':'dark')+'.png'),Buffer.from(shot.data,'base64'));
     for(const [section,label] of [['.persona-library','profiles'],['.persona-appearance','settings']]){
       const fit=await evaluate("(()=>{const e=document.querySelector("+JSON.stringify(section)+");e.scrollIntoView({block:'start',behavior:'instant'});return [...e.querySelectorAll('button:not([hidden]),input:not([type=file]),select')].filter(n=>n.getClientRects().length).every(n=>{const r=n.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&n.scrollWidth<=n.clientWidth+3})})()");
       assert.ok(fit,section+' '+w+' '+light);
       await wait(160);const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'persona-'+label+'-'+w+'-'+(light?'light':'dark')+'.png'),Buffer.from(shot.data,'base64'));
     }
     layouts.push(result);
   }
 }
 await evaluate("document.querySelectorAll('.persona-gallery-mode')[1].click();true");
 assert.ok(await evaluate("document.querySelectorAll('.persona-create-gallery').length===1&&document.querySelector('.persona-create input').required&&!document.querySelector('.persona-create input').closest('label').hidden"));
 await evaluate("document.querySelector('.persona-create input').value='Fixture new';document.querySelector('.persona-create-gallery [data-builtin=pixelBot]').click();document.querySelector('.persona-create-submit').click();true");await until("StudioPersonas.getActive().profile.id==='fixture-new'&&StudioPersonas.getActive().profile.builtin==='pixelBot'");
 await evaluate("document.querySelectorAll('.persona-profile')[1].click();true");await until("StudioPersonas.getActive().profile.id==='fixture-fox'");
 await evaluate("StudioI18n.initialize(async()=>({configured:true,language:'en'}))");
 await evaluate("go('home');go('personas');true");await until("document.querySelector('.persona-hero-title')?.textContent==='Character studio'");
 assert.equal(await evaluate("document.querySelector('.persona-reaction[data-action=recording]').textContent"),'Recording');
 assert.equal(await evaluate("document.querySelector('.persona-preview-name').textContent"),'Fixture Fox');
 assert.ok(await evaluate("Array.from(document.querySelectorAll('.persona-section-link')).some(b=>b.textContent==='Create with AI')"));
 await evaluate("Array.from(document.querySelectorAll('.persona-section-link')).find(b=>b.textContent==='Create with AI').click();true");
 await until("document.querySelector('.persona-creation-dialog[open]')");assert.equal(await evaluate("document.querySelectorAll('.persona-root > .persona-generator').length"),0);
 const wizardLayouts=[];
 for(const [w,h,mobile] of [[1440,900,false],[918,976,false],[768,600,false],[390,844,true],[320,568,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await wait(250);
  const check=await evaluate(`(()=>{const q=s=>document.querySelector(s),d=q('.persona-creation-dialog'),b=q('.persona-creation-body'),head=q('.persona-creation-head'),close=q('.persona-creation-close'),r=d.getBoundingClientRect(),hr=head.getBoundingClientRect(),cr=close.getBoundingClientRect(),tabs=[...d.querySelectorAll('.persona-creation-choice')].map(e=>e.getBoundingClientRect()),panels=[...d.querySelectorAll('.persona-creation-external>.persona-creation-panel')].map(e=>e.getBoundingClientRect()),fields=[...d.querySelectorAll('.persona-creation-meta input')].map(e=>e.getBoundingClientRect());b.scrollTop=b.scrollHeight;const after=head.getBoundingClientRect(),closeAfter=close.getBoundingClientRect();return {w:innerWidth,h:innerHeight,dialogTop:r.top,dialogBottom:r.bottom,dialogLeft:r.left,dialogRight:r.right,bodyHeight:b.clientHeight,overflow:b.scrollWidth-b.clientWidth,scroll:b.scrollTop,headBefore:hr.top,headAfter:after.top,closeTop:closeAfter.top,closeBottom:closeAfter.bottom,tabDiff:tabs.length===2?Math.abs(tabs[0].height-tabs[1].height):0,panelDiff:panels.length===2?Math.abs(panels[0].height-panels[1].height):0,fieldHeightDiff:fields.length===2?Math.abs(fields[0].height-fields[1].height):0,fieldBottomDiff:fields.length===2?Math.abs(fields[0].bottom-fields[1].bottom):0}})()`);
  assert.ok(check.dialogTop>=0&&check.dialogBottom<=h+1&&check.dialogLeft>=0&&check.dialogRight<=w+1&&check.bodyHeight>100&&check.overflow<=1&&Math.abs(check.headBefore-check.headAfter)<1&&check.closeTop>=0&&check.closeBottom<=h+1&&check.fieldHeightDiff<=1&&check.fieldBottomDiff<=1,JSON.stringify(check));
  if(w>720)assert.ok(check.panelDiff<=1&&check.tabDiff<=1,JSON.stringify(check));
  wizardLayouts.push(check);
  if(w===918){await evaluate("document.querySelector('.persona-creation-body').scrollTop=0;true");await wait(150);await fs.writeFile(path.join(temp,'wizard-918-aligned.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));await evaluate("const b=document.querySelector('.persona-creation-body');b.scrollTop=b.scrollHeight;true");await wait(150);await fs.writeFile(path.join(temp,'wizard-918-scrolled.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'))}
 }
 await evaluate("document.querySelector('.persona-creation-close').click();true");await until("!document.querySelector('.persona-creation-dialog[open]')");
 console.log(JSON.stringify({wizardLayouts}));
 console.log(JSON.stringify({passed:true,layouts:layouts.length,events:await evaluate('__personaEvents'),screenshots:temp}));

}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
