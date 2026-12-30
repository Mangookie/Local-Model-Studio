
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const FILE='chat-history.enc';
const KEY='chat-history.key';
const BACKUP='chat-history.previous.enc';
const MAX_CHARS=1_600_000;
const MAX_BYTES=4*1024*1024;
const AAD=Buffer.from('local-ai-studio/chat-history/v1');
const fail=(status,message)=>Object.assign(new Error(message),{status});
const invalid=()=>fail(400,'Некорректный формат истории чатов');
const ownObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const samePath=(a,b)=>process.platform==='win32'?path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase():path.resolve(a)===path.resolve(b);
function validateText(value,max,required=false){
  if(typeof value!=='string'||value.length>max||(required&&!value.trim()))throw invalid();
  return value;
}
function validateAttachmentRefs(items){
  if(items===undefined)return undefined;
  if(!Array.isArray(items)||items.length>4)throw invalid();
  return items.map(r=>{
    if(!ownObject(r)||!['library','project','chat'].includes(r.storage)||!['image','video','audio','text'].includes(r.kind)||!Number.isSafeInteger(r.size)||r.size<1||r.size>100*1024*1024)throw invalid();
    const name=validateText(r.name,160,true),original=validateText(r.original??name,160,true);
    if(/[\\/:*?"<>|\u0000-\u001f]/.test(name)||name.startsWith('.')||name.endsWith('.'))throw invalid();
    const base={storage:r.storage,name,original,kind:r.kind,size:r.size};
    if(r.storage==='chat'){const chatId=validateText(r.chatId,80,true),projectId=validateText(r.projectId??'',80);if(!/^[A-Za-z0-9_-]+$/.test(chatId)||projectId&&!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(projectId))throw invalid();return {...base,chatId,projectId}}
    if(r.storage==='library'){const category=validateText(r.category,100);if(/[\\/:*?"<>|\u0000-\u001f]/.test(category)||category==='.'||category==='..')throw invalid();return {...base,category}}
    const projectId=validateText(r.projectId,80,true);if(!/^[A-Za-z0-9_-]+$/.test(projectId)||r.path!=='Attachments/'+name)throw invalid();
    return {...base,projectId,path:r.path};
  })
}

function validateMessageStats(value){
  if(!ownObject(value))throw invalid();const stats={};
  if(value.tokens!==undefined){if(!Number.isSafeInteger(value.tokens)||value.tokens<0||value.tokens>1000000000)throw invalid();stats.tokens=value.tokens}
  for(const k of ['seconds','totalSeconds','loadSeconds','promptSeconds','queueSeconds','cleanupSeconds'])if(value[k]!==undefined){if(typeof value[k]!=='number'||!Number.isFinite(value[k])||value[k]<0||value[k]>864000)throw invalid();stats[k]=value[k]}
  return stats;
}
function validateSources(value){
 if(value===undefined)return undefined;if(!Array.isArray(value)||value.length>4)throw invalid();let budget=3600;
 return value.map(x=>{if(!ownObject(x)||typeof x.url!=='string'||!/^https:\/\//i.test(x.url))throw invalid();const text=validateText(x.text,3600);budget-=text.length;if(budget<0)throw invalid();return {title:validateText(x.title,160),url:validateText(x.url,2048),text}})
}
function validateContext(value){
 if(value===undefined||value===null)return undefined;if(!ownObject(value))throw invalid();const out={};
 for(const key of ['files','webSources','attachments'])if(Array.isArray(value[key])){
  const limit=key==='webSources'?8:20;if(value[key].length>limit)throw invalid();
  out[key]=value[key].map(x=>{if(!ownObject(x))throw invalid();const clean={};for(const k of ['path','title','url','ocr','via','recognizedBy','verification','secondRecognizedBy'])if(x[k]!==undefined)clean[k]=validateText(x[k],k==='url'?2048:k==='path'?400:160);for(const k of ['truncated','visual','verified','ocrDiffered'])if(x[k]!==undefined)clean[k]=!!x[k];return clean})
 }
 for(const k of ['omitted','omittedImages','truncated'])if(value[k]!==undefined)out[k]=!!value[k];
 if(ownObject(value.photoGrounding))out.photoGrounding={verified:!!value.photoGrounding.verified,transcription:validateText(value.photoGrounding.transcription??'',4000)};
 if(ownObject(value.snapshot))out.snapshot={guidance:validateText(value.snapshot.guidance??'',1300),project:validateText(value.snapshot.project??'',3400),web:validateText(value.snapshot.web??'',3400)};
 return out;
}
function validateChats(chats){
  if(!Array.isArray(chats)||chats.length>30)throw invalid();
  const ids=new Set();
  const clean=chats.map(c=>{
    if(!ownObject(c)||!Array.isArray(c.messages)||c.messages.length>100)throw invalid();
    const id=validateText(c.id,80,true);
    if(!/^[a-zA-Z0-9_-]+$/.test(id)||ids.has(id))throw invalid();ids.add(id);
    if(!Number.isSafeInteger(c.updated)||c.updated<0)throw invalid();
    const project={};
    const flags={};
    for(const flag of ['pinned','archived','titleManual']){
      if(!Object.hasOwn(c,flag))continue;
      if(typeof c[flag]!=='boolean')throw invalid();
      flags[flag]=c[flag];
    }
    if(c.chatMode!==undefined){if(!['chat','quick','deep','image','visual','online'].includes(c.chatMode))throw invalid();flags.chatMode=c.chatMode;}
    if(c.chatMode==='online'&&c.onlineChoice!==undefined){const v=c.onlineChoice;if(!ownObject(v)||!['openrouter','groq','gemini'].includes(v.provider)||typeof v.model!=='string'||!v.model.length||v.model.length>180)throw invalid();flags.onlineChoice={provider:v.provider,model:v.model};}
    if(c.projectId!==undefined&&c.projectId!==''){
      const projectId=validateText(c.projectId,80,true);
      if(!/^[a-zA-Z0-9_-]+$/.test(projectId))throw invalid();
      const selected=c.selectedFiles??[];
      if(!Array.isArray(selected)||selected.length>20)throw invalid();
      const selectedFiles=Array.from(new Set(selected.map(name=>{
        const file=validateText(name,400,true);
        if(/^[\\\/]|[:\u0000-\u001f]/.test(file)||file.includes('\\')||file.split('/').some(part=>!part||part==='.'||part==='..'))throw invalid();
        return file;
      })));
      Object.assign(project,{projectId,projectName:validateText(c.projectName??'',100),selectedFiles});
    }
    return {id,title:validateText(c.title,100,true),model:validateText(c.model??'',128),reasoning:!!c.reasoning,
      updated:c.updated,...project,...flags,messages:c.messages.map(m=>{
        if(!ownObject(m)||!['user','assistant'].includes(m.role))throw invalid();
        return {role:m.role,content:validateText(m.content,100000),model:validateText(m.model??'',128),hadImage:!!m.hadImage,...(m.role==='assistant'&&m.outputTruncated===true?{outputTruncated:true}:{}),...(m.role==='assistant'&&['segments','time','context','size','no-progress'].includes(m.continuationLimit)?{continuationLimit:m.continuationLimit}:{}),...(m.role==='assistant'&&['cancelled','error'].includes(m.outputInterrupted)?{outputInterrupted:m.outputInterrupted}:{}),...(m.role==='assistant'&&m.stats!==undefined?{stats:validateMessageStats(m.stats)}:{}),...(m.role==='user'&&m.origin!==undefined?{origin:validateText(m.origin,160,true).replace(/[\p{Cc}\p{Cf}]/gu,'').trim()}:{}),...(m.attachmentRefs===undefined?{}:{attachmentRefs:validateAttachmentRefs(m.attachmentRefs)}),...(m.fileText?{fileText:validateText(m.fileText,64000)}:{}),...(m.webSources?.length?{webSources:validateSources(m.webSources)}:{}),...(m.context?{context:validateContext(m.context)}:{})};
      })};
  });
  const str=JSON.stringify(clean);
  if(str.length>MAX_CHARS||Buffer.byteLength(str)>MAX_BYTES)throw fail(413,'История превышает допустимый размер');
  return clean;
}
function snapshot(input){
  if(!ownObject(input)||!Number.isSafeInteger(input.revision)||input.revision<0)throw invalid();
  return {revision:input.revision,chats:validateChats(input.chats)};
}
async function inspectFile(file,max){
  let info;
  try{info=await fs.lstat(file);}catch(error){if(error.code==='ENOENT')return null;throw error;}
  if(!info.isFile()||info.isSymbolicLink()||info.nlink!==1||info.size>max||!samePath(await fs.realpath(file),file))throw fail(500,'Хранилище истории недоступно');
  return info;
}
function corrupt(){return fail(500,'Не удалось прочитать защищённую историю. Исходные данные не изменены.');}

export function createChatHistory(dataDirectory,{archive}={}){
  const root=path.resolve(dataDirectory), historyFile=path.join(root,FILE), keyFile=path.join(root,KEY);
  let chain=Promise.resolve();
  function serialized(action){
    const result=chain.then(action,action);chain=result.catch(()=>{});return result;
  }
  async function checkRoot(){
    const stat=await fs.lstat(root);
    if(!stat.isDirectory()||stat.isSymbolicLink()||!samePath(await fs.realpath(root),root))throw fail(500,'Хранилище истории недоступно');
  }
  async function readKey(allowCreate=false){
    const info=await inspectFile(keyFile,32);
    if(info){
      if(info.size!==32)throw corrupt();
      const h=await fs.open(keyFile,'r');
      try{
        if(!sameIdentity(info,await h.stat()))throw corrupt();
        const key=await h.readFile();
        if(key.length!==32||!sameIdentity(info,await h.stat())||!sameIdentity(info,await inspectFile(keyFile,32)))throw corrupt();
        return key;
      }finally{await h.close()}
    }
    if(!allowCreate)throw corrupt();
    const key=crypto.randomBytes(32);
    try{const h=await fs.open(keyFile,'wx',0o600);try{await h.writeFile(key);await h.sync()}finally{await h.close()}return key;}
    catch(error){if(error.code==='EEXIST')return readKey(false);throw error;}
  }
  const backupFile=path.join(root,BACKUP);
  const sameIdentity=(a,b)=>!!a&&!!b&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs;
  async function authenticatedFile(file,key){
    try{
      const first=await inspectFile(file,6*1024*1024);if(!first)throw corrupt();
      const h=await fs.open(file,'r');let raw;
      try{
        if(!sameIdentity(first,await h.stat()))throw corrupt();
        raw=await h.readFile();
        if(!sameIdentity(first,await h.stat())||!sameIdentity(first,await inspectFile(file,6*1024*1024)))throw corrupt();
      }finally{await h.close()}
      const sealed=JSON.parse(raw.toString('utf8'));
      if(sealed.v!==1||typeof sealed.iv!=='string'||typeof sealed.tag!=='string'||typeof sealed.data!=='string')throw corrupt();
      const iv=Buffer.from(sealed.iv,'base64'),tag=Buffer.from(sealed.tag,'base64'),payload=Buffer.from(sealed.data,'base64');
      if(iv.length!==12||tag.length!==16||payload.length>MAX_BYTES+1024)throw corrupt();
      const decipher=crypto.createDecipheriv('aes-256-gcm',key,iv);
      decipher.setAAD(AAD);decipher.setAuthTag(tag);
      const plain=Buffer.concat([decipher.update(payload),decipher.final()]).toString('utf8');
      return {value:snapshot(JSON.parse(plain)),raw,info:first};
    }catch{throw corrupt()}
  }
  async function read(){
    await checkRoot();
    const info=await inspectFile(historyFile,6*1024*1024);
    if(!info){
      // A missing index in an already initialized store is data loss, not a new history.
      if(await inspectFile(keyFile,32)||await inspectFile(backupFile,6*1024*1024))throw corrupt();
      return {revision:0,chats:[]};
    }
    return (await authenticatedFile(historyFile,await readKey(false))).value;
  }
  async function durableReplace(file,bytes,expected){
    const rootInfo=await fs.lstat(root),temp=path.join(root,'.chat-history-'+crypto.randomUUID()+'.tmp');
    let h,owned;
    try{
      h=await fs.open(temp,'wx',0o600);owned=await h.stat();
      await h.writeFile(bytes);await h.sync();await h.close();h=null;
      await checkRoot();
      const parent=await fs.lstat(root),current=await inspectFile(file,6*1024*1024),tmp=await fs.lstat(temp);
      if(rootInfo.dev!==parent.dev||rootInfo.ino!==parent.ino||tmp.dev!==owned.dev||tmp.ino!==owned.ino||tmp.size!==Buffer.byteLength(bytes)||tmp.nlink!==1||
        (expected?(!current||!sameIdentity(expected,current)):!!current))throw corrupt();
      await fs.rename(temp,file);
    }finally{
      if(h)await h.close().catch(()=>{});
      if(owned){try{const tmp=await fs.lstat(temp),parent=await fs.lstat(root);if(tmp.dev===owned.dev&&tmp.ino===owned.ino&&rootInfo.dev===parent.dev&&rootInfo.ino===parent.ino)await fs.unlink(temp)}catch{}}
    }
  }
  async function ensureBackup(){
    await checkRoot();const info=await inspectFile(historyFile,6*1024*1024);if(!info){await read();return null}
    const key=await readKey(false),current=await authenticatedFile(historyFile,key),existing=await inspectFile(backupFile,6*1024*1024);
    if(!existing)await durableReplace(backupFile,current.raw,null);
    const verified=await authenticatedFile(backupFile,key);
    return {revision:verified.value.revision,chats:verified.value.chats.length};
  }
  async function write(value){
    const previous=await read();
    const requested=snapshot(value);
    if(requested.revision!==previous.revision)throw fail(409,'История изменилась на другом устройстве. Загрузите актуальную версию.');
    if(previous.revision>=Number.MAX_SAFE_INTEGER-1)throw fail(500,'Хранилище истории недоступно');
    const next={revision:previous.revision+1,chats:requested.chats};
    const key=await readKey(previous.revision===0);
    const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(AAD);
    const bytes=Buffer.concat([cipher.update(JSON.stringify(next),'utf8'),cipher.final()]);
    if(bytes.length>MAX_BYTES+1024)throw fail(413,'История превышает допустимый размер');
    const sealed=JSON.stringify({v:1,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:bytes.toString('base64')});
    // Keep one authenticated encrypted snapshot of the previous successful revision.
    // Never silently roll back: readers reject a missing/corrupt primary.
    const old=previous.revision?await authenticatedFile(historyFile,key):null;
    if(old&&old.value.revision!==previous.revision)throw fail(409,'История изменилась во время сохранения');
    const backupBefore=await inspectFile(backupFile,6*1024*1024);
    await durableReplace(backupFile,old?old.raw:Buffer.from(sealed,'utf8'),backupBefore);
    await durableReplace(historyFile,Buffer.from(sealed,'utf8'),old?.info??null);
    if(archive){try{next.archiveStatus=await archive.sync(next,key,previous)}catch{next.archiveStatus={failed:1,missing:0,saved:0}}}
    return next;
  }
  return {ensureBackup:()=>serialized(ensureBackup),get:()=>serialized(async()=>{const value=await read();if(archive&&value.chats.length){try{value.archiveStatus=await archive.sync(value,await readKey(false))}catch{value.archiveStatus={failed:1,missing:0,saved:0}}}return value}),put:input=>serialized(()=>write(input))};
}
