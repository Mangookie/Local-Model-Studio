import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-motion-smoke-')),profile=path.join(temp,'profile');
let child,ws;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;}
const fixture=`
 <div id="fixture" style="position:fixed;inset:30px;display:grid;align-content:start;gap:14px;max-width:320px;z-index:2000">
 <button id="primary" style="width:160px;height:44px">Primary</button>
 <nav id="nav" style="width:180px"><button data-page="home" id="navb"><span class="nav-icon">+</span> Home</button></nav>
 <div class="history-row"><button class="history-item" id="history">History</button></div>
 <div class="theme-picker" style="width:150px"><button class="theme-trigger" aria-expanded="true"><span class="theme-chevron">v</span> Theme</button><div class="theme-menu">Theme menu</div></div>
 <div class="workspace page-arrive" id="arrival">Page</div><div class="message-arrival">Message</div>
 <div class="studio-scroll-arrive">Reveal</div><div class="quick-tile" id="tile" style="width:210px;height:145px"><div class="tile-icon">+</div><div class="tile-bottom">Tile</div></div>
 </div><dialog class="chat-model-dialog"><div class="chat-model-list"><button class="chat-model-option" id="option">Model</button></div></dialog>`;
const files=['style.css','projects.css','hooks.css','files-vault.css','studio-charts.css','studio-motion.css'];
const css=await Promise.all(files.map(f=>fs.readFile(path.join(publicDir,f),'utf8')));
let checks=0;function check(condition,label){assert.ok(condition,label);checks++;}
try {
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');
 await evaluate(`(()=>{const vp=document.createElement('meta');vp.name='viewport';vp.content='width=device-width, initial-scale=1';document.head.append(vp);document.body.innerHTML=${JSON.stringify(fixture)};for(const [i,t] of ${JSON.stringify(css)}.entries()){const e=document.createElement('style');e.dataset.i=i;e.textContent=t;document.head.append(e)}return true})()`);
 check((await evaluate("document.querySelector('style[data-i=\"5\"]').sheet.cssRules.length"))>20,'motion css parsed');
 const get=sel=>evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}),s=getComputedStyle(e),b=e.getBoundingClientRect();return {animation:s.animationName,transition:s.transitionProperty,transform:s.transform,outline:s.outlineStyle,width:b.width,height:b.height,x:b.x,y:b.y}})()`);
 check((await get('#arrival')).animation==='studioMotionPage','page arrival');
 check((await get('.studio-scroll-arrive')).animation==='studioMotionReveal','scroll reveal');
 check((await get('.message-arrival')).animation==='studioMotionMessage','message arrival');
 check((await get('.theme-menu')).animation==='studioMotionPopover','theme menu entry');
 await wait(450);
 await evaluate("document.querySelector('.theme-menu').classList.add('hidden');true");
 const primary=await get('#primary');
 const x=primary.x+primary.width/2,y=primary.y+primary.height/2;
 await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
 await wait(130);
 const depressed=await get('#primary');
 check(depressed.transform!=='none'&&depressed.width<primary.width,'primary press feedback');
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});await wait(260);
 check(Math.abs((await get('#primary')).width-primary.width)<.2,'press release restores size');
 const nav=await get('#navb'),nx=nav.x+nav.width/2,ny=nav.y+nav.height/2;
 await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:nx,y:ny});
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x:nx,y:ny,button:'left',clickCount:1});await wait(140);
 check((await get('#navb')).transform==='none','nav press remains in its slot');
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:nx,y:ny,button:'left',clickCount:1});
 await evaluate("document.querySelector('dialog').showModal();true");
 check((await get('dialog')).animation==='studioMotionDialog','model dialog entry');
 await wait(420);
 const opt=await get('#option'),ox=opt.x+opt.width/2,oy=opt.y+opt.height/2;
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x:ox,y:oy,button:'left',clickCount:1});await wait(120);
 check((await get('#option')).transform==='none','model row press does not shift or scale');
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:ox,y:oy,button:'left',clickCount:1});
 await evaluate("document.querySelector('dialog').close();true");
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
 await evaluate("document.documentElement.classList.add('light');true");
 check((await get('#arrival')).animation==='studioMotionPage','mobile light page motion');
 check((await get('#primary')).transition.includes('transform'),'touch release transition');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 check((await get('#arrival')).animation==='none','reduced motion page');
 check((await get('.message-arrival')).animation==='none','reduced motion messages');
 await evaluate("document.querySelector('dialog').showModal();true");
 check((await get('dialog')).animation==='none','reduced motion dialogs');
 check((await get('#primary')).transition==='none','reduced motion transitions');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await evaluate("document.documentElement.classList.add('motion-off');true");
 check((await get('dialog')).animation==='none','application motion-off dialogs');
 check((await get('#primary')).transition==='none','application motion-off transitions');
 // v2 exercises the CSS against stable page class names taken from the actual
 // render functions in app.js, projects.js, files-vault.js, hooks.js and charts.js.
 // Real network data and live gateway are deliberately not needed here.
 await evaluate("document.querySelector('dialog').close();document.documentElement.classList.remove('motion-off');true");
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await send('Emulation.clearDeviceMetricsOverride');
 await send('Emulation.setTouchEmulationEnabled',{enabled:false});
 const pageCases=[
  ['home','<section class="hero-intro">Home</section><div class="quick-grid">Tools</div>','.hero-intro','.quick-grid'],
  ['image','<div class="creative-hero-copy">Hero</div><div class="creative-columns"><section class="creative-composer">Form</section><section class="creative-stage" data-state="working"><span class="creative-state-badge">Working</span><div class="creative-result"><div class="creative-placeholder-icon">Run</div></div></section></div>','.creative-hero-copy','.creative-columns'],
  ['upscale','<div class="creative-hero-copy">Hero</div><div class="creative-columns"><section class="creative-composer">Form</section></div>','.creative-hero-copy','.creative-columns'],
  ['speech','<div class="creative-hero-copy">Hero</div><div class="creative-columns"><section class="creative-composer">Form</section></div>','.creative-hero-copy','.creative-columns'],
  ['ocr','<div class="creative-hero-copy">Hero</div><div class="creative-columns"><section class="creative-composer">Form</section></div>','.creative-hero-copy','.creative-columns'],
  ['transcription','<div class="creative-hero-copy">Hero</div><div class="creative-columns"><section class="creative-composer">Form</section></div>','.creative-hero-copy','.creative-columns'],
  ['video','<div class="creative-hero-copy">Hero</div><div class="creative-columns"><section class="creative-composer">Form</section></div>','.creative-hero-copy','.creative-columns'],
  ['interpolate','<div class="creative-hero-copy">Hero</div><div class="creative-columns"><section class="creative-composer">Form</section></div>','.creative-hero-copy','.creative-columns'],
  ['agent','<div class="agent-hero">Agent</div><div class="agent-columns"><div class="agent-compose">Compose</div><div class="agent-results">Trace</div></div>','.agent-hero','.agent-columns'],
  ['workflow','<div class="workflow-hero">Workflow</div><div class="workflow-columns"><div class="workflow-config">Config</div><div class="workflow-result">Result</div></div>','.workflow-hero','.workflow-columns'],
  ['models','<div class="catalog-hero">Catalog</div><div class="premium-model-grid"><div class="model-card">Model</div></div>','.catalog-hero','.premium-model-grid'],
  ['projects','<div class="px-hero">Projects</div><div class="px-grid"><div class="px-panel">Library</div><div class="px-panel">Detail</div></div>','.px-hero','.px-grid'],
  ['hooks','<div class="lh-hero">Hooks</div><div class="lh-hooks"><div class="lh-hook-card">Hook</div></div>','.lh-hero','.lh-hooks'],
  ['files','<div class="fv-hero">Files</div><div class="fv-summary">Summary</div>','.fv-hero','.fv-summary'],
  ['charts','<div class="chart-intro">Charts</div><div class="chart-editor">Editor</div>','.chart-intro','.chart-editor'],
  ['guide','<div class="guide-hero">Guide</div><div class="guide-grid">Guide</div>','.guide-hero','.guide-grid'],
  ['jobs','<div class="queue-top">Queue</div><div class="job-row">Job</div>','.queue-top',null],
  ['chat','<div class="chat-studio"><div class="chat-main"><div class="chat-log"><div class="chat-empty">New conversation</div></div><div class="chat-composer">Compose</div></div></div>',null,null]
 ];
 await evaluate("document.body.innerHTML='<div id=\"shell\" style=\"position:fixed;inset:0;display:block\"><nav id=\"nav\"><button aria-current=\"page\" data-page=\"home\" class=\"active\"><span class=\"nav-icon\">+</span> Home</button></nav><section id=\"workspace\" class=\"workspace\" style=\"padding:24px\"></section></div>';true");
 const checkedPages=[];
 for(const [name,markup,hero,group] of pageCases){
  await evaluate(`(()=>{const shell=document.querySelector('#shell');shell.dataset.page=${JSON.stringify(name)};document.querySelector('#workspace').innerHTML=${JSON.stringify(markup)};return true})()`);
  if(hero)check((await get(hero)).animation==='studioMotionHero',name+' hero entrance');
  if(group)check((await get(group)).animation==='studioMotionPanel',name+' panel entrance');
  if(name==='chat')check((await get('.chat-empty')).animation==='studioMotionDetail','chat empty entry');
  if(name==='jobs')check((await get('.job-row')).animation==='none','polled queue row does not replay animation');
  if(name==='image'){
   check((await get('.creative-placeholder-icon')).animation==='studioMotionIcon','working indicator');
   await evaluate("document.querySelector('.creative-stage').dataset.state='done';true");
   check((await get('.creative-result')).animation==='studioMotionResult','visual completion');
  }
  checkedPages.push(name);
 }
 await evaluate("document.querySelector('#workspace').innerHTML='<div><div class=\"px-project-menu\">Context</div><div class=\"fv-list\">'+Array.from({length:8},(_,i)=>'<article class=\"fv-file\">'+i+'</article>').join('')+'</div><div class=\"lh-results\">'+Array.from({length:8},(_,i)=>'<article class=\"lh-result\">'+i+'</article>').join('')+'</div><div class=\"chart-data\">Chart table</div><button class=\"workflow-tab\" aria-selected=\"true\">Team</button><div class=\"metric\"><div class=\"meter\"><div></div></div></div><div class=\"process-table\"><table><tbody><tr><td>Process</td></tr></tbody></table></div></div>';true");
 check((await get('.px-project-menu')).animation==='studioMotionDetail','project menu');
 check((await get('.fv-list>.fv-file:nth-child(3)')).animation==='studioMotionDetail','file list stagger');
 check((await get('.fv-list>.fv-file:nth-child(8)')).animation==='none','large file list bounded motion');
 check((await get('.lh-results>.lh-result:nth-child(3)')).animation==='studioMotionDetail','web result stagger');
 check((await get('.lh-results>.lh-result:nth-child(8)')).animation==='none','large web list bounded motion');
 check((await get('.chart-data')).animation==='studioMotionDetail','chart table entry');
 check((await get('.metric .meter>div')).transition.includes('width'),'resource data interpolation');
 check((await get('.process-table tr')).animation==='none','polled process row not animated');
 check((await get('.workflow-tab')).transition.includes('box-shadow'),'mode transition');
 check((await evaluate("getComputedStyle(document.querySelector('#nav button'),'::before').animationName"))==='studioMotionNavRail','selected sidebar rail');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
 await evaluate("document.querySelector('#workspace').innerHTML='<div class=\"creative-hero-copy\">Media</div><div class=\"creative-columns\">Panel</div>';true");
 check((await evaluate("getComputedStyle(document.querySelector('.creative-hero-copy')).animationDuration"))==='0.34s','mobile animation speed');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 check((await get('.creative-hero-copy')).animation==='none','v2 mobile reduced hero');
 check((await get('.creative-columns')).animation==='none','v2 mobile reduced panel');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await evaluate("document.documentElement.dataset.motion='off';true");
 check((await get('.creative-columns')).animation==='none','v2 data motion preference');
 // Compact dialogs reuse the model picker class, but should fit their own
 // content. No real PIN, key or authentication data is put into the fixture.
 await evaluate("delete document.documentElement.dataset.motion;true");
 await send('Emulation.clearDeviceMetricsOverride');
 await send('Emulation.setTouchEmulationEnabled',{enabled:false});
 const secureMarkup='<div class="chat-dialog-head"><div><h3>Secret data</h3><p>Protected access</p></div><button>Close</button></div><p>Choose an item.</p><div class="secret-vault-options"><button class="secret-vault-option">First item<small>Description</small></button><button class="secret-vault-option">Second item<small>Description</small></button></div><form class="secret-vault-form"><strong>Copy selected key</strong><input type="password" placeholder="Empty synthetic field"><button>Copy</button><div class="secret-vault-notice">No test data</div></form>';
 const projectMarkup='<div class="chat-dialog-head"><div><h3>Open folder</h3><p>Open the folder on this device.</p></div><button>Close</button></div><form><label>Enter key<input type="password" placeholder="Empty synthetic field"></label><p class="notice">No test data</p><div class="row"><button>Cancel</button><button>Open</button></div></form>';
 async function dialogWith(kind,markup){
  await evaluate(`(()=>{document.querySelectorAll('dialog').forEach(x=>{x.close();x.remove()});const d=document.createElement('dialog');d.className='chat-model-dialog '+${JSON.stringify(kind)};d.innerHTML=${JSON.stringify(markup)};document.body.append(d);d.showModal();return true})()`);
  await wait(340);
  return geometry();
 }
 async function geometry(){return evaluate("(()=>{const d=document.querySelector('dialog'),r=d.getBoundingClientRect(),s=getComputedStyle(d),opts=d.querySelector('.secret-vault-options');return {width:r.width,height:r.height,scroll:d.scrollHeight,client:d.clientHeight,overflow:s.overflowY,cols:opts?getComputedStyle(opts).gridTemplateColumns.split(' ').length:0,contents:Math.max(...Array.from(d.children,c=>c.getBoundingClientRect().bottom))-r.top}})()")}
 let g=await dialogWith('secret-vault-dialog',secureMarkup);
 check(g.height<540&&g.height-g.contents<45,'secret dialog fits content '+JSON.stringify(g));
 check(g.cols===2&&g.width<=461,'secret desktop columns and width');
 g=await dialogWith('project-open-dialog',projectMarkup);
 check(g.height<400&&g.height-g.contents<45,'project dialog fits content '+JSON.stringify(g));
 g=await dialogWith('','<div class="chat-dialog-head">Models</div><div class="chat-model-list">'+Array.from({length:20},(_,i)=>'<button class="chat-model-option">Model '+i+'</button>').join('')+'</div>');
 check(g.height>500,'real model picker still uses tall sheet');
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:680,deviceScaleFactor:1,mobile:false});
 g=await dialogWith('secret-vault-dialog',secureMarkup);
 check(g.width<=296.5&&g.cols===1,'secret narrow single column');
 await send('Emulation.setDeviceMetricsOverride',{width:667,height:320,deviceScaleFactor:1,mobile:false});
 g=await dialogWith('secret-vault-dialog',secureMarkup);
 check(g.height<=304.5&&g.overflow==='auto'&&g.scroll>g.client,'secret landscape scrolls '+JSON.stringify(g));
 g=await dialogWith('project-open-dialog',projectMarkup);
 check(g.height<=304.5&&g.overflow==='auto','project landscape scrolls if needed');
 console.log(JSON.stringify({checks,ok:true,checkedPages}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}