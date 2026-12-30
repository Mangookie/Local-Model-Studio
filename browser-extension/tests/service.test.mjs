import assert from 'node:assert/strict'; import fs from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
const makeEvent=()=>{const handlers=[];return {addListener:f=>handlers.push(f),emit:(...args)=>handlers.map(f=>f(...args)),handlers}};
const store=()=>{const data={},levels=[];return {data,levels,async setAccessLevel(x){levels.push(x.accessLevel)},async get(k){return {[k]:data[k]}},async set(v){Object.assign(data,structuredClone(v))},async remove(k){delete data[k]}}};
const local=store(),session=store(),permissionSet=new Set(),registered=new Map(),apiCalls=[],stops=[],executions=[];let oversized=false,binaryCancelled=false,hostOpen=false,sideOpens=0,commands=[],setupPages=[],screenCallback=null,desktopGranted=false;
const id='abcdefghijklmnopabcdefghijklmnop',base='http://127.0.0.1:8787',site='https://example.test',key='a'.repeat(64),jobId='11111111-1111-4111-8111-111111111111';
const tab={id:7,url:site+'/some-page',windowId:1};
globalThis.chrome={
 storage:{local,session},sidePanel:{open:async()=>{sideOpens++}},offscreen:{createDocument:async()=>{hostOpen=true},closeDocument:async()=>{hostOpen=false}},desktopCapture:{chooseDesktopMedia:(sources,cb)=>{assert.deepEqual(sources,['screen','window','tab']);screenCallback=cb;return 7},cancelChooseDesktopMedia:()=>{screenCallback=null}},action:{setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{},setTitle:async()=>{}},windows:{create:async x=>{setupPages.push(x)}},runtime:{id,sendMessage:async m=>{commands.push(m);if(m.type==='call-host-command')return {accepted:true}},getContexts:async()=>hostOpen?[{documentId:'host-doc',documentUrl:'chrome-extension://'+id+'/call-host.html',contextType:'OFFSCREEN_DOCUMENT',tabId:-1}]:[],getURL:p=>'chrome-extension://'+id+'/'+p,onMessage:makeEvent(),onInstalled:makeEvent(),onStartup:makeEvent()},
 permissions:{onRemoved:makeEvent(),contains:async({origins,permissions})=>permissions?desktopGranted:origins.every(p=>permissionSet.has(p)||(!p.includes('://*')&&permissionSet.has(p.split('://')[0]+'://*/*'))),remove:async({origins})=>{for(const p of origins)permissionSet.delete(p);chrome.permissions.onRemoved.emit({origins});return true}},
 scripting:{getRegisteredContentScripts:async()=>[...registered.values()],registerContentScripts:async rows=>{for(const x of rows)registered.set(x.id,x)},unregisterContentScripts:async({ids})=>{for(const x of ids)registered.delete(x)},executeScript:async x=>{executions.push(x)}},
 tabs:{onRemoved:makeEvent(),onActivated:makeEvent(),get:async()=>tab,query:async()=>[tab],sendMessage:async(tabId,msg)=>{stops.push({tabId,msg});if(['studio-show','studio-ask-selection'].includes(msg.type))return {shown:true}},create:async x=>{setupPages.push(x);return {id:90}}}
};
globalThis.fetch=async(url,opts)=>{
 assert.ok(url.startsWith(base+'/v1/browser-companion/'));assert.equal(opts.headers.Authorization,'Bearer '+key);assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');const route=url.slice((base+'/v1/browser-companion').length);const body=opts.body?JSON.parse(opts.body):null;apiCalls.push({route,method:opts.method,body});
 if(route==='/agent/files/'+jobId+'.wav'){if(!oversized)return new Response(new Uint8Array([82,73,70,70]));let n=0;return new Response(new ReadableStream({pull(c){if(n++<18)c.enqueue(new Uint8Array(1024*1024));else c.close()},cancel(){binaryCancelled=true}}))}
 const data=route==='/status'?{ok:true,displayName:'Fixture',capabilities:{text:true,image:true,sharedAgent:true},profile:{builtin:'pixelFox',size:54}}:route==='/events'?{matched:true,accepted:true}:route==='/send'?{job:{id:jobId,state:'queued'}}:route==='/jobs/'+jobId?{id:jobId,state:opts.method==='DELETE'?'cancelled':'running'}:{error:'unsupported'};
 return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
};
await import('../background.mjs');
const ui=name=>({id,url:'chrome-extension://'+id+'/'+name,frameId:0});
const popup=ui('popup.html'),options=ui('options.html'),panel=ui('sidepanel.html'),host={...ui('call-host.html'),documentId:'host-doc'},setup=ui('permission-setup.html?mode=screen'),content={id,url:site+'/some-page',frameId:0,tab,documentId:'doc1'};
const call=(message,sender)=>new Promise(resolve=>{chrome.runtime.onMessage.handlers[0](message,sender,resolve)});
const accepted=async(msg,sender)=>{const r=await call(msg,sender);assert.equal(r.ok,true,r.error);return r.data};
const denied=async(msg,sender)=>{const r=await call(msg,sender);assert.equal(r.ok,false);return r.error};
let checks=0;function check(cond,name){assert.ok(cond,name);checks++;console.log('PASS '+name)}
check(!!await denied({type:'get-config'},{id:'other',url:popup.url}),'external sender denied');
check(!!await denied({type:'get-config'},{...popup,frameId:1}),'iframe sender denied');
check(!!await denied({type:'hello'},content),'unpermitted page denied');
check(!!await denied({type:'save-config',endpoint:base,key},options),'ungranted endpoint denied');
permissionSet.add('http://127.0.0.1/*');
await accepted({type:'save-config',endpoint:base,key},options);
check(session.levels.includes('TRUSTED_CONTEXTS')&&local.levels.includes('TRUSTED_CONTEXTS')&&!JSON.stringify(local.data).includes(key)&&JSON.stringify(session.data).includes(key),'key only in restricted trusted session storage');
check(!!await denied({type:'save-config',endpoint:base,key},content),'content cannot configure credentials');
permissionSet.add('https://example.test/*');
await accepted({type:'allow-site',origin:site,tabId:7},popup);
check([...registered.values()].length===1&&[...registered.values()][0].matches[0]==='https://example.test/*'&&executions[0].target.tabId===7,'explicit exact site registration');
check((await accepted({type:'hello'},content)).enabled,'permitted content can mount');
check((await accepted({type:'show-overlay',origin:site,tabId:7},popup)).shown&&stops.at(-1).msg.type==='studio-show','toolbar restores only permitted active tab');
check((await accepted({type:'ask-selection',origin:site,tabId:7},popup)).shown&&stops.at(-1).msg.type==='studio-ask-selection','toolbar explicitly requests selection preview');
check(!!await denied({type:'show-overlay',origin:site,tabId:8},popup),'toolbar cannot target another tab');
check(!!await denied({type:'hello'},{...content,url:'https://example.test:444/',tab:{...tab,url:'https://example.test:444/'}}),'different port denied even with browser host grant');
const req='22222222-2222-4222-8222-222222222222';
check(!!await denied({type:'send',clientRequestId:req,text:'x',attachment:{kind:'screenshot',mime:'image/jpeg',base64:'/9j/YQ=='}},content),'content cannot send screenshot');
check(!!await denied({type:'send',clientRequestId:req,text:'x',attachment:{kind:'page-snippet',text:'fixture',origin:'https://other.test'}},content),'wrong attachment origin denied');
const ok=await accepted({type:'send',clientRequestId:req,text:'fixture message',attachment:{kind:'selection',text:'explicit preview'}},content);
check(ok.id===jobId&&apiCalls.at(-1).body.attachment.text==='explicit preview'&&!apiCalls.at(-1).body.attachment.origin,'only explicitly supplied selection is sent');
check(!!await denied({type:'poll',id:jobId},{...content,documentId:'new-doc'}),'new document cannot read prior job');
check(!!await denied({type:'poll',id:jobId},popup),'popup cannot read another surface job');
check((await accepted({type:'poll',id:jobId},content)).state==='running','owner can poll');
permissionSet.delete('https://example.test/*');chrome.permissions.onRemoved.emit({origins:['https://example.test/*']});
await wait(100);
check(registered.size===0&&stops.some(x=>x.tabId===7&&x.msg.type==='studio-stop')&&apiCalls.some(x=>x.method==='DELETE'),'revocation unregisters overlay, stops tab and cancels its job');
check(!!await denied({type:'hello'},content),'revoked origin cannot remount');
check(!!await denied({type:'send',clientRequestId:req,text:'x',attachment:{kind:'selection',text:'fixture'}},popup),'popup cannot spoof DOM selection');
await accepted({type:'send',clientRequestId:req,text:'fixture',attachment:{kind:'screenshot',mime:'image/jpeg',base64:'/9j/YQ=='}},popup);
check(apiCalls.at(-1).body.attachment.kind==='screenshot','trusted popup sends only explicit JPEG attachment');
check(!!await denied({type:'planner-event',eventId:req,scope:'bad scope',content:'fixture'},popup),'invalid planner scope rejected');
check(!!await denied({type:'planner-event',eventId:req,scope:'fixture.task',content:'fixture'},content),'content cannot invoke planner events directly');
const event=await accepted({type:'planner-event',eventId:req,scope:'fixture.task',content:'explicit planner text'},popup);
check(event.accepted&&apiCalls.at(-1).route==='/events'&&apiCalls.at(-1).body.scope==='fixture.task'&&apiCalls.at(-1).body.content==='explicit planner text','trusted popup sends only explicit planner event schema');
check(!!await denied({type:'set-all-sites',enabled:true},options),'global mode requires explicit Chrome host grant');
permissionSet.add('http://*/*');permissionSet.add('https://*/*');
check((await accepted({type:'set-all-sites',enabled:true,tabId:7},popup)).allSites===true&&registered.has('studio-all-web'),'explicit broad grant registers one isolated top-frame script');
const second={...content,url:'https://another.test/path',tab:{id:8,url:'https://another.test/path'},documentId:'doc2'};
check((await accepted({type:'hello'},second)).enabled===true,'global mode enables a new permitted site without per-site approval');
const native={...content,url:base+'/',tab:{id:9,url:base+'/'},documentId:'native'};check((await accepted({type:'hello'},native)).native===true,'Studio uses native character only, not a second overlay');
check(!!await denied({type:'companion-position-set',x:10,y:0},second),'out-of-range position rejected');
await accepted({type:'hello'},content);await accepted({type:'companion-position-set',x:.35,y:.62},second);
check((await accepted({type:'companion-position-get'},content)).x===.35&&stops.some(x=>x.msg.type==='studio-position'&&x.tabId===7),'position kept across tabs and synchronized');
await accepted({type:'disable-site',origin:'https://another.test'},popup);
check(!!await denied({type:'hello'},second)&&stops.some(x=>x.tabId===8&&x.msg.type==='studio-stop'),'excluded site cannot remount under global host permission');
await accepted({type:'allow-excluded-site',origin:'https://another.test'},options);
check((await accepted({type:'hello'},second)).enabled===true,'owner can restore an excluded origin');
check(!!await denied({type:'open-studio',action:'https://evil.test'},content),'arbitrary navigation target rejected');
await accepted({type:'set-all-sites',enabled:false},options);
check(!registered.has('studio-all-web')&&!!await denied({type:'hello'},second),'disabling global mode removes broad injection');
const panelKey='browserCompanionPanelIntent';
 await accepted({type:'panel-open',windowId:1,mode:'dialog',draftText:'synthetic draft'},popup);check(!!session.data[panelKey],'explicit handoff stays in session only');
 check((await accepted({type:'panel-take-intent',windowId:1},panel)).draftText==='synthetic draft'&&!session.data[panelKey],'consumed handoff erased');
 session.data[panelKey]={windowId:1,created:Date.now()-121000,draftText:'expired synthetic'};check(await accepted({type:'panel-take-intent',windowId:1},panel)===null&&!session.data[panelKey],'expired handoff erased');
 permissionSet.add('https://example.test/*');await accepted({type:'allow-site',origin:site,tabId:7},popup);await accepted({type:'hello'},content);
const instance='55555555-5555-4555-8555-555555555555',other='66666666-6666-4666-8666-666666666666',claim={type:'call-state-set',instance,windowId:1,active:true,camera:false,screen:false};
 check(!!await denied(claim,content),'content cannot claim capture state');
 check(!!await denied(claim,panel),'visible panel cannot claim media state');check(!!await denied(claim,{...host,tab:{id:99}}),'manually opened host page cannot claim capture');const openCount=sideOpens;check((await accepted({type:'panel-open',windowId:1,mode:'voice'},popup)).handled&&hostOpen&&sideOpens===openCount&&commands.some(x=>x.type==='call-host-command'&&x.action==='voice'),'voice creates offscreen host, never side panel');const startCommand=commands.findLast(x=>x.type==='call-host-command'&&x.action==='voice'),authCommand={type:'call-host-authorize-command',commandId:startCommand.commandId,action:startCommand.action,windowId:startCommand.windowId};check(!!await denied(authCommand,{...host,documentId:'other-host'})&&!!await denied(authCommand,{...host,tab:{id:99}})&&!!await denied(authCommand,{...host,documentId:undefined,frameId:0}),'command rejects mismatched offscreen document, frame or visible duplicate');check((await accepted(authCommand,host)).authorized===true,'real offscreen receives one-use command authorization');check(!!await denied(authCommand,host),'duplicate command authorization denied');check((await accepted(claim,host)).claimed,'authenticated offscreen claims single call');
 check(!(await accepted({...claim,instance:other,windowId:2},host)).claimed,'second panel cannot duplicate active call');
 check((await accepted({type:'companion-call-state'},popup)).active===true,'popup reads only active state');
 await accepted({...claim,camera:true},host);check((await accepted({type:'companion-call-state'},content)).camera&&stops.some(x=>x.msg.type==='studio-call-state'&&x.msg.state.camera),'camera state shared to permitted tabs');
 const handoff=await accepted({type:'panel-open',mode:'screen',windowId:2},popup);check(handoff.handled&&commands.some(x=>x.type==='call-host-command'&&x.action==='screen-prepare')&&sideOpens===openCount,'screen action routes to offscreen only');await accepted({type:'call-host-screen-ready',windowId:1},host);check(setupPages.at(-1).url.endsWith('permission-setup.html?mode=screen'),'screen grant requires explicit visible setup');check(!!await denied({type:'call-setup-ready',mode:'screen'},{...setup,tab:{id:91}}),'unrelated setup tab cannot trigger capture');desktopGranted=true;await accepted({type:'call-host-screen-ready',windowId:1},host);check(typeof screenCallback==='function','desktop chooser opened only on explicit screen request');let before=commands.length;screenCallback('');await wait(10);check(!commands.slice(before).some(x=>x.action==='screen'),'cancelled chooser never forwards a media stream');await accepted({type:'call-host-screen-ready',windowId:1},host);screenCallback('synthetic-one-time-id');await wait(10);check(commands.some(x=>x.action==='screen'&&x.streamId==='synthetic-one-time-id'),'chosen opaque stream ID forwarded only to host');await accepted({type:'call-host-screen-ready',windowId:1},host);const lateScreen=screenCallback;await accepted({type:'panel-open',windowId:1,mode:'voice'},popup);const stopped=commands.length;lateScreen('late-id-must-not-be-used');await wait(30);check(!commands.slice(stopped).some(x=>x.action==='screen'&&x.streamId==='late-id-must-not-be-used'),'late chooser result discarded after explicit stop');
 await accepted({...claim,active:false},host);check(!(await accepted({type:'companion-call-state'},popup)).active,'release clears live capture state');check(!!await denied({type:'shared-api',op:'dialog-get'},host),'offscreen cannot access shared chat history');check(!!await denied({type:'shared-api',op:'file-get',name:jobId+'.wav'},panel),'visible chat cannot read call audio');
 const audio=await accepted({type:'shared-api',op:'file-get',name:jobId+'.wav'},host);check(audio.base64==='UklGRg==','bounded stream returns valid audio bytes');
 oversized=true;check(!!await denied({type:'shared-api',op:'file-get',name:jobId+'.wav'},host)&&binaryCancelled,'oversized audio stream cancelled while reading');await accepted({type:'panel-open',windowId:1,mode:'voice'},popup);await accepted(claim,host);session.data.browserCompanionCallState.updated=Date.now()-91000;check(!(await accepted({type:'companion-call-state'},popup)).active&&!hostOpen,'expired heartbeat closes offscreen capture, not just badge');
 session.data[panelKey]={windowId:1,created:Date.now(),draftText:'pending synthetic'};await accepted({type:'save-config',endpoint:base,key},options);check(!session.data[panelKey],'reconfiguration erases handoff');
 session.data[panelKey]={windowId:1,created:Date.now(),draftText:'pending synthetic'};chrome.permissions.onRemoved.emit({origins:['https://example.test/*']});await wait(100);check(!session.data[panelKey],'permission loss erases handoff');
 session.data[panelKey]={windowId:1,created:Date.now(),draftText:'pending synthetic'};await accepted({type:'forget-key'},options);
 check(!JSON.stringify(session.data).includes(key)&&!session.data[panelKey],'forget removes session key and handoff');
const manifest=JSON.parse(await fs.readFile(new URL('../manifest.json',import.meta.url),'utf8'));check(manifest.version==='0.1.9'&&manifest.manifest_version===3&&!manifest.host_permissions&&JSON.stringify([...manifest.permissions].sort())===JSON.stringify(['activeTab','offscreen','scripting','sidePanel','storage'])&&JSON.stringify(manifest.optional_permissions)===JSON.stringify(['desktopCapture'])&&JSON.stringify([...manifest.optional_host_permissions].sort())===JSON.stringify(['http://*/*','https://*/*'])&&manifest.icons&&manifest.action.default_icon,'manifest has icons and no install host permissions');for(const size of [16,32,48,128]){const data=await fs.readFile(new URL('../'+manifest.icons[String(size)],import.meta.url));check(data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&data.readUInt32BE(16)===size&&data.readUInt32BE(20)===size,'native pixel icon '+size+'px')}
console.log('Browser extension service tests: '+checks+' passed');
