import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-project-skills-smoke-')),profile=path.join(temp,'profile');
import {startFixture} from './studio-browser-fixture.mjs';
const {server,base,setProjects,getProjectSkills,getKnowledge}=await startFixture(root,{testKnowledge:true});
setProjects([{id:'test-a',name:'Проект А',origin:{id:'host',name:'Сервер Studio',kind:'desktop'}},{id:'test-b',name:'Проект Б',origin:{id:'pad',name:'Ноутбук',kind:'laptop'}}]);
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


 await evaluate("go('projects');true");await until("document.querySelectorAll('.px-tab').length===2");
 await evaluate("[...document.querySelectorAll('.px-tab')].find(b=>b.textContent==='Правила и навыки').click();true");
 await until("document.querySelector('.px-rules-input')?.value==='Fixture global instructions'&&document.querySelector('select[aria-label=\\\"Проект для навыков\\\"]')?.options.length===3");
 const pick=id=>evaluate("(()=>{const e=document.querySelector('select[aria-label=\\\"Проект для навыков\\\"]');e.value="+JSON.stringify(id)+";e.dispatchEvent(new Event('change'));return true})()");
 await pick('test-a');await until("!document.querySelector('.px-knowledge-grid input[placeholder=\\\"Название навыка\\\"]').disabled");
 await evaluate("(()=>{const n=document.querySelector('input[placeholder=\\\"Название навыка\\\"]');n.value='alpha';[...document.querySelectorAll('.px-knowledge-grid button')].find(b=>b.textContent==='Добавить').click();const card=document.querySelector('.px-skill');card.open=true;const t=card.querySelector('textarea');t.value='Alpha instructions only';t.dispatchEvent(new Event('input'));[...document.querySelectorAll('.px-knowledge-grid button')].find(b=>b.textContent==='Сохранить навыки').click();return true})()");
 await until("[...document.querySelectorAll('.px-knowledge-grid button')].find(b=>b.textContent==='Сохранить навыки').disabled");
 assert.deepEqual(getProjectSkills('test-a').skills,[{name:'alpha.md',content:'Alpha instructions only'}]);assert.deepEqual(getProjectSkills('test-b').skills,[]);
 await pick('test-b');await until("document.querySelector('.px-skill-list').textContent.includes('Пока нет навыков')&&!document.querySelector('input[placeholder=\\\"Название навыка\\\"]').disabled");
 await evaluate("(()=>{document.querySelector('.px-skill-templates').open=true;document.querySelector('.px-skill-templates button').click();[...document.querySelectorAll('.px-knowledge-grid button')].find(b=>b.textContent==='Сохранить навыки').click();return true})()");
 await until("[...document.querySelectorAll('.px-knowledge-grid button')].find(b=>b.textContent==='Сохранить навыки').disabled");
 assert.deepEqual(getProjectSkills('test-b').skills,getKnowledge().skills);assert.equal(getProjectSkills('test-a').skills[0].name,'alpha.md');
 await evaluate("(()=>{const t=document.querySelector('.px-rules-input');t.value='Updated global instructions';t.dispatchEvent(new Event('input'));[...document.querySelectorAll('.px-knowledge-grid button')].find(b=>b.textContent==='Сохранить правила').click();return true})()");
 await until("[...document.querySelectorAll('.px-knowledge-grid button')].find(b=>b.textContent==='Сохранить правила').disabled");
 assert.equal(getKnowledge().rules,'Updated global instructions');assert.equal(getKnowledge().skills[0].name,'legacy.md');
 await pick('test-a');await until("document.querySelector('.px-skill summary')?.textContent.includes('alpha.md')");
 assert.ok(await evaluate("!document.querySelector('.px-knowledge-grid').textContent.includes('инструкции Дота')"));
 await evaluate("document.querySelector('.px-knowledge-grid').scrollIntoView({block:'center'});true");await wait(450);
 const alignment=await evaluate("(()=>{const cards=[...document.querySelectorAll('.px-knowledge-grid>.px-panel')],r=cards.map(x=>x.getBoundingClientRect()),a=cards.map(x=>x.querySelector('.px-knowledge-actions').getBoundingClientRect());return {top:r[0].top-r[1].top,bottom:r[0].bottom-r[1].bottom,actions:a[0].bottom-a[1].bottom}})()");
 assert.ok(Math.abs(alignment.top)<=1&&Math.abs(alignment.bottom)<=1&&Math.abs(alignment.actions)<=1,JSON.stringify(alignment));
 for(const mode of ['collapsed','expanded','resized']){
   await evaluate("(()=>{const skill=document.querySelector('.px-skill');skill.open="+(mode!=='collapsed')+";const rules=document.querySelector('.px-rules-input');rules.style.height="+JSON.stringify(mode==='resized'?'650px':'')+";return true})()");
   await wait(150);
   const sizes=await evaluate("[...document.querySelectorAll('.px-knowledge-grid>.px-panel')].map(x=>x.getBoundingClientRect().height)");
   assert.ok(Math.abs(sizes[0]-sizes[1])<=1,mode+': '+JSON.stringify(sizes));
 }
 await evaluate("document.querySelector('.px-rules-input').style.height='';document.querySelector('.px-skill').open=false;true");

 await fs.writeFile(path.join(temp,'skills-desktop.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});await wait(300);
 assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"));
 await evaluate("document.querySelector('.px-skill-list').scrollIntoView({block:'center'});true");await wait(300);
 await fs.writeFile(path.join(temp,'skills-mobile.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});
 await evaluate("[...document.querySelectorAll('.px-tab')].find(b=>b.textContent==='Проекты').click();true");await until("[...document.querySelectorAll('.px-detail-header button')].some(b=>b.textContent==='Навыки проекта')");
 assert.equal(await evaluate("document.querySelectorAll('.px-detail-actions button').length"),3);assert.equal(await evaluate("document.querySelector('.px-work-modes')"),null);
 await evaluate("[...document.querySelectorAll('.px-detail-header button')].find(b=>b.textContent==='Навыки проекта').click();true");await until("document.querySelector('select[aria-label=\\\"Проект для навыков\\\"]')?.value==='test-a'&&document.querySelector('.px-skill summary')?.textContent.includes('alpha.md')");
 console.log(JSON.stringify({passed:true,projectIsolation:true,legacyTemplatesPreserved:true,globalRulesSeparate:true,directProjectLink:true,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}