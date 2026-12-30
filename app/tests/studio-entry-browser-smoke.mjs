import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-entry-smoke-')),profile=path.join(temp,'profile');
let child,ws,mode='ok',checks=0;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=10000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
function check(condition,label){assert.ok(condition,label);checks++}
const files=new Set(await fs.readdir(publicDir));
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf'};
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'),p=url.pathname;
 const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
 if(p==='/v1/auth/session'){if(req.method==='POST' && req.headers.authorization==='Bearer fixture-session'){res.setHeader('Set-Cookie','__Secure-studio_session=fixture-session; Path=/v1; HttpOnly; Secure; SameSite=Strict; Max-Age=7776000');return reply(200,{authenticated:true,role:'owner',remembered:true})}if(req.method==='GET')return reply(200,{authenticated:!!req.headers.cookie?.includes('__Secure-studio_session=fixture-session'),role:'owner',remembered:true});return reply(200,{authenticated:false})}
 if(p==='/v1/models'){await wait(850);if(mode==='offline')return reply(503,{error:'fixture offline'});if(mode==='invalid')return reply(401,{error:'fixture invalid'});return reply(200,{data:[]})}
 if(p==='/v1/system/status')return reply(200,{gpu:null,ram:{used:4000000000,total:16000000000},models:0,total:0,queue:0,running:false});
 if(p==='/v1/jobs')return reply(200,[]);
 if(p==='/v1/speech/voices'){
 const packages=JSON.parse(await fs.readFile(new URL('../speech-voices.json',import.meta.url),'utf8')).packages;
 const groups=packages.map(p=>({engine:p.engine,label:p.label,language:p.language,voices:(p.voices??Array.from({length:p.range.end-p.range.start+1},(_,i)=>({id:p.range.prefix+i,label:p.range.labelPrefix+' '+String(i+1).padStart(3,'0')}))).map(v=>({id:v.id,label:v.label,language:p.language,engine:p.engine}))}));
 return reply(200,{groups,total:groups.reduce((n,g)=>n+g.voices.length,0)});

 }
 if(p.startsWith('/v1/'))return reply(200,{projects:[],files:[],data:[]});
 const f=p==='/'?'index.html':p.slice(1);if(!files.has(f)||f.includes('/')){res.writeHead(404);res.end();return}
 try{res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(await fs.readFile(path.join(publicDir,f)))}catch{res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');
 const errors=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text||'runtime exception')});
 await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 check(await evaluate("getComputedStyle(document.querySelector('#login')).visibility==='visible'&&getComputedStyle(document.querySelector('#startup-screen')).display==='none'"),'fresh login appears');
 await evaluate("sessionStorage.setItem('localAIKey','fixture-session');sessionStorage.setItem('localAIChatHistory.v2',JSON.stringify([{id:'audit-entry',title:'Fixture history',messages:[{role:'user',content:'Audit marker 42'}],draft:'Unsaved test draft'}]));sessionStorage.setItem('localAIActiveChat','audit-entry');sessionStorage.setItem('localAIPage.v1',JSON.stringify({page:'charts',scroll:0}));true");
 await send('Page.reload');
 await until("document.documentElement.dataset.boot==='recovering'&&getComputedStyle(document.querySelector('#startup-screen')).display==='grid'");
 check(await evaluate("getComputedStyle(document.querySelector('#login')).visibility==='hidden'&&getComputedStyle(document.querySelector('#shell')).visibility==='hidden'"),'no login or home flash on reload');
 await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell').dataset.page==='chat'");
 check(await evaluate("!document.querySelector('#shell').classList.contains('hidden')&&document.querySelector('#login').classList.contains('hidden')"),'legacy graph editor route migrates to chat');
 await evaluate("go('image');go('jobs');true");
 await send('Page.reload');
 await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell').dataset.page==='jobs'");
 check(await evaluate("jobsReturn?.page==='image'"),'restored queue return target');
 await evaluate("closeJobs();true");
 check(await evaluate("document.querySelector('#shell').dataset.page==='image'"),'queue returns to original section');
 mode='offline';await send('Page.reload');
 await until("document.querySelector('#startup-screen')?.dataset.state==='error'");
 check(await evaluate("sessionStorage.getItem('localAIKey')==='fixture-session'&&JSON.parse(sessionStorage.getItem('localAIChatHistory.v2')||'[]').some(c=>c.id==='audit-entry'&&c.messages.some(m=>m.content==='Audit marker 42')&&c.draft==='Unsaved test draft')"),'temporary outage preserves credentials and history in same tab');
 check(await evaluate("getComputedStyle(document.querySelector('#login')).visibility==='hidden'&&getComputedStyle(document.querySelector('#startup-actions')||document.querySelector('.startup-actions')).display!=='none'"),'retry screen, no false login');
 const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'offline.png'),Buffer.from(shot.data,'base64'));
 mode='ok';await evaluate("document.querySelector('#startup-retry').click();true");
 await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell').dataset.page==='image'");
 check(await evaluate("document.querySelector('#login').classList.contains('hidden')"),'retry opens original section');
 await evaluate("const toggle=document.querySelector('#studio-nav-group-media');if(toggle?.getAttribute('aria-expanded')==='false')toggle.click();true");await until("document.querySelector('#studio-nav-group-media')?.getAttribute('aria-expanded')==='true'");
 await evaluate("window.__returnFocus=document.querySelector('button[data-page=image]');__returnFocus.focus();if(document.activeElement!==__returnFocus)throw Error('Fixture launch control did not receive focus');window.__confirmed=null;confirmAction('Тест подтверждения','Только искусственные данные').then(v=>window.__confirmed=v);true");
 await until("document.querySelector('.confirm-card')&&document.activeElement.textContent==='Отмена'");
 check(await evaluate("(()=>{const d=document.querySelector('.confirm-card');return document.getElementById(d.getAttribute('aria-labelledby')).textContent==='Тест подтверждения'&&document.getElementById(d.getAttribute('aria-describedby')).textContent==='Только искусственные данные'})()"),'confirmation accessible name and description');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9,modifiers:8});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9,modifiers:8});
 check(await evaluate("document.activeElement.textContent==='Подтвердить'"),'Shift+Tab wraps within confirmation');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
 check(await evaluate("document.activeElement.textContent==='Отмена'"),'Tab wraps within confirmation');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await until("window.__confirmed===false&&!document.querySelector('.confirm-card')");await until("document.activeElement===window.__returnFocus");check(await evaluate("document.activeElement===window.__returnFocus"),'Esc closes and restores previous focus');
 // Local safety is a direct composer control in every chat mode. The entire
 // fixture runs with a temporary browser profile and a mock local server.
 await evaluate("go('chat');true");await until("document.querySelector('.composer-safety-direct')?.offsetWidth>0");
 check(await evaluate("Array.from(document.querySelector('.chat-work-mode').options).map(o=>o.value).join(',')==='chat,quick,deep'"),'only three modes in selector');
 for(const mode of ['chat','quick','deep']){
   await evaluate("(()=>{const s=document.querySelector('.chat-work-mode');s.value="+JSON.stringify(mode)+";s.dispatchEvent(new Event('change'));return true})()");
   check(await evaluate("document.querySelector('.composer-safety-direct').offsetWidth>0&&document.querySelector('.composer-safety-direct').getAttribute('aria-pressed')==='true'"),'direct safety control in '+mode);
 }
 await evaluate("document.querySelector('.composer-safety-direct').click();true");await until("document.querySelector('.confirm-card')");await evaluate("document.querySelector('.confirm-card .ghost').click();true");await until("!document.querySelector('.confirm-card')");
 check(await evaluate("localSafeMode()&&document.querySelector('.composer-safety-direct').getAttribute('aria-pressed')==='true'"),'cancel leaves local safety enabled');
 await evaluate("document.querySelector('.composer-safety-direct').click();true");await until("document.querySelector('.confirm-card')");await evaluate("document.querySelector('.confirm-card .danger').click();true");await until("document.querySelector('.composer-safety-direct').getAttribute('aria-pressed')==='false'");
 check(await evaluate("!localSafeMode()&&document.querySelector('.composer-safety-direct').getAttribute('aria-pressed')==='false'"),'confirmed switch updates local preference');
 await evaluate("go('home');true");await until("document.querySelector('#shell').dataset.page==='home'");
 check(await evaluate("!document.querySelector('#safe-mode-button,.composer-safety-direct')"),'overview has no safety control');
 check(await evaluate("getComputedStyle(document.querySelector('.status-chip')).display==='none'"),'healthy server badge is hidden');
 check(await evaluate("(()=>{const e=document.querySelector('.status-chip');e.classList.add('offline');const visible=getComputedStyle(e).display!=='none';e.classList.remove('offline');return visible})()"),'offline warning remains visible on overview');
 check(await evaluate("!document.querySelector('#secret-panel-button')"),'no secret button on overview');
 await evaluate("go('devices');true");await until("document.querySelector('.sd-root #secret-panel-button')");
 check(await evaluate("(()=>{const b=document.querySelector('.sd-refresh'),s=getComputedStyle(b);return s.whiteSpace==='nowrap'&&b.scrollWidth<=b.clientWidth+1&&!!document.querySelector('.sd-key-settings #secret-panel-button')})()"),'devices refresh does not wrap and secret button is in key settings');
 await evaluate("go('image');true");await until("document.querySelector('#shell').dataset.page==='image'");
 check(await evaluate("!document.querySelector('#safe-mode-button,.composer-safety-direct')"),'media tool has no safety control');
 await evaluate("go('speech');true");await until("document.querySelector('.speech-submit-row .creative-run')");
 check(await evaluate("!document.querySelector('.creative-submit-panel,.creative-submit-note')&&document.querySelector('.speech-submit-row .creative-run').textContent.includes('Озвучить')"),'speech retains compact action without redundant block');
 check(await evaluate("document.querySelector('.creative-fields').innerText.includes('(голос: Айдар)')"),'voice marker guidance present');
 await evaluate("document.querySelector('.speech-submit-row').closest('.creative-fields').querySelector('textarea.creative-prompt').value='Привет';document.querySelector('.studio-media-marker-row button').click();true");
 await until("document.querySelector('[data-marker-option=baya]')");await evaluate("document.querySelector('[data-marker-option=baya]').click();true");
 check(await evaluate("document.querySelector('textarea.creative-prompt').value==='(голос: baya) Привет'"),'speech marker inserts a real voice directive');
 await evaluate("(()=>{document.querySelector('textarea.creative-prompt').value='Hello there';document.querySelector('.studio-media-marker-row button').click();return true})()");
 await until("document.querySelectorAll('.studio-marker-voice-group').length===3");
 check(await evaluate("document.querySelectorAll('.studio-marker-voice-group[open]').length===1&&document.querySelectorAll('.studio-marker-voice-group button[data-marker-option]').length===152"),'voice catalog groups collapsed by default');
 await evaluate("(()=>{const s=document.querySelector('.studio-marker-search');s.value='en_117';s.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 check(await evaluate("document.querySelectorAll('.studio-marker-voice-group button').length===1&&document.querySelector('[data-marker-option=en_117]').getBoundingClientRect().height>0"),'voice search filters 152 voices');
 await evaluate("document.querySelector('[data-marker-option=en_117]').click();true");
 check(await evaluate("document.querySelector('textarea.creative-prompt').value==='(голос: en_117) Hello there'&&document.querySelector('[aria-label=\"Язык озвучки\"]').value==='en'&&document.querySelector('[aria-label=\"Режим озвучки\"]').value==='natural'"),'English marker chooses English natural speech in dedicated tool');

 await evaluate("go('chat');true");await until("document.querySelector('.composer-safety-direct')?.getAttribute('aria-pressed')==='false'");
 await evaluate("(()=>{const s=document.querySelector('.chat-work-mode');s.value='chat';s.dispatchEvent(new Event('change'));const p=document.querySelector('.chat-composer textarea');window.__markerOriginalDraft=p.value;p.value='Белый кот';p.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.chat-composer .studio-marker-trigger').click();return true})()");
 await until("document.querySelector('[data-marker-category=image]')");
 await wait(220);const markerPosition=await evaluate("(()=>{const p=document.querySelector('.studio-marker-popup:not(.hidden)'),b=document.querySelector('.composer-media-marker'),r=b.getBoundingClientRect(),m=p.getBoundingClientRect();return {hidden:b.hidden,anchor:p.dataset.markerAnchor,placement:p.dataset.markerPlacement,markerLeft:r.left,popupLeft:m.left,popupRight:m.right,viewport:innerWidth}})()");check(!markerPosition.hidden&&markerPosition.anchor==='floating'&&(Math.abs(markerPosition.popupLeft-markerPosition.markerLeft)<=2||Math.abs(markerPosition.popupRight-markerPosition.markerLeft+8)<=2||markerPosition.popupLeft<=9||markerPosition.popupRight>=markerPosition.viewport-9),'manual media opens from the same floating marker '+JSON.stringify(markerPosition));await evaluate("document.querySelector('[data-marker-category=image]').click();true");
 await until("document.querySelector('[data-marker-option=Акварель]')");await evaluate("document.querySelector('[data-marker-option=Акварель]').click();true");
 check(await evaluate("document.querySelector('.chat-composer textarea').value.includes('Создай изображение: Белый кот')&&document.querySelector('.chat-composer textarea').value.includes('Стиль: Акварель')"),'chat media marker inserts action and style');
 check(await evaluate("chatExecutionMode(currentChat(),document.querySelector('.chat-composer textarea').value)==='quick'"),'normal chat routes marked media to quick workflow');
 check(await evaluate("(()=>{const b=document.querySelector('.composer-media-marker'),r=b.getBoundingClientRect(),g=b.querySelector('svg').getBoundingClientRect(),c=document.querySelector('.chat-composer').getBoundingClientRect();return !!b.closest('.studio-composer-rail')&&r.right<=c.left&&g.left>=r.left&&g.right<=r.right&&Math.abs((g.top+g.bottom)-(r.top+r.bottom))<=3&&getComputedStyle(b.querySelector('.studio-marker-label')).display==='none'})()"),'desktop marker lives outside composer in shared rail');
 check(await evaluate("(()=>{const b=document.querySelector('.composer-media-marker').getBoundingClientRect(),r=document.querySelector('.studio-composer-rail').getBoundingClientRect(),c=document.querySelector('.chat-composer').getBoundingClientRect();return Math.abs(r.height-c.height)<=2&&Math.abs(b.height-r.height)<=2})()"),'isolated media button fills the entire composer height');
 await evaluate("(()=>{const p=document.querySelector('.chat-composer textarea');p.value='Озвучь Привет, мир';p.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 await until("!document.querySelector('.studio-auto-marker').hidden");
 check(await evaluate("document.querySelector('.studio-auto-marker').getAttribute('aria-label').includes('Озвучка')"),'typing speech intent shows contextual marker');
 await evaluate("document.querySelector('.studio-auto-marker').click();true");await until("document.querySelector('[data-marker-option=baya]')");
 check(await evaluate("!document.querySelector('[data-marker-category=image]')&&document.querySelector('.studio-auto-hint').textContent.includes('Озвучка')"),'auto marker opens directly to voice selection');
 await evaluate("document.querySelector('[data-marker-option=baya]').click();true");
 check(await evaluate("document.querySelector('.chat-composer textarea').value==='Озвучь: (голос: baya) Привет, мир'&&document.querySelector('.studio-auto-marker').hidden"),'chosen voice preserves literal text and dismisses suggestion');
 await evaluate("(()=>{const p=document.querySelector('.chat-composer textarea');p.value='Озвучь Привет, мир';p.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.chat-composer .studio-marker-trigger').click();return true})()");
 await until("document.querySelector('[data-marker-category=speech]')");await evaluate("document.querySelector('[data-marker-category=speech]').click();true");
 await until("document.querySelector('.studio-marker-search')");
 await evaluate("(()=>{const s=document.querySelector('.studio-marker-search');s.value='Александр';s.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 check(await evaluate("document.querySelectorAll('.studio-marker-voice-group button').length===1&&document.querySelector('[data-marker-option=ru_alexandr]').getBoundingClientRect().height>0"),'Russian voice search works in ordinary chat');
 await evaluate("document.querySelector('[data-marker-option=ru_alexandr]').click();true");
 check(await evaluate("document.querySelector('.chat-composer textarea').value==='Озвучь: (голос: ru_alexandr) Привет, мир'&&chatExecutionMode(currentChat(),document.querySelector('.chat-composer textarea').value)==='quick'"),'new Russian marker submits actual speech workflow from chat');

 // Regression: a second command gets its own suggestion and never changes the first voice.
 await evaluate("(()=>{const p=document.querySelector('.chat-composer textarea');p.value='Озвучь: (голос: baya) Привет!\\nозвучь';p.setSelectionRange(p.value.length,p.value.length);p.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 await until("!document.querySelector('.studio-auto-marker').hidden");
 check(await evaluate("document.querySelector('.studio-auto-marker').title.includes('фрагмент 2')"),'second command offers its own voice immediately');
 await evaluate("document.querySelector('.studio-auto-marker').click();true");await until("document.querySelector('[data-marker-option=aidar]')");
 await evaluate("document.querySelector('[data-marker-option=aidar]').click();true");
 check(await evaluate("document.querySelector('.chat-composer textarea').value==='Озвучь: (голос: baya) Привет!\\nОзвучь: (голос: aidar) '&&document.querySelector('.studio-auto-marker').hidden"),'voice assignment edits only current block');
 await evaluate("(()=>{const p=document.querySelector('.chat-composer textarea');p.value+='Ответ. () Не озвучивать.\\nозвучь Третий.';p.setSelectionRange(p.value.length,p.value.length);p.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 await until("!document.querySelector('.studio-auto-marker').hidden");
 check(await evaluate("document.querySelector('.studio-auto-marker').title.includes('фрагмент 3')"),'a third command is independently suggested after closing delimiter');
 await evaluate("document.querySelector('.studio-auto-marker').click();true");await until("document.querySelector('[data-marker-option=xenia]')");
 await evaluate("document.querySelector('[data-marker-option=xenia]').click();true");
 check(await evaluate("window.StudioChatIntent.speechLiteral(document.querySelector('.chat-composer textarea').value)==='(голос: baya) Привет!\\n(голос: aidar) Ответ.\\n(голос: xenia) Третий.'"),'literal payload excludes stop marker and comments');
 await evaluate("(()=>{const p=document.querySelector('.chat-composer textarea');p.value='Озвучь: (голос: baya) Привет!\\nНе озвучивать это.';p.setSelectionRange(p.value.length,p.value.length);p.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 check(await evaluate("document.querySelector('.studio-auto-marker').hidden&&window.StudioChatIntent.speechLiteral(document.querySelector('.chat-composer textarea').value)==='(голос: baya) Привет!'"),'plain next paragraph is not spoken');
 await evaluate("(()=>{const p=document.querySelector('.chat-composer textarea');p.value='Создай изображение кота';p.dispatchEvent(new Event('input',{bubbles:true}));return true})()");await until("!document.querySelector('.studio-auto-marker').hidden");await evaluate("document.querySelector('.studio-auto-marker').click();true");await until("document.querySelector('.studio-marker-dismiss')");await evaluate("document.querySelector('.studio-marker-dismiss').click();true");
 check(await evaluate("document.querySelector('.studio-auto-marker').hidden&&document.querySelector('.chat-composer textarea').value==='Создай изображение кота'"),'declining suggestion leaves prompt unchanged');
 await evaluate("(()=>{const p=document.querySelector('.chat-composer textarea');p.value+=' в лесу';p.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 check(await evaluate("document.querySelector('.studio-auto-marker').hidden"),'dismissed task does not nag while typing');
 await evaluate("(()=>{const p=document.querySelector('.chat-composer textarea');p.value='Как создать изображение?';p.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 check(await evaluate("document.querySelector('.studio-auto-marker').hidden"),'explanation is not an automatic media task');
 await evaluate("(()=>{const p=document.querySelector('.chat-composer textarea');p.value=window.__markerOriginalDraft;p.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 await evaluate("document.querySelector('.composer-safety-direct').click();true");await until("localSafeMode()&&document.querySelector('.composer-safety-direct').getAttribute('aria-pressed')==='true'");
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:680,deviceScaleFactor:1,mobile:true});await wait(180);
 check(await evaluate("document.querySelector('.composer-safety-direct').offsetWidth>0&&document.documentElement.scrollWidth<=innerWidth+2"),'safety control fits 320px layout');
 check(await evaluate("(()=>{const b=document.querySelector('.composer-media-marker'),r=b.getBoundingClientRect();return getComputedStyle(b.querySelector('.studio-marker-label')).display==='none'&&r.width>=44&&r.height>=44&&document.documentElement.scrollWidth<=innerWidth+2})()"),'mobile marker is a compact accessible icon without overflow');
 await evaluate("document.querySelector('.composer-collapse').click();true");await until("document.querySelector('.chat-composer').classList.contains('input-collapsed')");check(await evaluate("document.querySelector('.composer-safety-direct').offsetWidth>0"),'safety visible when composer collapsed');
 await evaluate("document.querySelector('.composer-collapse').click();true");await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await evaluate("go('image');true");
 await evaluate("toast('Ошибка тестового запроса',true);true");
 check(await evaluate("document.querySelector('.studio-toast-stack').getBoundingClientRect().top<80"),'toast appears at top');
 check(await evaluate("document.querySelector('.studio-toast[role=alert]')?.innerText.includes('Ошибка тестового запроса')"),'error accessible');
 await evaluate("document.querySelector('.toast-close').click();true");
 check(await evaluate("!document.querySelector('.studio-toast')"),'toast close');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:680,deviceScaleFactor:1,mobile:true});
 mode='offline';await send('Page.reload');
 await until("document.querySelector('#startup-screen')?.dataset.state==='error'");
 check(await evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+2&&getComputedStyle(document.querySelector('.startup-line span')).animationName==='none'"),'320px and reduced motion');
 mode='invalid';await evaluate("document.querySelector('#startup-retry').click();true");
 await until("document.documentElement.dataset.boot==='ready'&&!document.querySelector('#login').classList.contains('hidden')");
 check(await evaluate("!sessionStorage.getItem('localAIKey')&&JSON.parse(sessionStorage.getItem('localAIChatHistory.v2')||'[]').some(c=>c.id==='audit-entry'&&c.messages.some(m=>m.content==='Audit marker 42')&&c.draft==='Unsaved test draft')"),'invalid key clears credential only');
 mode='ok';await evaluate("document.querySelector('#key').value='fixture-session';document.querySelector('#login-form').requestSubmit();true");
 await until("document.querySelector('#shell').dataset.page==='image'&&!document.querySelector('#shell').classList.contains('hidden')");
 check(await evaluate("sessionStorage.getItem('localAIKey')===null&&localStorage.getItem('studioRememberedLoginV1')==='1'&&!document.cookie.includes('__Secure-studio_session')"),'reauth restores original page');
 check(errors.length===0,'no uncaught runtime errors');
 console.log(JSON.stringify({checks,errors,screenshots:temp}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(500);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 server.closeAllConnections();await new Promise(r=>server.close(r));
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}