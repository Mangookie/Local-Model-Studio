
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {visibleDialogMessage,scopedDialog,scopedMessageView} from './agent-browser-session.mjs';

// Dedicated agent conversation storage. Never touches ordinary chat history.
const STORE='agent-dialog', ARCHIVE='Archive', STATE='dialog.enc', BACKUP='dialog.previous.enc', KEY='dialog.key';
const DEFAULTS=Object.freeze({model:'',reasoning:false,contextMessages:24,autoArchive:true,archiveAfter:60,voiceReply:false});
const MAX_MESSAGES=240, MAX_ARCHIVES=500, MAX_CONTENT=100000, MAX_USER_CONTENT=16000;
const MAX_PLAIN=16*1024*1024, MAX_SEALED=Math.ceil(MAX_PLAIN*4/3)+1024;
const MAX_TURNS=MAX_ARCHIVES*MAX_MESSAGES/2;
const AAD='local-ai-studio/agent-dialog/v1/';
const ID=/^[a-zA-Z0-9_-]{1,80}$/;
const ARCHIVE_ID=/^[a-f0-9]{64}$/;
const OUTPUT=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(?:wav|png|mp4|txt)$/i;
const statuses=new Set(['done','error','cancelled']);
const own=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const fail=(status,message)=>Object.assign(new Error(message),{status});
const invalid=()=>fail(400,'Некорректные данные диалога агента.');
const conflict=()=>fail(409,'Диалог агента изменился. Получите актуальную версию.');
const corrupt=()=>fail(500,'Защищённое хранилище агента недоступно. Исходные данные не изменены.');
const full=()=>fail(413,'Достигнут предел хранилища агента. Перенесите историю в архив.');
const same=(a,b)=>process.platform==='win32'?path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase():path.resolve(a)===path.resolve(b);
const compare=(a,b)=>!!a&&!!b&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;
const compareDir=(a,b)=>!!a&&!!b&&a.dev===b.dev&&a.ino===b.ino;
const chains=new Map();

function text(v,max,required=false){
 if(typeof v!=='string'||v.length>max||required&&!v.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(v))throw invalid();
 return v;
}
function ident(v){if(typeof v!=='string'||!ID.test(v))throw invalid();return v}
function time(v){if(!Number.isSafeInteger(v)||v<0)throw invalid();return v}
function revision(v){return time(v)}
function scope(id='',name=''){return id?{projectId:ident(id),projectName:text(name,100)}:{projectId:'',projectName:''}}
function job(v=''){return v===''?'':ident(v)}
function model(v,required=false){return text(v,128,required)}
function attachment(v){if(v===undefined||v==='')return undefined;const label=text(v,160,true);if(/^\s*data:/i.test(label)||/[\p{Cc}\p{Cf}]/u.test(label))throw invalid();return label}
function fileList(v=[]){if(!Array.isArray(v)||v.length>8||v.some(x=>typeof x!=='string'||!OUTPUT.test(x)))throw invalid();return [...new Set(v)]}
function settings(value,partial=false){
 if(!own(value)||Object.keys(value).some(k=>!Object.hasOwn(DEFAULTS,k)))throw invalid();
 const out=partial?{}:{...DEFAULTS};
 for(const [k,v] of Object.entries(value)){
  if(k==='model')out[k]=model(v);
  else if(['reasoning','autoArchive','voiceReply'].includes(k)){if(typeof v!=='boolean')throw invalid();out[k]=v}
  else {const lo=k==='contextMessages'?8:24,hi=k==='contextMessages'?60:100;if(!Number.isSafeInteger(v)||v<lo||v>hi)throw invalid();out[k]=v}
 }
 return out;
}
function message(m){
 if(!own(m)||!['user','assistant'].includes(m.role))throw invalid();
 const base={id:ident(m.id),role:m.role,content:text(m.content,m.role==='user'?MAX_USER_CONTENT:MAX_CONTENT,m.role==='user'),created:time(m.created),...scope(m.projectId,m.projectName),model:model(m.model),turnId:ident(m.turnId)};
 if(m.hiddenAt!==undefined)base.hiddenAt=time(m.hiddenAt);
 if(m.callDeviceScope!==undefined){if(m.kind!=='call-summary'||typeof m.callDeviceScope!=='string'||!ARCHIVE_ID.test(m.callDeviceScope))throw invalid();base.callDeviceScope=m.callDeviceScope}
 if(m.kind!==undefined){if(m.kind!=='call-summary'||typeof m.callId!=='string'||!ID.test(m.callId)||(m.turnId!=='call-summary-'+m.callId&&m.turnId!==m.callId)||!Number.isSafeInteger(m.durationMs)||m.durationMs<0||!Number.isSafeInteger(m.turnCount)||m.turnCount<1||m.turnCount>120)throw invalid();Object.assign(base,{kind:'call-summary',callId:m.callId,durationMs:m.durationMs,turnCount:m.turnCount});if(m.startedAt!==undefined||m.endedAt!==undefined){const startedAt=time(m.startedAt),endedAt=time(m.endedAt);if(endedAt<startedAt)throw invalid();Object.assign(base,{startedAt,endedAt})}}
 if(m.role==='user'){const a=attachment(m.attachmentLabel);return {...base,...(a?{attachmentLabel:a}:{})}}
 if(!statuses.has(m.status))throw invalid();
 const j=job(m.jobId),files=fileList(m.files),error=m.error===undefined?'':text(m.error,500);
 if(m.status==='done'&&!j)throw invalid();
 return {...base,status:m.status,jobId:j,files,...(error?{error}:{})};
}
function pairTurns(messages,pending=null){
 if(!Array.isArray(messages)||messages.length>MAX_MESSAGES)throw invalid();
 const clean=messages.map(message),ids=new Set(),turnIds=new Set();
 for(let i=0;i<clean.length;i+=2){
  const u=clean[i],a=clean[i+1];
  if(u.role!=='user'||turnIds.has(u.turnId)||ids.has(u.id))throw invalid();
  ids.add(u.id);turnIds.add(u.turnId);
  if(!a){if(!pending||pending.turnId!==u.turnId||u.hiddenAt!==undefined)throw invalid();break}
  if(a.role!=='assistant'||a.turnId!==u.turnId||a.projectId!==u.projectId||a.projectName!==u.projectName||ids.has(a.id)||a.kind!==u.kind||a.kind==='call-summary'&&(a.callId!==u.callId||a.callDeviceScope!==u.callDeviceScope||a.durationMs!==u.durationMs||a.turnCount!==u.turnCount||a.startedAt!==u.startedAt||a.endedAt!==u.endedAt||(a.hiddenAt===undefined)!==(u.hiddenAt===undefined)))throw invalid();
  ids.add(a.id);
 }
 if(Boolean(clean.length%2)!==Boolean(pending))throw invalid();
 return {messages:clean,turnIds:[...turnIds]};
}
function archiveMeta(x){
 if(!own(x)||typeof x.id!=='string'||!ARCHIVE_ID.test(x.id)||!Number.isSafeInteger(x.count)||x.count<2||x.count>MAX_MESSAGES||x.count%2!==0||!Array.isArray(x.turnIds)||x.turnIds.length!==x.count/2)throw invalid();
 const turnIds=x.turnIds.map(ident);if(new Set(turnIds).size!==turnIds.length)throw invalid();
 return {id:x.id,created:time(x.created),count:x.count,first:time(x.first),last:time(x.last),turnIds};
}
function cleanPending(v){if(v===null)return null;if(!own(v))throw invalid();return {turnId:ident(v.turnId),jobId:job(v.jobId),created:time(v.created)}}
function snapshot(input){
 if(!own(input)||!Array.isArray(input.archives)||input.archives.length>MAX_ARCHIVES)throw invalid();
 const pending=cleanPending(input.pending),active=pairTurns(input.messages,pending),archives=input.archives.map(archiveMeta),arcIds=new Set(),all=new Set(active.turnIds);
 let total=all.size;
 for(const a of archives){if(arcIds.has(a.id))throw invalid();arcIds.add(a.id);for(const t of a.turnIds){if(all.has(t))throw invalid();all.add(t);total++}}
 if(total>MAX_TURNS)throw full();
 const out={revision:revision(input.revision),settings:settings(input.settings),...scope(input.projectId,input.projectName),messages:active.messages,pending,archives};
 if(Buffer.byteLength(JSON.stringify(out))>MAX_PLAIN)throw full();
 return out;
}
const publicMeta=({turnIds,...m})=>({...m});
const isHidden=m=>m.hiddenAt!==undefined;
const hiddenMessages=s=>s.messages.filter(m=>isHidden(m)&&!(m.kind==='call-summary'&&m.role==='user'));
function visibleMessages(s){const partial=new Set(s.messages.filter(isHidden).map(m=>m.turnId));return s.messages.filter(m=>!isHidden(m)).map(m=>({...m,...(partial.has(m.turnId)?{partialTurn:true}:{}),...(m.files?{files:[...m.files]}:{})}))}
const publicState=(s,session=null)=>{const view={revision:s.revision,settings:{...s.settings},projectId:s.projectId,projectName:s.projectName,messages:visibleMessages(s),hiddenCount:hiddenMessages(s).filter(m=>!session||visibleDialogMessage(m,session)).length,pending:s.pending?{...s.pending}:null,archives:s.archives.map(publicMeta)};return session?scopedDialog(view,session):view};
const fresh=()=>({revision:0,settings:{...DEFAULTS},projectId:'',projectName:'',messages:[],pending:null,archives:[]});

function makeArchiveRecord(messages,created){
 const clean=pairTurns(messages).messages;if(clean.length<2)throw invalid();
 const ids=clean.map(m=>m.id);
 const id=crypto.createHash('sha256').update(JSON.stringify(ids)).digest('hex');
 return {id,created,count:clean.length,first:clean[0].created,last:clean.at(-1).created,turnIds:clean.filter(m=>m.role==='user').map(m=>m.turnId),messages:clean};
}
function cleanArchive(record,id){
 if(!own(record))throw invalid();
 const r=makeArchiveRecord(record.messages,time(record.created));
 if(id!==r.id||record.id!==r.id||record.count!==r.count||record.first!==r.first||record.last!==r.last||JSON.stringify(record.turnIds)!==JSON.stringify(r.turnIds))throw invalid();
 if(Buffer.byteLength(JSON.stringify(r))>MAX_PLAIN)throw full();
 return r;
}
function archivePublic(a){return {...publicMeta(a),messages:a.messages.map(m=>({...m,...(m.files?{files:[...m.files]}:{})}))}}

async function directory(dir){
 try{const st=await fs.lstat(dir);if(!st.isDirectory()||st.isSymbolicLink()||!same(await fs.realpath(dir),dir))throw corrupt();return st}catch(e){if(e.status)throw e;throw corrupt()}
}
async function inspect(file,max){
 let st;
 try{st=await fs.lstat(file)}catch(e){if(e.code==='ENOENT')return null;throw corrupt()}
 if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>max||!same(await fs.realpath(file),file))throw corrupt();
 return st;
}
async function readChecked(file,max){
 const first=await inspect(file,max);if(!first)throw corrupt();
 let h;
 try{h=await fs.open(file,'r');if(!compare(first,await h.stat()))throw corrupt();const raw=await h.readFile();if(raw.length>max||!compare(first,await h.stat())||!compare(first,await inspect(file,max)))throw corrupt();return {raw,info:first}}
 catch(e){if(e.status)throw e;throw corrupt()}
 finally{if(h)await h.close().catch(()=>{})}
}
function seal(value,key,label){
 const plain=Buffer.from(JSON.stringify(value),'utf8');if(plain.length>MAX_PLAIN)throw full();
 const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from(AAD+label));
 const data=Buffer.concat([cipher.update(plain),cipher.final()]);
 return Buffer.from(JSON.stringify({v:1,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')}),'utf8');
}
function open(raw,key,label,validator){
 try{
  const v=JSON.parse(raw.toString('utf8'));
  if(!own(v)||v.v!==1||typeof v.iv!=='string'||typeof v.tag!=='string'||typeof v.data!=='string')throw corrupt();
  const iv=Buffer.from(v.iv,'base64'),tag=Buffer.from(v.tag,'base64'),payload=Buffer.from(v.data,'base64');
  if(iv.length!==12||tag.length!==16||payload.length>MAX_PLAIN)throw corrupt();
  const decipher=crypto.createDecipheriv('aes-256-gcm',key,iv);decipher.setAAD(Buffer.from(AAD+label));decipher.setAuthTag(tag);
  const bytes=Buffer.concat([decipher.update(payload),decipher.final()]);if(bytes.length>MAX_PLAIN)throw corrupt();
  return validator(JSON.parse(bytes.toString('utf8')));
 }catch{throw corrupt()}
}

export function createAgentDialogStore({dataDirectory,now=()=>Date.now()}){
 const base=path.resolve(dataDirectory),root=path.join(base,STORE),archiveDir=path.join(root,ARCHIVE);
 const stateFile=path.join(root,STATE),backupFile=path.join(root,BACKUP),keyFile=path.join(root,KEY);
 const lock=process.platform==='win32'?root.toLowerCase():root;
 function serialized(action){
  const prior=chains.get(lock)||Promise.resolve(),result=prior.then(action,action),tail=result.catch(()=>{});
  chains.set(lock,tail);void tail.finally(()=>{if(chains.get(lock)===tail)chains.delete(lock)});
  return result;
 }
 const timestamp=()=>time(now());
 async function checkPaths(){
  const baseInfo=await directory(base),rootInfo=await directory(root),archiveInfo=await directory(archiveDir);
  return {baseInfo,rootInfo,archiveInfo};
 }
 async function ensurePaths(){
  await directory(base);
  let made=false;
  try{await fs.mkdir(root,{mode:0o700});made=true}catch(e){if(e.code!=='EEXIST')throw corrupt()}
  await directory(root);
  if(made){try{await fs.mkdir(archiveDir,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw corrupt()}}
  else {
   // Missing Archive after initialization is not a blank store.
   try{await directory(archiveDir)}catch{
    let existing;
    try{existing=await fs.readdir(root)}catch{throw corrupt()}
    if(existing.length)throw corrupt();
    try{await fs.mkdir(archiveDir,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw corrupt()}
   }
  }
  return checkPaths();
 }
 function checkIdentities(previous,current){
  if(!compareDir(previous.baseInfo,current.baseInfo)||!compareDir(previous.rootInfo,current.rootInfo)||!compareDir(previous.archiveInfo,current.archiveInfo))throw corrupt();
 }
 async function durable(file,bytes,expected){
  const prior=await checkPaths(),parent=path.dirname(file);
  if(parent!==root&&parent!==archiveDir)throw corrupt();
  const tmp=path.join(parent,'.agent-dialog-'+crypto.randomUUID()+'.tmp');
  let h,owned;
  try{
   h=await fs.open(tmp,'wx',0o600);owned=await h.stat();await h.writeFile(bytes);await h.sync();await h.close();h=null;
   checkIdentities(prior,await checkPaths());
   const target=await inspect(file,MAX_SEALED),temp=await inspect(tmp,MAX_SEALED);
   if(!temp||temp.dev!==owned.dev||temp.ino!==owned.ino||temp.size!==bytes.length||(expected?!compare(expected,target):target!==null))throw conflict();
   await fs.rename(tmp,file);
   const installed=await inspect(file,MAX_SEALED);if(!installed||installed.dev!==owned.dev||installed.ino!==owned.ino||installed.size!==bytes.length)throw corrupt();
  }catch(e){if(e.status)throw e;throw corrupt()}
  finally{
   if(h)await h.close().catch(()=>{});
   if(owned)try{checkIdentities(prior,await checkPaths());const st=await inspect(tmp,MAX_SEALED);if(st&&st.dev===owned.dev&&st.ino===owned.ino)await fs.unlink(tmp)}catch{}
  }
 }
 async function key(create=false){
  const existing=await inspect(keyFile,32);
  if(existing){if(existing.size!==32)throw corrupt();return (await readChecked(keyFile,32)).raw}
  if(!create)throw corrupt();
  const bytes=crypto.randomBytes(32);
  // Exclusive file creation; never replaces a pre-existing key.
  let h;
  try{h=await fs.open(keyFile,'wx',0o600);await h.writeFile(bytes);await h.sync();await h.close();h=null;const verified=(await readChecked(keyFile,32)).raw;if(!verified.equals(bytes))throw corrupt();return verified}
  catch(e){if(e.code==='EEXIST')return key(false);if(e.status)throw e;throw corrupt()}
  finally{if(h)await h.close().catch(()=>{})}
 }
 async function archiveRead(id,k){
  if(typeof id!=='string'||!ARCHIVE_ID.test(id))throw invalid();
  const f=path.join(archiveDir,id+'.enc'),r=await readChecked(f,MAX_SEALED);
  return open(r.raw,k,'archive/'+id,v=>cleanArchive(v,id));
 }
 async function read(){
  await ensurePaths();
  const info=await inspect(stateFile,MAX_SEALED);
  if(!info){
   // A missing active state on an initialized store is data loss, never reset it.
   if(await inspect(keyFile,32)||await inspect(backupFile,MAX_SEALED)||(await fs.readdir(archiveDir)).length)throw corrupt();
   return {state:fresh(),raw:null,info:null,key:null};
  }
  const k=await key(),r=await readChecked(stateFile,MAX_SEALED);
  if(!compare(info,r.info))throw corrupt();
  const state=open(r.raw,k,'state',snapshot);
  // Verify that all referenced encrypted archive files still exist without reading content.
  // Read/decrypt selected archives only when explicitly requested or deduplicating a turn.
  for(let i=0;i<state.archives.length;i+=32){
   const list=state.archives.slice(i,i+32);
   const found=await Promise.all(list.map(a=>inspect(path.join(archiveDir,a.id+'.enc'),MAX_SEALED)));
   if(found.some(x=>!x))throw corrupt();
  }
  return {state,raw:r.raw,info:r.info,key:k};
 }
 async function commit(previous,next){
  if(previous.state.revision>=Number.MAX_SAFE_INTEGER-1)throw full();
  const value=snapshot({...next,revision:previous.state.revision+1}),k=previous.key||await key(true);
  const sealed=seal(value,k,'state'),oldBackup=await inspect(backupFile,MAX_SEALED);
  // Preserve a separately authenticated previous snapshot for manual recovery.
  await durable(backupFile,previous.raw||sealed,oldBackup);
  await durable(stateFile,sealed,previous.info);
  return publicState(value);
 }
 async function putArchive(messages,k){
  const a=makeArchiveRecord(messages,timestamp()),file=path.join(archiveDir,a.id+'.enc');
  if(await inspect(file,MAX_SEALED)){
   // Crash between writing archive and committing manifest: reuse immutable content.
   const old=await archiveRead(a.id,k);
   if(JSON.stringify(old.messages)!==JSON.stringify(a.messages))throw corrupt();
   return archiveMeta(old);
  }
  await durable(file,seal(a,k,'archive/'+a.id),null);
  return archiveMeta(a);
 }
 async function lookup(s,turnId,k){
  const u=s.messages.find(m=>m.turnId===turnId&&m.role==='user');
  if(u)return {user:u,assistant:s.messages.find(m=>m.turnId===turnId&&m.role==='assistant')||null};
  const item=s.archives.find(a=>a.turnIds.includes(turnId));
  if(!item)return null;
  const a=await archiveRead(item.id,k);
  return {user:a.messages.find(m=>m.turnId===turnId&&m.role==='user'),assistant:a.messages.find(m=>m.turnId===turnId&&m.role==='assistant')};
 }
 function cas(s,expected){if(revision(expected)!==s.revision)throw conflict()}
 function nextArchiveCount(s){
  if(!s.settings.autoArchive||s.pending)return 0;
  const threshold=Math.max(s.settings.archiveAfter,s.settings.contextMessages);
  const count=s.messages.length;
  if(count<=threshold)return 0;
  // Archive only complete old turns, retaining at least the configured context.
  const retain=Math.max(s.settings.contextMessages,threshold-12);
  return Math.max(0,Math.floor((count-retain)/2)*2);
 }
 return Object.freeze({
  get:(session=null)=>serialized(async()=>publicState((await read()).state,session)),
  configure:({expectedRevision,patch}={})=>serialized(async()=>{
   const p=await read();cas(p.state,expectedRevision);const updates=settings(patch,true);
   const next={...p.state,settings:{...p.state.settings,...updates}};
   return JSON.stringify(next.settings)===JSON.stringify(p.state.settings)?publicState(p.state):commit(p,next);
  }),
  beginTurn:({expectedRevision,turnId,content,projectId='',projectName='',model:which,attachmentLabel}={})=>serialized(async()=>{
   revision(expectedRevision);
   const id=ident(turnId),draft={content:text(content,MAX_USER_CONTENT,true),...scope(projectId,projectName),model:model(which,true),attachmentLabel:attachment(attachmentLabel)};
   const p=await read(),s=p.state,duplicate=await lookup(s,id,p.key);
   if(duplicate){
    const u=duplicate.user;
    if(!u||u.content!==draft.content||u.projectId!==draft.projectId||u.projectName!==draft.projectName||u.model!==draft.model||u.attachmentLabel!==draft.attachmentLabel)throw conflict();
    return publicState(s);
   }
   cas(s,expectedRevision);if(s.pending)throw fail(409,'Агент уже выполняет предыдущий запрос.');
   if(s.messages.length+2>MAX_MESSAGES||s.archives.length>=MAX_ARCHIVES&&s.settings.autoArchive&&s.messages.length+2>Math.max(s.settings.archiveAfter,s.settings.contextMessages))throw full();
   const created=timestamp(),msg={id:crypto.randomUUID(),role:'user',content:draft.content,created,projectId:draft.projectId,projectName:draft.projectName,model:draft.model,turnId:id,...(draft.attachmentLabel?{attachmentLabel:draft.attachmentLabel}:{})};
   const next={...s,projectId:draft.projectId,projectName:draft.projectName,messages:[...s.messages,msg],pending:{turnId:id,jobId:'',created}};
   // Reserve enough room for a maximum-length terminal message and metadata.
   if(Buffer.byteLength(JSON.stringify(next))>MAX_PLAIN-700000)throw full();
   return commit(p,next);
  }),
  bindJob:({turnId,jobId}={})=>serialized(async()=>{
   const id=ident(turnId),j=ident(jobId),p=await read(),s=p.state;
   if(s.pending?.turnId===id){
    if(s.pending.jobId===j)return publicState(s);
    if(s.pending.jobId)throw conflict();
    return commit(p,{...s,pending:{...s.pending,jobId:j}});
   }
   const prior=await lookup(s,id,p.key);
   if(prior?.assistant?.jobId===j)return publicState(s);
   throw conflict();
  }),
  finishTurn:({turnId,jobId='',content='',model:which='',status,files=[],error}={})=>serialized(async()=>{
   const id=ident(turnId),j=job(jobId),body=text(content,MAX_CONTENT),m=model(which),outputs=fileList(files),err=error===undefined?'':text(error,500);
   if(!statuses.has(status)||status==='done'&&!j)throw invalid();
   const p=await read(),s=p.state;
   if(s.pending?.turnId!==id){
    const prior=await lookup(s,id,p.key);
    if(prior?.assistant?.jobId===j&&prior.assistant.status===status)return publicState(s);
    throw conflict();
   }
   if(s.pending.jobId!==j)throw conflict();
   const u=s.messages.at(-1);
   if(!u||u.role!=='user'||u.turnId!==id)throw corrupt();
   let next={...s,pending:null,messages:[...s.messages,{id:crypto.randomUUID(),role:'assistant',content:body,created:timestamp(),projectId:u.projectId,projectName:u.projectName,model:m||u.model,turnId:id,status,jobId:j,files:outputs,...(err?{error:err}:{})}]};
   const count=nextArchiveCount(next);
   if(count&&next.archives.length<MAX_ARCHIVES){
    const old=next.messages.slice(0,count);
    try{
     const a=await putArchive(old,p.key);
     next={...next,messages:next.messages.slice(count),archives:[...next.archives,a]};
    }catch(e){
     // Keep the entire turn active if archival failed; never lose a result.
     // A subsequent manual or automatic archive can retry the operation.
     if(next.messages.length>MAX_MESSAGES||Buffer.byteLength(JSON.stringify(next))>MAX_PLAIN)throw e;
    }
   }
   return commit(p,next);
  }),
  appendCallSummary:({callId,content,model:which,projectId='',projectName='',durationMs,turnCount,startedAt,endedAt,callDeviceScope}={})=>serialized(async()=>{
   const id=ident(callId),turnId=ident('call-summary-'+id),body=text(content,MAX_CONTENT,true),m=model(which,true),sc=scope(projectId,projectName),p=await read(),s=p.state,duplicate=await lookup(s,turnId,p.key),legacy=duplicate?null:await lookup(s,id,p.key);
   if(duplicate){if(duplicate.user?.kind!=='call-summary'||duplicate.assistant?.kind!=='call-summary')throw conflict();return publicState(s)}if(legacy?.user?.kind==='call-summary'&&legacy.assistant?.kind==='call-summary')return publicState(s);
   if(s.pending)throw fail(409,'Дождитесь завершения обычного запроса перед сохранением итогов звонка.');
   const extra={kind:'call-summary',callId:id,...(callDeviceScope?{callDeviceScope}:{}),durationMs,turnCount,...(startedAt!==undefined&&endedAt!==undefined?{startedAt,endedAt}:{})};const created=timestamp();
   let next={...s,messages:[...s.messages,{id:crypto.randomUUID(),role:'user',content:'Итоги голосового звонка',created,...sc,model:m,turnId,...extra},{id:crypto.randomUUID(),role:'assistant',content:body,created,...sc,model:m,turnId,status:'done',jobId:id,files:[],...extra}]};
   const count=nextArchiveCount(next);if(count&&s.archives.length<MAX_ARCHIVES){try{const a=await putArchive(next.messages.slice(0,count),p.key);next={...next,messages:next.messages.slice(count),archives:[...s.archives,a]}}catch(e){if(next.messages.length>MAX_MESSAGES||Buffer.byteLength(JSON.stringify(next))>MAX_PLAIN)throw e}}
   return commit(p,next);
  }),
  hidden:(session=null)=>serialized(async()=>{const {state:s}=await read();const view={revision:s.revision,messages:hiddenMessages(s).map(m=>({...m,...(m.files?{files:[...m.files]}:{})}))};return session?scopedDialog(view,session):view}),
  setVisibility:({expectedRevision,turnId,messageId,mode,hidden}={},session=null)=>serialized(async()=>{
   if(!['message','turn'].includes(mode)||typeof hidden!=='boolean')throw invalid();const id=ident(turnId),targetId=messageId===undefined?null:ident(messageId);if(mode==='message'&&!targetId)throw invalid();
   const p=await read(),s=p.state;cas(s,expectedRevision);if(s.pending)throw fail(409,'Завершите или отмените запрос перед изменением истории.');
   const pair=s.messages.filter(m=>m.turnId===id);if(pair.length!==2||session&&!pair.every(m=>visibleDialogMessage(m,session)))throw fail(404,'Реплика не найдена в активном диалоге.');if(targetId&&!pair.some(m=>m.id===targetId))throw fail(404,'Реплика не найдена.');
   const ids=new Set((mode==='turn'||pair.some(m=>m.kind==='call-summary')?pair:pair.filter(m=>m.id===targetId)).map(m=>m.id));let changed=false;const at=timestamp(),messages=s.messages.map(m=>{if(!ids.has(m.id)||isHidden(m)===hidden)return m;changed=true;if(hidden)return {...m,hiddenAt:at};const {hiddenAt,...visible}=m;return visible});
   return changed?commit(p,{...s,messages}):publicState(s);
  }),
  archive:({expectedRevision}={},session=null)=>serialized(async()=>{
   const p=await read(),s=p.state;cas(s,expectedRevision);if(s.pending)throw fail(409,'Завершите или отмените запрос перед архивацией.');
   const selected=session?s.messages.filter(m=>visibleDialogMessage(m,session)):s.messages;
   if(!selected.length){if(!s.projectId)return publicState(s);return commit(p,{...s,projectId:'',projectName:''})}
   if(s.archives.length>=MAX_ARCHIVES)throw full();
   const a=await putArchive(selected,p.key),remaining=session?s.messages.filter(m=>!visibleDialogMessage(m,session)):[];
   return commit(p,{...s,projectId:'',projectName:'',messages:remaining,archives:[...s.archives,a]});
  }),
  readArchive:(id,session=null)=>serialized(async()=>{
   if(typeof id!=='string'||!ARCHIVE_ID.test(id))throw invalid();
   const p=await read(),meta=p.state.archives.find(a=>a.id===id);
   if(!meta)throw fail(404,'Архив не найден.');
   const a=await archiveRead(id,p.key);
   if(JSON.stringify(archiveMeta(a))!==JSON.stringify(meta))throw corrupt();
   return session?scopedMessageView(archivePublic(a),session):archivePublic(a);
  })
 });
}
