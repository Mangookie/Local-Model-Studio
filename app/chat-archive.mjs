import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {ensureChatStorage,uploadChatStorage,readChatStorage,storeChatStorageBytes,downloadChatStorage,verifyChatStorageFile,verifyChatRecordStamp} from './file-exchange.mjs';
const ID=/^[A-Za-z0-9_-]{1,80}$/;
const PROJECT_ID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const RESULT=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(png|wav|txt|mp4)$/;
const KINDS={image:new Set(['.png','.jpg','.jpeg','.webp','.heic','.heif','.gif','.bmp']),video:new Set(['.mp4','.mov','.webm']),audio:new Set(['.wav','.mp3','.ogg','.m4a','.flac','.aac','.webm']),text:new Set(['.txt','.md','.csv','.json'])};
const fail=(status,message)=>Object.assign(new Error(message),{status});
function idOf(value){if(typeof value!=='string'||!ID.test(value))throw fail(400,'Некорректный чат');return value}
function projectOf(value){if(value===undefined||value==='')return '';if(typeof value!=='string'||!PROJECT_ID.test(value))throw fail(400,'Некорректный проект чата');return value}
function nameOf(value,kind){if(typeof value!=='string'||!value||value.length>160||value.trim()!==value||value.startsWith('.')||/[\\/:*?"<>|\u0000-\u001f]/.test(value)||!KINDS[kind]?.has(path.extname(value).toLowerCase()))throw fail(400,'Некорректное вложение чата');return value}
function maxFor(kind){return kind==='image'?20*1024*1024:kind==='text'?128*1024:100*1024*1024}
async function stat(file){try{return await fs.lstat(file)}catch(e){if(e.code==='ENOENT')return null;throw e}}
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
const equalPath=(a,b)=>path.relative(a,b)==='';
const stamp=s=>s&&[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':');
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function aad(chatId,projectId){return Buffer.from('studio-chat-record/v1/'+(projectId||'general')+'/'+chatId)}
function seal(value,key,context){const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(context);const data=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);return Buffer.from(JSON.stringify({v:1,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')}),'utf8')}
function unseal(raw,key,context){const value=JSON.parse(raw.toString('utf8'));if(value.v!==1)throw fail(409,'Неизвестный формат архива чата');const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(value.iv,'base64'));d.setAAD(context);d.setAuthTag(Buffer.from(value.tag,'base64'));return JSON.parse(Buffer.concat([d.update(Buffer.from(value.data,'base64')),d.final()]).toString('utf8'))}
export function createChatArchive({dataDirectory,projectDirectory,readLegacy,readOutput,json}){
 const root=path.resolve(dataDirectory),seen=new Map();let writes=0,active=0;
 async function directory(projectId,chatId,attachments=false){
   const id=idOf(chatId),project=projectOf(projectId),base=project?await projectDirectory(project):root;
   return ensureChatStorage(base,['Chats','chat-'+id,...(attachments?['Attachments']:[])]);
 }
 async function readRef(ref,signal){const id=idOf(ref.chatId),project=projectOf(ref.projectId),name=nameOf(ref.name,ref.kind);if(!Number.isSafeInteger(ref.size)||ref.size<1||ref.size>maxFor(ref.kind))throw fail(400,'Некорректный размер вложения');return readChatStorage(await directory(project,id,true),name,ref.size,signal)}
 async function handle(req,res,url){
   if(active>=6)throw fail(429,'Слишком много файловых операций');active++;let writing=false;
   try{
     const chatId=idOf(url.searchParams.get('chat')),projectId=projectOf(url.searchParams.get('project')||''),kind=url.searchParams.get('kind'),name=nameOf(url.searchParams.get('name'),kind);
     const dir=await directory(projectId,chatId,true);
     if(req.method==='GET'&&url.pathname==='/v1/chat-attachments/download')return await downloadChatStorage(res,dir,name);
     if(req.method!=='POST'||url.pathname!=='/v1/chat-attachments/upload')throw fail(404,'Маршрут не найден');
     if(writes>=2)throw fail(429,'Слишком много загрузок');writes++;writing=true;
     const result=await uploadChatStorage(req,res,dir,name,maxFor(kind));
     return json(res,201,{storage:'chat',chatId,projectId,name,kind,size:result.size});
   }finally{active--;if(writing)writes--}
 }
 async function replaceRecord(dir,chat,key,files,locationProject){
   const file=path.join(dir,'chat.enc'),context=aad(chat.id,locationProject),before=await stat(file),dirInfo=await fs.lstat(dir);
   if(before){if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1||before.size>10*1024*1024||!equalPath(await fs.realpath(file),file))throw fail(409,'Архив чата недоступен');const old=unseal(await fs.readFile(file),key,context);if(old.chat?.id!==chat.id)throw fail(409,'Архив принадлежит другому чату')}
   const bytes=seal({chat,attachments:files},key,context),tmp=path.join(dir,'.chat-'+crypto.randomUUID()+'.tmp');let h,owned;
   try{
     h=await fs.open(tmp,'wx',0o600);owned=await h.stat();await h.writeFile(bytes);await h.sync();await h.close();h=null;
     const current=await stat(file),parent=await fs.lstat(dir);
     if(!same(dirInfo,parent)||!equalPath(await fs.realpath(dir),dir)||!same(owned,await fs.lstat(tmp))||(before?(!current||!same(before,current)||current.mtimeMs!==before.mtimeMs):!!current))throw fail(409,'Архив изменился во время сохранения');
     await fs.rename(tmp,file);
   }finally{if(h)await h.close().catch(()=>{});try{const st=await stat(tmp);if(owned&&st&&same(owned,st)&&same(dirInfo,await fs.lstat(dir)))await fs.unlink(tmp)}catch{}}
 }
 function refs(chat){const unique=new Map();for(const m of chat.messages){
   for(const ref of m.attachmentRefs||[]){if(ref?.name)unique.set(JSON.stringify([ref.storage,ref.projectId,ref.chatId,ref.category,ref.name]),{ref})}
   if(m.role==='assistant'){for(const match of String(m.content).matchAll(/(?:\x60{3}|~{3})studio-media[ \t]*\r?\n([^\n]+)\r?\n(?:\x60{3}|~{3})/g)){try{const f=JSON.parse(match[1]);if(RESULT.test(String(f.file)))unique.set('output:'+f.file,{output:f.file})}catch{}}}
 }return [...unique.values()]}
 async function sync(snapshot,key,previous=null){
   let missing=0,failed=0,saved=0;
   for(const chat of snapshot.chats){
     const fingerprint=crypto.createHash('sha256').update(JSON.stringify(chat)).digest('hex'),cacheKey=(chat.projectId||'')+'/'+chat.id;
     const cached=seen.get(cacheKey);
     // Fast metadata-only check on ordinary sync polling; periodically resolve the
     // registered project location again and run the full native path checks.
     if(cached?.fingerprint===fingerprint&&Date.now()-cached.checkedAt<60000){
       try{
         if(await verifyChatRecordStamp(cached.dir)===cached.record){
           let unchanged=true;for(const f of cached.files){if(await verifyChatStorageFile(path.join(cached.dir,'Attachments'),f.name,f.size,{native:false})!==f.stamp){unchanged=false;break}}
           if(unchanged)continue;
         }
       }catch{}
     }
     try{
       let project=chat.projectId||'',dir;try{dir=await directory(project,chat.id)}catch(e){if(!project||![400,404].includes(e.status))throw e;project='';dir=await directory('',chat.id)}const attachments=await ensureChatStorage(dir,['Attachments']),manifest=[],recordFile=path.join(dir,'chat.enc');
       const recordInfo=await stat(recordFile);
       // Cached records are still checked for removal, changes, and missing attachments.
       if(cached?.fingerprint===fingerprint&&cached.project===project&&cached.record===stamp(recordInfo)){
         let ok=true;for(const f of cached.files){try{if(await verifyChatStorageFile(attachments,f.name,f.size)!==f.stamp)ok=false}catch{ok=false}}
         if(ok){cached.checkedAt=Date.now();cached.dir=dir;continue;}
       }
       let oldFiles=cached?.files||[];
       if(recordInfo){
         if(!recordInfo.isFile()||recordInfo.isSymbolicLink()||recordInfo.nlink!==1||recordInfo.size>10*1024*1024||!equalPath(await fs.realpath(recordFile),recordFile))throw fail(409,'Архив чата недоступен');
         const prior=unseal(await fs.readFile(recordFile),key,aad(chat.id,project));
         if(prior.chat?.id!==chat.id||!Array.isArray(prior.attachments))throw fail(409,'Архив принадлежит другому чату');
         oldFiles=prior.attachments;
       }
       const previousHashes=new Map(oldFiles.filter(f=>typeof f.sha256==='string').map(f=>[f.name,f.sha256]));
       const checked=[];
       for(const item of refs(chat)){
         try{
           const name=item.ref?.name||item.output;
           // Same-chat originals are already in the folder. Older attachments
           // and generated results get a verified no-overwrite copy.
           const own=item.ref?.storage==='chat'&&idOf(item.ref.chatId)===chat.id&&(item.ref.projectId||'')===project;
           if(own)nameOf(name,item.ref.kind);
           const bytes=own?await readChatStorage(attachments,name,item.ref.size):item.output?await readOutput(item.output):item.ref.storage==='chat'?await readRef(item.ref):await readLegacy(item.ref);
           const sha256=digest(bytes),oldHash=previousHashes.get(name);
           if(oldHash&&oldHash!==sha256)throw fail(409,'Контрольная сумма вложения изменилась');
           if(!own)await storeChatStorageBytes(attachments,name,bytes);
           const meta={name,size:bytes.length,source:item.output?'result':item.ref.storage,sha256};
           const fileStamp=await verifyChatStorageFile(attachments,name,bytes.length);
           manifest.push(meta);checked.push({...meta,stamp:fileStamp});
         }catch{const name=item.ref?.name||item.output,sha256=previousHashes.get(name);missing++;manifest.push({name,unavailable:true,...(sha256?{sha256}:{})})}
       }
       await replaceRecord(dir,chat,key,manifest,project);saved++;
       if(!manifest.some(x=>x.unavailable)&&project===(chat.projectId||'')){const record=await stat(recordFile);seen.set(cacheKey,{fingerprint,project,dir,record:stamp(record),files:checked,checkedAt:Date.now()})}
       else seen.delete(cacheKey);
     }catch{failed++}
   }
   // Delete only the authenticated old record when the user deletes/moves a chat;
   // its actual attached files are retained, consistent with the existing UI.
   if(previous)for(const old of previous.chats){const next=snapshot.chats.find(c=>c.id===old.id);if(next&&(next.projectId||'')===(old.projectId||''))continue;if(next&&!seen.has((next.projectId||'')+'/'+next.id))continue;
     try{const dir=await directory(old.projectId||'',old.id),file=path.join(dir,'chat.enc'),info=await stat(file);if(info?.isFile()&&!info.isSymbolicLink()&&info.nlink===1&&equalPath(await fs.realpath(file),file)){const value=unseal(await fs.readFile(file),key,aad(old.id,old.projectId||''));if(value.chat?.id===old.id&&same(info,await fs.lstat(file)))await fs.unlink(file)}seen.delete((old.projectId||'')+'/'+old.id)}catch{failed++}
   }
   return {saved,missing,failed};
 }
 return {handle,readRef,sync};
}
