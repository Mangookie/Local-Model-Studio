import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const KEY=/^[0-9a-f]{64}$/;
const ID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const SALT=/^[0-9a-f]{48}$/;
const KINDS=new Set(['desktop','laptop','phone','tablet','other','browser-companion']);
const MAX_DEVICES=32, MAX_BYTES=64*1024, SEEN_INTERVAL=300_000;
const SELF_KEY_WINDOW=60_000, SELF_KEY_LIMIT=4;
const err=(status,message)=>Object.assign(new Error(message),{status});
const digest=(token,salt)=>crypto.createHash('sha256').update(Buffer.from(salt,'hex')).update(Buffer.from(token,'hex')).digest('hex');
const validTime=n=>Number.isSafeInteger(n)&&n>=0;
function validatedName(value){
 if(typeof value!=='string'||/[\p{Cc}\p{Cf}]/u.test(value)||!(value=value.trim())||Array.from(value).length>60)throw err(400,'Введите название устройства до 60 символов без управляющих символов.');
 return value;
}
function validatedKind(value){if(!KINDS.has(value))throw err(400,'Выберите тип устройства.');return value}
function cleanInput(value,allowed){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!allowed.includes(k)))throw err(400,'Некорректные данные устройства.');return value}
function publicDevice(d){return {id:d.id,name:d.name,kind:d.kind,scope:d.scope==='companion'?'companion':'workspace',createdAt:d.createdAt,lastSeenAt:d.lastSeenAt,active:d.lastSeenAt!==null,...(d.browserScope?{sharedAgent:d.sharedAgent===true}:{})}}
function stateValid(value){
 if(value?.version!==1||!Array.isArray(value.devices)||value.devices.length>MAX_DEVICES||new Set(value.devices.map(d=>d?.id)).size!==value.devices.length)return false;
 const scoped=value.devices.filter(d=>d?.browserScope!==undefined);if(new Set(scoped.map(d=>d.browserScope)).size!==scoped.length)return false;
 return value.devices.every(d=>{
  if(!d||!ID.test(d.id)||!SALT.test(d.salt)||!KEY.test(d.digest)||!KINDS.has(d.kind)||((d.kind==='browser-companion')!==(d.scope==='companion'))||!validTime(d.createdAt)||!(d.lastSeenAt===null||validTime(d.lastSeenAt)))return false;
  if(d.browserScope!==undefined&&(!KEY.test(d.browserScope)||d.scope!=='companion'||!(d.parentId===null||ID.test(d.parentId)&&value.devices.some(p=>p.id===d.parentId&&p.scope!=='companion'))))return false;
  if(d.browserScope===undefined&&(d.parentId!==undefined||d.sharedAgent!==undefined)||d.sharedAgent!==undefined&&typeof d.sharedAgent!=='boolean')return false;
  try{return validatedName(d.name)===d.name}catch{return false}
 });
}
async function checkFile(file){const st=await fs.lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>MAX_BYTES)throw Error('Invalid device registry');return st}
async function readState(file){
 let st;try{st=await checkFile(file)}catch(e){if(e.code==='ENOENT')return [];throw e}
 const fd=await fs.open(file,'r');
 try{const opened=await fd.stat();if(opened.ino!==st.ino||opened.dev!==st.dev||opened.size>MAX_BYTES||opened.nlink!==1)throw Error('Device registry changed');const value=JSON.parse(await fd.readFile('utf8'));if(!stateValid(value))throw Error('Invalid device registry');return value.devices}
 finally{await fd.close()}
}
async function saveState(file,devices){
 const tmp=path.join(path.dirname(file),'.devices-'+crypto.randomUUID()+'.tmp');let fd;
 try{
  try{await checkFile(file)}catch(e){if(e.code!=='ENOENT')throw e}
  fd=await fs.open(tmp,'wx',0o600);await fd.writeFile(JSON.stringify({version:1,devices})+'\n','utf8');await fd.sync();await fd.close();fd=null;await fs.rename(tmp,file);
 }finally{if(fd)await fd.close().catch(()=>{});await fs.unlink(tmp).catch(()=>{})}
}

/** Keys are high-entropy random bearer values, never passwords or operator-supplied secrets.
 * The registry contains only salted digests. No IP, fingerprint or raw key is retained.
 * A device key grants the shared workspace, not owner management / secret reveal / PC control.
 */
export async function createDeviceAccess({dataDirectory,json,body,clock=Date.now,onError=()=>{},onRevoked=()=>{},onSharedAgentRevoked=()=>{}}){
 const file=path.join(dataDirectory,'devices.json');let devices=[],available=true;
 try{devices=await readState(file)}catch{available=false;onError()}
 let chain=Promise.resolve(),seenWritten=new Map(devices.map(d=>[d.id,d.lastSeenAt])),selfIssuance=new Map();
 const serial=fn=>{const p=chain.then(fn,fn);chain=p.catch(()=>{});return p};
 const assertReady=()=>{if(!available)throw err(503,'Реестр устройств недоступен. Проверьте конфигурацию на сервере.')};
 const persist=async next=>{try{await saveState(file,next)}catch{throw err(503,'Не удалось сохранить реестр устройств. Повторите попытку.')}};
 function authorize(req){
  if(!available)return null;
  const key=typeof req.headers.authorization==='string'&&/^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization)?.[1];
  if(!key)return null;
  const found=devices.find(d=>crypto.timingSafeEqual(Buffer.from(digest(key,d.salt),'hex'),Buffer.from(d.digest,'hex')));
  if(!found)return null;
  const now=clock(),previous=seenWritten.get(found.id);
  if(previous===null||previous===undefined||now-previous>=SEEN_INTERVAL){
   // Track one request per five minutes; successful requests never wait for disk I/O.
   seenWritten.set(found.id,now);
   void serial(async()=>{const current=devices.find(d=>d.id===found.id);if(!current)return;const next=devices.map(d=>d.id===found.id?{...d,lastSeenAt:Math.max(d.lastSeenAt??0,now)}:d);
    try{await persist(next);devices=next}catch{seenWritten.set(found.id,current.lastSeenAt);onError()}
   });
  }
  return {type:found.scope==='companion'?'companion':'device',id:found.id,...(found.browserScope?{browserScope:found.browserScope,sharedAgent:found.sharedAgent===true}:{})};
 }
 async function ownCompanion(req,res,principal,browser){
  assertReady();res.setHeader('Cache-Control','no-store, private, max-age=0');res.setHeader('Pragma','no-cache');
  if(req.headers['sec-fetch-site']!=='same-origin'||!['owner','device'].includes(principal?.type)||!KEY.test(browser?.scope||''))throw err(403,'Companion key management is available only in the signed-in Studio browser.');
  const parentId=principal.type==='owner'?null:principal.id;
  const own=()=>devices.find(d=>d.browserScope===browser.scope&&d.parentId===parentId);
  const assertParent=()=>{if(parentId&&!devices.some(d=>d.id===parentId&&d.scope!=='companion'))throw err(401,'Device access was revoked.')};
  assertParent();
  if(req.method==='GET')return json(res,200,{device:own()?publicDevice(own()):null});
  if(!['POST','PATCH','DELETE'].includes(req.method))throw err(404,'Unknown companion key operation.');
  let rotate=false,sharedAgent;
  if(['POST','PATCH'].includes(req.method)){const input=cleanInput(await body(req,512),req.method==='PATCH'?['sharedAgent']:['rotate','sharedAgent']);if(Object.hasOwn(input,'rotate')&&typeof input.rotate!=='boolean'||Object.hasOwn(input,'sharedAgent')&&typeof input.sharedAgent!=='boolean'||req.method==='PATCH'&&typeof input.sharedAgent!=='boolean')throw err(400,'Invalid key operation.');rotate=input.rotate===true;sharedAgent=input.sharedAgent;}
  return serial(async()=>{
   assertParent();const old=own();
   if(req.method==='PATCH'){if(!old)throw err(404,'No companion key exists.');const next=devices.map(d=>d.id===old.id?{...d,sharedAgent}:d);await persist(next);devices=next;if(!sharedAgent)try{onSharedAgentRevoked(old.id)}catch{}return json(res,200,{device:publicDevice(next.find(d=>d.id===old.id))});}
   if(req.method==='DELETE'){if(!old)return json(res,200,{revoked:false});const next=devices.filter(d=>d.id!==old.id);await persist(next);devices=next;seenWritten.delete(old.id);try{onRevoked(old.id)}catch{}return json(res,200,{revoked:true});}
   if(old&&!rotate)throw err(409,'This browser already has a companion key. Rotate it only if needed.');
   if(!old&&rotate)throw err(409,'No companion key exists to rotate.');
   const now=clock(),rateKey=parentId||'owner';
   for(const [k,v] of selfIssuance)if(now-v.start>=SELF_KEY_WINDOW)selfIssuance.delete(k);
   const r=selfIssuance.get(rateKey)||{start:now,count:0};
   if(r.count>=SELF_KEY_LIMIT){res.setHeader('Retry-After',Math.max(1,Math.ceil((SELF_KEY_WINDOW-now+r.start)/1000)));throw err(429,'Too many companion key requests. Try again shortly.');}
   if(!old&&devices.length>=MAX_DEVICES)throw err(409,'Device key limit reached. Revoke an unused key on the server owner console.');
   if(!old&&parentId&&devices.filter(d=>d.parentId===parentId).length>=4)throw err(409,'This device has reached its companion key limit.');
   selfIssuance.set(rateKey,{...r,count:r.count+1});
   const key=crypto.randomBytes(32).toString('hex'),salt=crypto.randomBytes(24).toString('hex');
   const device={id:crypto.randomUUID(),name:'Browser companion',kind:'browser-companion',scope:'companion',browserScope:browser.scope,parentId,sharedAgent:sharedAgent??old?.sharedAgent??false,salt,digest:digest(key,salt),createdAt:now,lastSeenAt:null};
   const next=[...devices.filter(d=>d.id!==old?.id),device];await persist(next);devices=next;seenWritten.set(device.id,null);
   if(old){seenWritten.delete(old.id);try{onRevoked(old.id)}catch{}}
   return json(res,201,{device:publicDevice(device),key});
  });
 }
 async function handle(req,res,url,principal,{localOwner=false}={}){
  assertReady();
  const pathname=url.pathname;
  if(req.method==='GET'&&pathname==='/v1/devices'){
   if(principal?.type==='owner')return json(res,200,{role:'owner',canManage:localOwner,limit:MAX_DEVICES,devices:devices.map(publicDevice)});
   if(principal?.type==='device'){
    const own=devices.find(d=>d.id===principal.id);if(!own)throw err(401,'Доступ устройства отозван.');
    return json(res,200,{role:'device',canManage:false,device:publicDevice(own)});
   }
  }
  if(principal?.type!=='owner'||!localOwner)throw err(403,'Для управления устройствами откройте Studio на сервере с основным ключом.');
  if(req.method==='POST'&&pathname==='/v1/devices'){
   const input=cleanInput(await body(req,4096),['name','kind']);const name=validatedName(input.name),kind=validatedKind(input.kind);
   return serial(async()=>{
    if(devices.length>=MAX_DEVICES)throw err(409,'Достигнут лимит устройств. Отзовите неиспользуемый ключ.');
    const key=crypto.randomBytes(32).toString('hex'),salt=crypto.randomBytes(24).toString('hex');
    const device={id:crypto.randomUUID(),name,kind,...(kind==='browser-companion'?{scope:'companion'}:{}),salt,digest:digest(key,salt),createdAt:clock(),lastSeenAt:null};
    const next=[...devices,device];await persist(next);devices=next;seenWritten.set(device.id,null);
    return json(res,201,{device:publicDevice(device),key});
   });
  }
  const id=pathname.startsWith('/v1/devices/')?pathname.slice('/v1/devices/'.length):'';
  if(ID.test(id)&&['PATCH','DELETE'].includes(req.method)){
   const input=req.method==='PATCH'?cleanInput(await body(req,4096),['name','kind']):null;
   const name=input?validatedName(input.name):null,kind=input?validatedKind(input.kind):null;
   return serial(async()=>{
    const index=devices.findIndex(d=>d.id===id);if(index===-1)throw err(404,'Устройство не найдено.');
    let next;
    if(req.method==='DELETE'){next=devices.filter(d=>d.id!==id&&d.parentId!==id)}
    else{if((devices[index].scope==='companion')!==(kind==='browser-companion'))throw err(400,'Тип ограниченного ключа нельзя изменить. Создайте новый ключ и отзовите старый.');next=devices.map(d=>d.id===id?{...d,name,kind}:d)}
    const revoked=req.method==='DELETE'?devices.filter(d=>d.id===id||d.parentId===id):[];await persist(next);devices=next;
    if(req.method==='DELETE'){for(const d of revoked){seenWritten.delete(d.id);try{onRevoked(d.id)}catch{}}return json(res,200,{revoked:true,id})}
    return json(res,200,{device:publicDevice(next[index])});
   });
  }
  throw err(404,'Маршрут не найден.');
 }
 return {authorize,handle,ownCompanion,sharedAgentAuthorized:p=>available&&devices.some(d=>d.id===p?.id&&d.browserScope===p.browserScope&&d.sharedAgent===true),describe:principal=>principal?.type==='device'?devices.filter(d=>d.id===principal.id).map(publicDevice)[0]:null,flush:()=>chain};
}

