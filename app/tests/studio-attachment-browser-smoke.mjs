import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-attachment-smoke-')),profile=path.join(temp,'profile');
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
 await evaluate("go('chat');newChat();render();true");
 await until("Boolean(document.querySelector('.chat-composer textarea'))");
 await evaluate("(()=>{const sel=document.querySelector('.chat-model-select');sel.value='qwen3.5:0.8b';sel.dispatchEvent(new Event('change'));window.testUploads=[];window.testJobs=[];const old=window.fetch;window.fetch=async (u,o={})=>{const p=String(u);if(p.startsWith('/v1/chat-attachments/upload?')||p.startsWith('/v1/file-library/upload?')||p.startsWith('/v1/projects/upload?')){const url=new URL(p,location.origin);const name=url.searchParams.get('name')||url.searchParams.get('path').split('/').pop();window.testUploads.push({path:p,name,size:o.body.size,blob:o.body});return new Response(JSON.stringify({name,path:url.searchParams.get('path'),category:'Fixture',size:o.body.size,storage:'chat',chatId:url.searchParams.get('chat'),projectId:url.searchParams.get('project'),kind:url.searchParams.get('kind')}),{status:201,headers:{'Content-Type':'application/json'}})}if(p.startsWith('/v1/chat-attachments/download?')||p.startsWith('/v1/file-library/download?')||p.startsWith('/v1/projects/download?')){const url=new URL(p,location.origin);const name=url.searchParams.get('name')||url.searchParams.get('path').split('/').pop();const stored=window.testUploads.find(x=>x.name===name);return stored?new Response(stored.blob,{status:200}):new Response('missing',{status:404})}if(p==='/v1/chat/completions'||p==='/v1/workflow/jobs'){const data=JSON.parse(o.body);window.testJobs.push({p,data});return new Response(JSON.stringify({id:'11111111-1111-4111-8111-111111111111',kind:p.includes('workflow')?'workflow':'chat',state:'done',result:{text:'Fixture received.',steps:[],analyzer:{id:'qwen3.5:0.8b'}}}),{status:202,headers:{'Content-Type':'application/json'}})}return old(u,o)};return true})()");
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uUAAAAASUVORK5CYII=';
 const fileCode=(name)=>"new File([Uint8Array.from(atob("+JSON.stringify(png)+"),c=>c.charCodeAt(0))],"+JSON.stringify(name)+",{type:'image/png'})";
 assert.equal(await evaluate("(()=>{const dt=new DataTransfer();dt.setData('text/plain','typed');const e=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true});document.querySelector('.chat-composer textarea').dispatchEvent(e);return e.defaultPrevented})()"),false);
 await evaluate("(()=>{const dt=new DataTransfer();dt.items.add("+fileCode('paste.png')+");document.querySelector('.chat-composer textarea').dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));return true})()");
 await until("document.querySelectorAll('.chat-attachment-chip').length===1");
 await evaluate("(()=>{const dt=new DataTransfer();dt.items.add("+fileCode('drop.png')+");document.querySelector('.chat-studio').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));return true})()");
 await until("document.querySelectorAll('.chat-attachment-chip').length===2");
 assert.equal(await evaluate("document.querySelector('.send-button').disabled"),false);
 await evaluate("document.querySelector('.send-button').click();true");
 await until("window.testJobs.length===1&&document.querySelectorAll('.chat-saved-attachment').length===2");
 const first=await evaluate("({uploads:testUploads.length,images:testJobs[0].data.messages.at(-1).images.length,refs:currentChat().messages[0].attachmentRefs.length,saved:JSON.parse(sessionStorage.getItem('localAIChatHistory.v2')).find(c=>c.id===currentChat().id).messages[0].attachmentRefs.length})");
 assert.deepEqual(first,{uploads:2,images:2,refs:2,saved:2});

 // Original previews are lazy, distinct, large, and support keyboard zoom; no duplicate model thumbnails.
 await evaluate("(()=>{const l=document.querySelector('.conversation-log');l.scrollTop=0;return true})()");
 await until("document.querySelector('.chat-attachment-stage[data-state=ready] img')?.naturalWidth>0");
 assert.equal(await evaluate("document.querySelectorAll('.chat-legacy-previews').length"),0);
 assert.equal(await evaluate("document.querySelectorAll('.chat-attachment-stage.image-preview').length"),2);
 await evaluate("(()=>{const img=document.querySelector('.chat-attachment-stage[data-state=ready] img');img.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return true})()");
 await until("document.querySelector('dialog.creative-viewer[open] img')?.naturalWidth>0");
 await evaluate("document.querySelector('dialog.creative-viewer').close();true");
 // Simulate one denied preview fetch, then retry. The original remains downloadable.
 await evaluate("(()=>{const old=window.fetch;window.previewFail=true;window.fetch=async (u,o={})=>{if(window.previewFail&&String(u).startsWith('/v1/chat-attachments/download?'))return new Response('fixture failed',{status:503});return old(u,o)};render();const l=document.querySelector('.conversation-log');l.scrollTop=0;return true})()");
 await until("document.querySelector('.chat-attachment-stage[data-state=error]')");
 await evaluate("(()=>{window.previewFail=false;const el=document.querySelector('.chat-attachment-stage[data-state=error]');el.parentElement.querySelector('.chat-attachment-actions button:last-child').click();return true})()");
 await until("document.querySelector('.chat-attachment-stage[data-state=ready] img')?.naturalWidth>0");

 // A real short local video fixture; no model gets invoked.
 const videoPath=path.join(temp,'fixture.mp4');
 const ff=spawn(path.join(root,'local-ai','tools','ffmpeg','ffmpeg.exe'),['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=red:s=64x64:r=5','-t','1','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',videoPath],{windowsHide:true,stdio:'ignore'});await new Promise((resolve,reject)=>{ff.once('error',reject);ff.once('exit',code=>code===0?resolve():reject(Error('Video fixture failed')))});
 const bytes=(await fs.readFile(videoPath)).toString('base64');
 await evaluate("(()=>{const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob("+JSON.stringify(bytes)+"),c=>c.charCodeAt(0))],'clip.mp4',{type:'video/mp4'}));document.querySelector('.chat-studio').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));return true})()");
 await until("document.querySelectorAll('.chat-attachment-chip').length===1");
 await evaluate("document.querySelector('.send-button').click();true");
 await until("window.testJobs.length===2&&document.querySelectorAll('.chat-saved-attachment').length===3",35000);
 const video=await evaluate("({uploaded:testUploads.length,kind:currentChat().messages.filter(m=>m.role==='user').at(-1).attachmentRefs[0].kind,frames:testJobs[1].data.messages.at(-1).images?.length||0,note:testJobs[1].data.messages.at(-1).content.includes('без звука')})");assert.deepEqual(video,{uploaded:3,kind:'video',frames:2,note:true});
 await fs.unlink(videoPath);
 // Simulate restored session: references persist but media bytes are not retained.
 await evaluate("(()=>{const c=currentChat();for(const m of c.messages){delete m.images;delete m.fileText;delete m.mediaHint}c.draft='Follow up about the saved video';document.querySelector('.chat-composer textarea').value=c.draft;document.querySelector('.chat-composer textarea').dispatchEvent(new Event('input'));document.querySelector('.send-button').click();return true})()");
 await until("testJobs.length===3",35000);
 assert.equal(await evaluate("testJobs[2].data.messages.filter(m=>m.images?.length).length"),2);
 // A project receives the original plus an image in its deep workflow request.
 await evaluate("openProjectChat({id:'11111111-2222-4333-8444-555555555555',name:'Math fixture',selectedFiles:['notes.md']},'deep');true");
 await until("document.querySelector('.chat-work-mode')?.value==='deep'");
 await evaluate("(()=>{const dt=new DataTransfer();dt.items.add("+fileCode('project.png')+");document.querySelector('.chat-composer textarea').dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));return true})()");
 await evaluate("document.querySelector('.send-button').click();true");await until("testJobs.length===4&&document.querySelector('.chat-saved-attachment')");
 const project=await evaluate("({mode:testJobs[3].data.mode,projectId:testJobs[3].data.projectId,hasImage:typeof testJobs[3].data.image==='string',saved:testUploads[3].path.includes('/chat-attachments/upload')})");assert.deepEqual(project,{mode:'deep',projectId:'11111111-2222-4333-8444-555555555555',hasImage:true,saved:true});
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});await wait(250);
 const mobile=await evaluate("({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,picker:document.querySelector('.chat-composer input[type=file]').multiple,fontsize:getComputedStyle(document.querySelector('.chat-composer textarea')).fontSize,mode:Array.from(document.querySelectorAll('.chat-work-mode option')).find(o=>o.value==='deep').textContent})");
 assert.ok(mobile.scroll<=mobile.w+3,JSON.stringify(mobile));assert.equal(mobile.picker,true);assert.ok(parseFloat(mobile.fontsize)>=16);assert.equal(mobile.mode,'Команда моделей');

 // Restored mixed media+text cannot lose one half of the context.
 await evaluate("go('chat');newChat();render();true");
 await until("document.querySelector('.chat-composer textarea')");
 await evaluate("(()=>{const dt=new DataTransfer();dt.items.add("+fileCode('mixed.png')+");dt.items.add(new File(['fixture-text-789'],'notes.md',{type:'text/markdown'}));document.querySelector('.chat-studio').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));return true})()");
 await until("document.querySelectorAll('.chat-attachment-chip').length===2&&document.querySelectorAll('.chat-draft-thumbnail').length===1");
 await evaluate("document.querySelector('.send-button').click();true");
 await until("testJobs.length===5&&currentChat().pending===false");
 await evaluate("(()=>{const c=currentChat(),m=c.messages[0];delete m.images;c.draft='Follow up about both saved items';document.querySelector('.chat-composer textarea').value=c.draft;document.querySelector('.chat-composer textarea').dispatchEvent(new Event('input'));document.querySelector('.send-button').click();return true})()");
 await until("testJobs.length===6&&currentChat().pending===false");
 assert.ok(await evaluate("testJobs[5].data.messages[0].images?.length===1&&testJobs[5].data.messages[0].content.includes('fixture-text-789')"));
 await evaluate("(()=>{const c=currentChat(),m=c.messages[0];delete m.fileText;c.draft='Another mixed follow-up';document.querySelector('.chat-composer textarea').value=c.draft;document.querySelector('.chat-composer textarea').dispatchEvent(new Event('input'));document.querySelector('.send-button').click();return true})()");
 await until("testJobs.length===7&&currentChat().pending===false");
 assert.ok(await evaluate("testJobs[6].data.messages[0].images?.length===1&&testJobs[6].data.messages[0].content.includes('fixture-text-789')"));

 console.log(JSON.stringify({passed:true,ordinaryTextPaste:true,imagePasteAndDrop:first,video,project,mobile}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}