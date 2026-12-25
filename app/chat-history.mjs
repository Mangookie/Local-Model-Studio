
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const FILE='chat-history.enc';
const KEY='chat-history.key';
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
    if(!ownObject(r)||!['library','project'].includes(r.storage)||!['image','video','audio','text'].includes(r.kind)||!Number.isSafeInteger(r.size)||r.size<1||r.size>100*1024*1024)throw invalid();
    const name=validateText(r.name,160,true),original=validateText(r.original??name,160,true);
    if(/[\\/:*?"<>|\u0000-\u001f]/.test(name)||name.startsWith('.')||name.endsWith('.'))throw invalid();
    const base={storage:r.storage,name,original,kind:r.kind,size:r.size};
    if(r.storage==='library'){const category=validateText(r.category,100);if(/[\\/:*?"<>|\u0000-\u001f]/.test(category)||category==='.'||category==='..')throw invalid();return {...base,category}}
    const projectId=validateText(r.projectId,80,true);if(!/^[A-Za-z0-9_-]+$/.test(projectId)||r.path!=='Attachments/'+name)throw invalid();
    return {...base,projectId,path:r.path};
  })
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
    for(const flag of ['pinned','archived']){
      if(!Object.hasOwn(c,flag))continue;
      if(typeof c[flag]!=='boolean')throw invalid();
      flags[flag]=c[flag];
    }
    if(c.chatMode!==undefined){if(!['chat','quick','deep','image','visual','online'].includes(c.chatMode))throw invalid();flags.chatMode=c.chatMode;}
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
        return {role:m.role,content:validateText(m.content,100000),model:validateText(m.model??'',128),hadImage:!!m.hadImage,...(m.attachmentRefs===undefined?{}:{attachmentRefs:validateAttachmentRefs(m.attachmentRefs)})};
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

export function createChatHistory(dataDirectory){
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
      const key=await fs.readFile(keyFile);
      if(key.length!==32)throw corrupt();
      return key;
    }
    if(!allowCreate)throw corrupt();
    const key=crypto.randomBytes(32);
    try{await fs.writeFile(keyFile,key,{flag:'wx',mode:0o600});return key;}
    catch(error){if(error.code==='EEXIST')return readKey(false);throw error;}
  }
  async function read(){
    await checkRoot();
    const info=await inspectFile(historyFile,6*1024*1024);
    if(!info)return {revision:0,chats:[]};
    try {
      const sealed=JSON.parse(await fs.readFile(historyFile,'utf8'));
      if(sealed.v!==1||typeof sealed.iv!=='string'||typeof sealed.tag!=='string'||typeof sealed.data!=='string')throw corrupt();
      const iv=Buffer.from(sealed.iv,'base64'),tag=Buffer.from(sealed.tag,'base64'),payload=Buffer.from(sealed.data,'base64');
      if(iv.length!==12||tag.length!==16||payload.length>MAX_BYTES+1024)throw corrupt();
      const decipher=crypto.createDecipheriv('aes-256-gcm',await readKey(false),iv);
      decipher.setAAD(AAD);decipher.setAuthTag(tag);
      const plain=Buffer.concat([decipher.update(payload),decipher.final()]).toString('utf8');
      return snapshot(JSON.parse(plain));
    } catch {throw corrupt();}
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
    const temp=path.join(root,'.chat-history-'+crypto.randomUUID()+'.tmp');
    let created=false;
    try{
      await fs.writeFile(temp,sealed,{flag:'wx',mode:0o600});created=true;
      await fs.rename(temp,historyFile);
    }finally{if(created)await fs.unlink(temp).catch(error=>{if(error.code!=='ENOENT')throw error;});}
    return next;
  }
  return {get:()=>serialized(read),put:input=>serialized(()=>write(input))};
}
