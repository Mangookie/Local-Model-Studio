import {fileURLToPath as studioPath} from 'node:url';

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
const publicDir=process.env.STUDIO_PUBLIC_DIR||studioPath(new URL('../public/',import.meta.url)),appOverride=process.argv[2]||path.join(publicDir,'app.js');
const chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-chat-recovery-test-')),profile=path.join(temp,'profile');
let child,ws,posts=0,mode='normal',checks=0;const pending=new Map(),jobs=new Map(),received=[];
let seq=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
function check(value,label){assert.ok(value,label);checks++}
const files=new Set(await fs.readdir(publicDir));
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf'};
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'),p=url.pathname;
 const reply=(status,data)=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))}};
 if(p==='/v1/devices')return reply(200,{role:'device',device:{name:'Fixture laptop',kind:'laptop'}});
 if(p==='/v1/models')return reply(200,{data:[{id:'fixture-model',label:'Fixture model',kind:'chat',installed:true,available:true,tier:'Fast',size:'1 GB',description:'Fixture only'}]});
 if(p==='/v1/system/status')return reply(200,{gpu:null,ram:{used:4000000000,total:16000000000},models:1,total:1,queue:0,running:false});
 if(p==='/v1/jobs'){const requestId=url.searchParams.get('requestId');return reply(200,[...jobs.values()].filter(j=>!requestId||j.request?.clientRequestId===requestId).map(({result,...meta})=>({...meta,resultAvailable:!!result})));}
 if(p==='/v1/chat/completions'||p==='/v1/workflow/jobs'){
  let data='';for await(const chunk of req)data+=chunk;const body=JSON.parse(data);posts++;received.push(body);
  const job={id:randomUUID(),kind:p.includes('workflow')?'workflow':'chat',state:'running',model:body.model||'fixture-model',request:{clientRequestId:body.clientRequestId,historyScope:body.historyScope}};
  jobs.set(job.id,job);if(mode==='delay')await wait(3000);return reply(202,job);
 }
 if(p.startsWith('/v1/jobs/')){
  const job=jobs.get(p.split('/').pop());if(!job)return reply(404,{error:'missing job'});if(mode==='offline')return reply(503,{error:'fixture disconnected'});if(req.method==='DELETE'){job.state='cancelled';job.result={text:job.live?.text||'',interrupted:'cancelled'};delete job.live;}return reply(200,job);
 }
 if(p==='/v1/chat-history')return reply(200,{revision:0,chats:[]});
 if(p.startsWith('/v1/'))return reply(200,{projects:[],files:[],data:[]});
 const f=p==='/'?'index.html':p.slice(1);if(!files.has(f)||f.includes('/')){res.writeHead(404);res.end();return}
 try{res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(await fs.readFile(f==='app.js'?appOverride:path.join(publicDir,f)))}catch{res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');
 const errors=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text||'runtime exception')});
 await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 await evaluate("sessionStorage.setItem('localAIKey','fixture-session');sessionStorage.setItem('localAIPage.v1',JSON.stringify({page:'chat'}));true");
 await send('Page.reload');await until("document.documentElement?.dataset.boot==='ready'&&document.querySelector('.chat-composer textarea')");
 const chat=await evaluate("currentChat().id");
 await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.value='Synthetic streaming test';t.dispatchEvent(new Event('input'));document.querySelector('.send-button').click();return true})()");
 await until("currentChat().pending&&currentChat().jobId");
 assert.equal(posts,1);assert.equal(received[0].useExactCalculator,true);
 check(await evaluate("document.querySelector('.conversation-message.user .message-head strong')?.textContent==='Fixture laptop'&&!document.querySelector('.conversation-message.user .message-avatar')"),'device name replaces double You label');
 const job=[...jobs.values()][0];
 job.live={revision:1,phase:'thinking',text:'',model:'fixture-model'};
 await until("currentChat().status.includes('анализирует')");
 check(await evaluate("!document.querySelector('.chat-live-text')"),'thinking has status only');
 check(await evaluate("StudioAgentActivity.getKind()==='thinking'"),'companion reflects actual thinking');
 check(await evaluate("document.querySelector('.chat-composer .chat-info').textContent.length>0&&document.querySelector('.chat-composer .studio-composer-notice[data-kind=progress]').checkVisibility()&&document.querySelector('.stop-button').checkVisibility()&&!document.querySelector('.conversation-log .generating')"),'generation status is inside composer, not the conversation');
 job.live={revision:2,phase:'answering',text:'Первая часть',model:'fixture-model'};
 await until("document.querySelector('.chat-live-text')?.textContent==='Первая часть'");
 check(await evaluate("currentChat().messages.length===1&&currentChat().pending"),'live text not persisted as completed response');
 check(await evaluate("StudioAgentActivity.getKind()==='writing'"),'companion reflects real streaming answer');
 check(await evaluate("document.querySelector('.chat-composer .studio-composer-notice[data-kind=progress]').checkVisibility()&&document.querySelector('.chat-live-text').closest('.conversation-log')"),'streamed answer remains in conversation while progress is in composer');
 await evaluate("window.fixtureLiveNode=document.querySelector('.chat-live-text');true");
 job.live={revision:3,phase:'answering',text:'Первая часть\\nВторая <img src=x onerror=alert(1)>',model:'fixture-model'};
 await until("document.querySelector('.chat-live-text')?.textContent.includes('Вторая')");
 check(await evaluate("window.fixtureLiveNode===document.querySelector('.chat-live-text')&&!document.querySelector('.chat-live-text img')"),'updates stable node, no HTML injection');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await wait(300);
 check(await evaluate("document.documentElement.scrollWidth<=391&&document.querySelector('.chat-live-answer').getBoundingClientRect().width>100"),'mobile stream fits viewport');
 await send('Page.reload');await until("document.documentElement?.dataset.boot==='ready'&&document.querySelector('.chat-live-text')?.textContent.includes('Вторая')");
 check(posts===1,'reload recovers live answer without duplicate request');
 await evaluate("go('home');true");job.live={revision:4,phase:'answering',text:'Третья часть',model:'fixture-model'};
 await wait(750);await evaluate("go('chat');true");await until("document.querySelector('.chat-live-text')?.textContent==='Третья часть'");
 check(posts===1,'navigate away/back preserves live response');
 job.state='done';delete job.live;job.result={text:'Итоговый **ответ**',tokens:8,seconds:1,finishReason:'length'};
 await until("!currentChat().pending&&currentChat().messages.some(m=>m.role==='assistant'&&m.content==='Итоговый **ответ**')");
 check(await evaluate("!document.querySelector('.chat-live-answer')&&currentChat().messages.filter(m=>m.role==='assistant').length===1&&document.querySelector('.conversation-message.assistant strong')"),'one final rendered answer');
 check(await evaluate("!document.querySelector('.chat-info').checkVisibility()"),'no composer status after completion');
 check(await evaluate("document.querySelector('.conversation-message.assistant .chat-message-stats')?.textContent==='8 токенов · Генерация: 1.0 с'&&syncSnapshot()[0].messages.at(-1).stats.tokens===8"),'response owns exact stats and sync metadata');
 check(await evaluate("currentChat().status.includes('лимита токенов')&&document.querySelector('.chat-output-limit')?.textContent.includes('Продолжи')&&syncSnapshot()[0].messages.at(-1).outputTruncated===true"),'length-limited answer is visibly marked and included in sync');
 await send('Page.reload');await until("document.documentElement?.dataset.boot==='ready'&&document.querySelector('.conversation-log')");check(await evaluate("currentChat().id==="+JSON.stringify(chat)+"&&currentChat().messages.filter(m=>m.role==='assistant').length===1"),'final remains once after reload');check(await evaluate("currentChat().messages.at(-1).outputTruncated===true&&!!document.querySelector('.chat-output-limit')"),'length warning survives reload');
 check(await evaluate("document.querySelector('.conversation-message.assistant .chat-message-stats')?.textContent==='8 токенов · Генерация: 1.0 с'"),'stats survive reload');
 check(await evaluate("document.querySelector('.conversation-message.user .message-head strong')?.textContent==='Fixture laptop'&&syncSnapshot()[0].messages[0].origin==='Fixture laptop'"),'device origin survives reload and sync');
 for(const width of [320,390]){await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});await wait(200);check(await evaluate("(()=>{const b=document.querySelector('.chat-continue-answer'),r=b.getBoundingClientRect();return r.height>=44&&r.left>=0&&r.right<=window.innerWidth&&document.documentElement.scrollWidth<=window.innerWidth})()"),'continuation fits mobile '+width)}await send('Emulation.clearDeviceMetricsOverride');await wait(200);
 await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.value='Keep this draft';t.dispatchEvent(new Event('input'));document.querySelector('.chat-continue-answer').click();return true})()");check(await evaluate("currentChat().draft==='Keep this draft'&&document.querySelector('.chat-composer textarea').value==='Keep this draft'"),'continuation preserves existing draft');
 await until("document.querySelector('.confirm-card')");await evaluate("document.querySelector('.confirm-card .ghost').click();true");await until("!document.querySelector('.confirm-card')");
 await evaluate("document.querySelector('.chat-continue-answer').click();true");await until("document.querySelector('.confirm-card')");await evaluate("document.querySelector('.confirm-card .danger').click();true");await until("currentChat().draft.includes('Продолжи с места остановки.')");check(await evaluate("currentChat().draft.startsWith('Keep this draft')&&currentChat().messages.length===2&&!currentChat().pending"),'confirmed continuation appends to draft without sending');
 await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.value='';t.dispatchEvent(new Event('input'));document.querySelector('.chat-continue-answer').click();return true})()");check(await evaluate("currentChat().draft==='Продолжи с места остановки.'&&document.querySelector('.chat-composer textarea').value===currentChat().draft&&currentChat().messages.length===2&&!currentChat().pending"),'continuation prepares draft without sending');check(posts===1,'no implicit generation on continue');
 await evaluate("(()=>{currentChat().chatMode='online';activeChatView.update();return true})()");check(await evaluate("!document.querySelector('.chat-continue-answer')&&document.querySelector('.chat-output-limit').textContent.includes('не получает историю')"),'online mode does not imply sending previous context');
 await evaluate("(()=>{currentChat().chatMode='chat';activeChatView.update();return true})()");
 await evaluate("document.querySelector('.history-new-chat').click();true");await until("currentChat().messages.length===0");
 await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');window.calcSelectedModel=currentChat().model;t.value='17+25';t.dispatchEvent(new Event('input'));document.querySelector('.send-button').click();return true})()");await until("currentChat().pending&&currentChat().jobId");const calc=[...jobs.values()].at(-1);assert.equal(received.at(-1).useExactCalculator,true);calc.model='local-exact-calculator';calc.result={text:'42',planSource:'calculator'};calc.state='done';await until("!currentChat().pending&&currentChat().messages.some(m=>m.role==='assistant'&&m.model==='local-exact-calculator'&&m.content==='42')");check(await evaluate("currentChat().model===window.calcSelectedModel&&currentChat().status.includes('Вычислено точно')"),'calculator labels actual engine, preserves selected model');
 await evaluate("document.querySelector('.composer-plus').click();document.querySelector('.composer-calculator').click();true");check(await evaluate("getSetting('studioExactCalculator')==='off'"),'calculator can be disabled');
 await evaluate("document.querySelector('.history-new-chat').click();true");await until("currentChat().messages.length===0");
 await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.value='Synthetic interrupted response';t.dispatchEvent(new Event('input'));document.querySelector('.send-button').click();return true})()");await until("currentChat().pending&&currentChat().jobId");const stopped=[...jobs.values()].at(-1);stopped.live={revision:1,phase:'answering',text:'Visible partial fixture',model:'fixture-model'};await until("document.querySelector('.chat-live-text')?.textContent==='Visible partial fixture'");await evaluate("document.querySelector('.stop-button').click();true");await until("!currentChat().pending&&currentChat().messages.at(-1)?.outputInterrupted==='cancelled'");check(await evaluate("currentChat().messages.at(-1).content==='Visible partial fixture'&&document.querySelector('.chat-output-interrupted')?.textContent.includes('сохранена')&&syncSnapshot()[0].messages.at(-1).outputInterrupted==='cancelled'"),'stop saves shown partial with warning and sync metadata');
 await send('Page.reload');await until("document.documentElement?.dataset.boot==='ready'&&document.querySelector('.chat-output-interrupted')");check(await evaluate("currentChat().messages.filter(m=>m.role==='assistant').length===1&&currentChat().messages.at(-1).outputInterrupted==='cancelled'"),'partial answer survives reload once');
 for(const [prompt,kind] of [['Сделай фото кота','workflow'],['Создай видео леса','workflow'],['Построй график функции y=x^2','chat'],['Объясни, как создать фото','chat']]){
  await evaluate("document.querySelector('.history-new-chat').click();true");await until("currentChat().messages.length===0");
  await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.value="+JSON.stringify(prompt)+";t.dispatchEvent(new Event('input'));document.querySelector('.send-button').click();return true})()");
  await until("currentChat().pending&&currentChat().jobId");const j=[...jobs.values()].at(-1);assert.equal(j.kind,kind,prompt);
  if(kind==='workflow')assert.equal(received.at(-1).userPrompt,prompt);else if(prompt.startsWith('Построй'))assert.equal(received.at(-1).visualIntent,'chart');
  j.state='done';j.result={text:'Synthetic route result'};await until("!currentChat().pending&&currentChat().messages.at(-1)?.role==='assistant'");
  check(await evaluate("document.querySelector('.chat-work-mode').value==='chat'"),'auto routing preserves chat mode '+prompt);
 }
 const previousPosts=posts;
 await evaluate("document.querySelector('.history-new-chat').click();true");await until("currentChat().messages.length===0");
 await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.value='Построй 3D график z=x^2+y^2';t.dispatchEvent(new Event('input'));document.querySelector('.send-button').click();return true})()");
 await until("!currentChat().pending&&document.querySelector('.chart3d-form')");assert.equal(posts,previousPosts);
 check(await evaluate("currentChat().messages.at(-1).model==='local-exact-calculator'&&document.querySelector('.chart3d-equation input').value==='x^2+y^2'"),'exact 3D surface rendered without model');
 await evaluate("(()=>{const i=document.querySelector('.chart3d-equation input');i.value='x*y';document.querySelector('.chart3d-form').requestSubmit();return true})()");await until("currentChat().messages.at(-1).content.includes('x*y')");
 await send('Page.reload');await until("document.documentElement?.dataset.boot==='ready'&&document.querySelector('.chart3d-equation input')?.value==='x*y'");check(true,'3D formula edit persisted');
 await evaluate("document.querySelector('.history-new-chat').click();true");await until("currentChat().messages.length===0");await evaluate("document.querySelector('.composer-plus').click();true");check(await evaluate("document.querySelector('.composer-chart-menu').checkVisibility()&&!document.querySelector('.composer-manual-chart').checkVisibility()&&!document.querySelector('.composer-manual-chart3d').checkVisibility()"),'one graph menu in composer');
 await evaluate("document.querySelector('.composer-chart-menu').click();true");check(await evaluate("document.querySelector('.composer-manual-chart').checkVisibility()&&document.querySelector('.composer-manual-chart3d').checkVisibility()"),'both graph editors available in submenu');
 await evaluate("document.querySelector('.composer-manual-chart3d').click();true");await until("document.querySelector('.chart3d-equation input')");check(posts===previousPosts,'manual 3D editor without model job');
 await evaluate("document.querySelector('.history-new-chat').click();true");await until("currentChat().messages.length===0");await evaluate("document.querySelector('.composer-plus').click();document.querySelector('.composer-chart-menu').click();document.querySelector('.composer-manual-chart').click();true");await until("document.querySelector('.chart-equation-input')");
 await evaluate("(()=>{const i=document.querySelector('.chart-equation-input');i.value='x^2-4';i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return true})()");await until("currentChat().messages.at(-1).content.includes('x^2-4')");
 await send('Page.reload');await until("document.documentElement?.dataset.boot==='ready'&&document.querySelector('.chart-equation-input')?.value==='x^2-4'");check(posts===previousPosts,'manual 2D chart edited and persisted without job');
  await wait(350);await evaluate("window.beforeNotice=document.querySelector('.chat-composer').getBoundingClientRect().toJSON();currentChat().error='Synthetic timeout';currentChat().retry=true;activeChatView.update();true");await until("document.querySelector('.chat-notice').checkVisibility()");
 await wait(250);const noticeLayout=await evaluate("(()=>{const a=document.querySelector('.chat-composer').getBoundingClientRect(),n=document.querySelector('.chat-notice').getBoundingClientRect();return {height:a.height,top:a.top,beforeHeight:beforeNotice.height,beforeTop:beforeNotice.top,bannerBottom:n.bottom,bannerTop:n.top,bannerHeight:n.height,noticeStyle:getComputedStyle(document.querySelector('.chat-notice')).position,actualTop:document.querySelector('.chat-notice').style.top,offset:document.querySelector('.chat-notice').offsetParent?.getBoundingClientRect().toJSON(),toolbar:document.querySelector('.chat-toolbar').getBoundingClientRect().toJSON(),retry:document.querySelector('.chat-notice button:not(.chat-notice-close)').checkVisibility(),inside:!!document.querySelector('.chat-composer .chat-info')}})()");check(noticeLayout.bannerTop>=noticeLayout.top-1&&noticeLayout.bannerBottom<=noticeLayout.top+noticeLayout.height+1&&noticeLayout.retry&&noticeLayout.inside&&noticeLayout.noticeStyle!=='absolute','error and retry stay within composer and do not overlay history: '+JSON.stringify(noticeLayout));
 await evaluate("document.querySelector('.chat-notice-close').click();activeChatView.update();true");check(await evaluate("!document.querySelector('.chat-notice').checkVisibility()"),'dismissed error remains hidden until changed');
 // A real service error is part of the editor in both themes and every
 // screen size; controls, textarea and winter decoration remain separate.
 for(const [width,light] of [[1440,false],[768,true],[390,false],[320,true]]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:width===1440?900:844,mobile:width<900,deviceScaleFactor:1});
   await evaluate("document.documentElement.classList.toggle('light',"+light+");currentChat().error='Synthetic error at "+width+"';activeChatView.update();true");await wait(180);
   check(await evaluate("(()=>{const c=document.querySelector('.chat-composer'),n=c.querySelector('.studio-composer-notice'),b=c.getBoundingClientRect(),r=n.getBoundingClientRect(),d=c.querySelector('.composer-controls').getBoundingClientRect(),t=n.querySelector('.chat-info');return n.checkVisibility()&&t.getAttribute('aria-live')==='assertive'&&t.getAttribute('role')==='alert'&&r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1&&r.bottom<=d.top+1&&document.documentElement.scrollWidth<=innerWidth+1&&n.querySelector('.studio-composer-notice-retry').checkVisibility()&&!document.querySelector('.conversation-log .studio-composer-notice')})()"),'inline error and retry nonoverlapping at '+width+' light='+light);
   await fs.writeFile(path.join(temp,'chat-inline-error-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,mobile:false,deviceScaleFactor:1});
 await evaluate("document.documentElement.classList.remove('light');currentChat().error='';currentChat().retry=false;activeChatView.update();toast('Synthetic persistent action error',true);toast('Synthetic neutral feedback');true");
 await wait(6800);
 check(await evaluate("document.querySelector('.chat-composer .chat-info').textContent==='Synthetic persistent action error'&&document.querySelector('.chat-composer .chat-info').getAttribute('role')==='alert'&&!document.querySelector('.studio-toast-stack')"),'critical action error survives timer and a neutral notification');
 await evaluate("document.querySelector('.chat-notice-close').click();true");
 check(await evaluate("!document.querySelector('.chat-notice').checkVisibility()"),'explicit dismiss clears critical feedback');
 await evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{}}});document.querySelector('.conversation-message .copy-button').click();true");
 await until("document.querySelector('.chat-composer .chat-info')?.textContent.length>0");
 check(await evaluate("document.querySelector('.chat-composer .studio-composer-notice[data-kind=feedback]').checkVisibility()&&document.querySelectorAll('.chat-composer .studio-composer-notice').length===1&&!document.querySelector('.studio-toast-stack')"),'actual copy feedback replaces composer slot, no global toast');
 await evaluate("document.querySelector('.chat-notice-close').click();true");

 await evaluate("currentChat().messages.at(-1).context={photoGrounding:{verified:true,transcription:'x^2 - 5*x + 6 = 0'},attachments:[{visual:true,ocr:'no-text',via:'vision-transcription',recognizedBy:'Fixture 4B',secondRecognizedBy:'Fixture 0.8B',verified:true,verification:'two-vision',ocrDiffered:false}]};render();true");
 check(await evaluate("document.querySelector('.photo-grounding-evidence pre').textContent==='x^2 - 5*x + 6 = 0'&&document.querySelector('.attachment-receipt').textContent.includes('OCR не смог прочитать')"),'photo evidence and independent vision readers shown');
 await send('Page.reload');await until("document.documentElement?.dataset.boot==='ready'&&document.querySelector('.photo-grounding-evidence')");check(await evaluate("document.querySelector('.photo-grounding-evidence pre').textContent==='x^2 - 5*x + 6 = 0'"),'photo evidence survives refresh');
 const prepared=await evaluate("(async()=>{const c=document.createElement('canvas');c.width=2400;c.height=1200;const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.fillStyle='black';g.font='72px sans-serif';g.fillText('x^2 - 5x + 6 = 0',30,120);const blob=await new Promise(r=>c.toBlob(r,'image/png'));const frame=await imageFrame(new File([blob],'fixture.png',{type:'image/png'}));return {width:frame.width,height:frame.height,bytes:encodeChatFrame(frame).length}})()");check(prepared.width===1800&&prepared.height===900&&prepared.bytes<=6*1024*1024,'still image retains higher bounded resolution');
 check(errors.length===0,'no uncaught runtime errors');
 console.log(JSON.stringify({passed:true,checks,posts,errors}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
