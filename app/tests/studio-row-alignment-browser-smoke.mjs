// Real Studio sections, synthetic server and isolated Chrome profile. Never accesses user data.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {startFixture} from './studio-browser-fixture.mjs';

const root=fileURLToPath(new URL('../..',import.meta.url));
const chrome=process.env.STUDIO_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-row-alignment-')),profile=path.join(temp,'profile');
const fixture=await startFixture(root,{testProjectSearch:true,testProjectSections:true,testHistory:true});
const {server,base}=fixture;
fixture.setProjects([{id:'fixture-project',name:'Demo project',section:'Examples',revision:0}]);
fixture.setHistory([{id:'fixture-chat',title:'Demo chat',projectId:'fixture-project',projectName:'Demo project',updated:100,messages:[{role:'user',content:'Synthetic message'},{role:'assistant',content:'Synthetic response'}]}],1);
let child,ws,sequence=0;
const pending=new Map(),errors=[];
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
const measure=()=>{
 const selector='button,a[role="button"],input[type="button"],input[type="submit"],summary[role="button"]';
 const visible=e=>e.getClientRects().length&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[inert]');
 const rows=[];const parents=new Set([...document.querySelectorAll('#workspace '+selector.split(',').join(',#workspace ')+',main>header button,dialog[open] button')].filter(visible).map(e=>e.parentElement));
 for(const p of parents){const c=[...p.children].filter(e=>e.matches(selector)&&visible(e));if(c.length<2)continue;
  const items=c.map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {text:(e.textContent||e.getAttribute('aria-label')||e.title||'').trim().slice(0,40),cl:e.className,h:Math.round(r.height*10)/10,x:Math.round(r.left),y:Math.round(r.top*10)/10,w:Math.round(r.width),radius:s.borderTopLeftRadius,pad:s.padding,font:s.fontSize,disabled:!!e.disabled,left:r.left,right:r.right,top:r.top,bottom:r.bottom}});
  const stack=[];for(const item of items){const same=stack.find(g=>g.every(v=>Math.min(v.bottom,item.bottom)-Math.max(v.top,item.top)>=Math.min(v.h,item.h)*.7&&(item.left>=v.right-2||v.left>=item.right-2)));if(same)same.push(item);else stack.push([item]);}
  for(const g of stack.filter(g=>g.length>1)){const delta=Math.max(...g.map(x=>x.h))-Math.min(...g.map(x=>x.h));const pd=getComputedStyle(p);rows.push({parent:(p.id?'#'+p.id:p.className||p.tagName),tag:p.tagName,display:pd.display,delta:Math.round(delta*10)/10,items:g.map(({text,cl,h,w,x,y,radius,pad,font,disabled})=>({text,cl,h,w,x,y,radius,pad,font,disabled}))})}
 }
 return {rows,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
};
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}else if(x.method==='Runtime.exceptionThrown')errors.push(x.params.exceptionDetails.text||'runtime')});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'");await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&document.querySelector('#workspace')");
 if(!process.argv.includes('--baseline'))await evaluate("(()=>{if([...document.styleSheets].some(x=>x.href?.includes('studio-row-alignment.css')))return true;return new Promise((resolve,reject)=>{const l=document.createElement('link');l.rel='stylesheet';l.href='/studio-row-alignment.css';l.onload=()=>resolve(true);l.onerror=reject;document.head.append(l)})})()");
 // Rich synthetic GET replies expose rows in otherwise-empty Planner/Devices/Files.
 await evaluate("(()=>{const original=window.fetch,now=Date.now();window.fetch=async (u,o={})=>{const p=new URL(String(u),location.href).pathname,method=String(o.method||'GET').toUpperCase(),reply=x=>new Response(JSON.stringify(x),{status:200,headers:{'Content-Type':'application/json'}});if(method==='GET'&&p==='/v1/planner')return reply({revision:1,summaryAvailable:true,tasks:[{id:'fixture-task',title:'Example browser task',enabled:true,schedule:{type:'event',origin:'browser',scope:'fixture'},action:{kind:'note'},updated:now}],notes:[{id:'fixture-note',title:'Example note',content:'Synthetic text only.',kind:'note',updated:now}],calendar:[],runs:[]});if(method==='GET'&&p==='/v1/devices')return reply({role:'owner',canManage:true,limit:32,devices:[{id:'fixture-device',name:'Example laptop',kind:'laptop',createdAt:now,active:true}]});if(method==='GET'&&p==='/v1/device-companion-key')return reply({device:{id:'fixture-companion',sharedAgent:false}});if(method==='GET'&&p==='/v1/file-library')return reply({categories:[{name:'Examples',count:1}],files:[{name:'fixture.txt',category:'Examples',size:150,modified:now}]});return original(u,o)};return true})()");
 const pages=await evaluate("[...document.querySelectorAll('#nav button[data-page]')].map(e=>e.dataset.page)");
 const layouts=[],screens=[{w:1440,h:900,mobile:false},{w:768,h:1024,mobile:true},{w:390,h:844,mobile:true},{w:320,h:680,mobile:true}];
 for(const screen of (process.argv.includes('--quick')?layouts.concat(screens.slice(0,1)):screens)){
  await send('Emulation.setDeviceMetricsOverride',{width:screen.w,height:screen.h,mobile:screen.mobile,deviceScaleFactor:1});
  for(const theme of (process.argv.includes('--quick')?['dark']:['dark','light'])){
   await evaluate("document.documentElement.classList.toggle('light',"+String(theme==='light')+");document.documentElement.dataset.resolvedTheme="+JSON.stringify(theme)+";true");
   for(const page of [...pages,'agent-task','planner-calendar','planner-note','planner-history']){
    if(page==='agent-task')await evaluate("for(const m of models)if(m.kind==='chat')m.supportsTools=true;go('agent');agentWorkspaceMode='task';render();true");
    else if(page.startsWith('planner-'))await evaluate("go('planner');true");
    else await evaluate("go("+JSON.stringify(page)+");true");
    await until("document.querySelector('#workspace').children.length>0&&document.querySelector('#page-title').textContent.trim().length>0");await wait(200);
    if(page==='planner'||page.startsWith('planner-')){await until("document.querySelectorAll('.planner-tab').length===4");if(page!=='planner'){const tab={'planner-calendar':2,'planner-note':1,'planner-history':3}[page];await evaluate("document.querySelectorAll('.planner-tab')["+tab+"].click();true");await wait(150);}}if(page==='devices')await until("document.querySelectorAll('.sd-actions button').length>=2");
    const m=await evaluate('('+measure.toString()+')()');
    layouts.push({screen:screen.w,theme,page,...m});
    if(process.argv.includes('--screenshots')&&((screen.w===1440&&theme==='dark')||(screen.w===390&&theme==='light'))&&['chat','agent','projects','personas','image','planner-calendar','devices'].includes(page)){
      const screenshot=await send('Page.captureScreenshot',{format:'png'});
      await fs.writeFile(path.join(temp,screen.w+'-'+theme+'-'+page+'.png'),Buffer.from(screenshot.data,'base64'));
    }
   }
  }
 }
 const mismatches=layouts.flatMap(x=>x.rows.filter(r=>r.delta>2).map(r=>({screen:x.screen,theme:x.theme,page:x.page,...r})));
 const overflows=layouts.filter(x=>x.overflow>3).map(({screen,theme,page,overflow})=>({screen,theme,page,overflow}));
 const result={views:layouts.length,pages:pages.length,rows:layouts.reduce((n,x)=>n+x.rows.length,0),mismatches,overflows,errors,layouts};
 const report=path.join(temp,process.argv.includes('--baseline')?'baseline.json':'aligned.json');
 await fs.writeFile(report,JSON.stringify(result,null,2));
 console.log(JSON.stringify({report,views:result.views,pages:result.pages,rows:result.rows,mismatches:mismatches.length,overflows,errors}));
 if(!process.argv.includes('--baseline')){
   assert.equal(layouts.length,(pages.length+4)*(process.argv.includes('--quick')?1:8),'all views checked');
   assert.ok(pages.length>=21,'expected Studio navigation sections');
   assert.ok(result.rows>=layouts.length,'meaningful peer rows measured');
   assert.equal(mismatches.length,0,JSON.stringify(mismatches));
   assert.deepEqual(overflows,[],'no horizontal page overflow');
   assert.deepEqual(errors,[],'no uncaught browser errors');
 }
}finally{
 server.closeAllConnections();await new Promise(r=>server.close(r));
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
