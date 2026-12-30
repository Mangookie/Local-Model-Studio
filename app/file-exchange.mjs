import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';

const exec = promisify(execFile);
const MAX_UPLOAD = 100 * 1024 * 1024;
const MAX_TEXT = 1024 * 1024;
const MAX_ENTRIES = 1000;
const MAX_OPERATIONS = 6;
const MAX_WRITES = 2;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const GENERATED = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(png|wav|txt|mp4)$/;
// These files are handled only as inert downloads/attachments. Never run or parse them here.
const SAFE_EXT = new Set((
  '.txt .md .csv .tsv .json .xml .yaml .yml .log .pdf .doc .docx .xls .xlsx .ppt .pptx ' +
  '.odt .ods .odp .rtf .png .jpg .jpeg .webp .gif .bmp .tiff .tif .heic .heif .avif .svg ' +
  '.mp3 .wav .ogg .flac .m4a .aac .mp4 .mov .webm .mkv .avi .zip .7z .rar .tar .gz .bz2 .xz'
).split(' '));
const RESERVED = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)(?:\.|$)/i;
const badName = /[<>:"/\\|?*\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
const WIN = process.platform === 'win32';

function fault(status, message) {
  return Object.assign(new Error(message), { status });
}
function validateName(value) {
  if(typeof value !== 'string' || value.length < 1 || value.length > 160 ||
     Buffer.byteLength(value,'utf8') > 480 || value.trim() !== value ||
     value.startsWith('.') || value.endsWith('.') || badName.test(value) ||
     /[\ud800-\udfff]/u.test(value) || RESERVED.test(value) ||
     !SAFE_EXT.has(path.extname(value).toLowerCase())) {
    throw fault(400,'Недопустимое имя или формат файла');
  }
  return value;
}
function isSafeName(name) {
  try { validateName(name); return true; } catch { return false; }
}
function meta(name, info) {
  return {name,size:info.size,modified:info.mtime.toISOString()};
}
function samePath(a,b) { return path.relative(a,b) === ''; }
function sameIdentity(a,b) { return a.dev===b.dev && a.ino===b.ino; }
function missing(error) { return error?.code==='ENOENT' || error?.code==='ENOTDIR'; }
async function statOrMissing(p) {
  try { return await fs.lstat(p); }
  catch(e) { if(missing(e))return null; throw e; }
}
function ancestors(dir) {
  const values=[];
  let current=path.resolve(dir);
  for(;;) {
    values.unshift(current);
    const parent=path.dirname(current);
    if(parent===current)break;
    current=parent;
  }
  return values;
}
function isWithin(dir,file) {
  const rel=path.relative(dir,file);
  return !!rel && !path.isAbsolute(rel) && rel!=='..' && !rel.startsWith('..'+path.sep) && !rel.includes(path.sep);
}
function directoryFile(dir,name) {
  validateName(name);
  const target=path.resolve(dir,name);
  if(!isWithin(dir,target))throw fault(400,'Недопустимый путь');
  return target;
}

// Node identifies ordinary symlinks/junctions via lstat/realpath. Windows exposes
// additional reparse types (cloud placeholders etc.) as regular files, so also
// verify native attributes, without interpolating paths into a command.
const winScript = [
  "$ErrorActionPreference='Stop'",
  "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)",
  "$argsData=ConvertFrom-Json -InputObject $env:LOCAL_AI_EXCHANGE_CHECK",
  "$r=[IO.FileAttributes]::ReparsePoint",
  "$hs=[IO.FileAttributes]::Hidden -bor [IO.FileAttributes]::System",
  "foreach($p in @($argsData.dirs)){",
  "  $item=Get-Item -LiteralPath $p -Force -ErrorAction Stop",
  "  if(!$item.PSIsContainer -or ($item.Attributes -band $r)){exit 3}",
  "}",
  "if($argsData.visible){",
  "  $item=Get-Item -LiteralPath $argsData.visible -Force -ErrorAction Stop",
  "  if(!$item.PSIsContainer -or ($item.Attributes -band $r) -or ($item.Attributes -band $hs)){exit 3}",
  "}",
  "if($argsData.file){",
  "  $item=Get-Item -LiteralPath $argsData.file -Force -ErrorAction Stop",
  "  if($item.PSIsContainer -or ($item.Attributes -band $r) -or ($item.Attributes -band $hs)){exit 3}",
  "}",
  "if($argsData.list){",
  "  $items=@(Get-ChildItem -LiteralPath $argsData.list -Force -File -ErrorAction Stop | Where-Object { !($_.Attributes -band $r) -and !($_.Attributes -band $hs) } | Select-Object -First 1001 -ExpandProperty Name)",
  "  ConvertTo-Json -InputObject $items -Compress",
  "}elseif($argsData.listDirs){",
  "  $items=@(Get-ChildItem -LiteralPath $argsData.listDirs -Force -Directory -ErrorAction Stop | Where-Object { !($_.Attributes -band $r) -and !($_.Attributes -band $hs) } | Select-Object -First 41 -ExpandProperty Name)",
  "  ConvertTo-Json -InputObject $items -Compress",
  "}elseif($argsData.tree){",
  "  $rows=@(); $seen=0",
  "  foreach($p in @($argsData.tree)){",
  "    $item=Get-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue",
  "    if($null -eq $item -or !$item.PSIsContainer -or ($item.Attributes -band $r) -or ($item.Attributes -band $hs)){continue}",
  "    $names=@(Get-ChildItem -LiteralPath $p -Force -File -ErrorAction Stop | Where-Object { !($_.Attributes -band $r) -and !($_.Attributes -band $hs) } | Select-Object -First 1001 -ExpandProperty Name)",
  "    $seen+=$names.Count; if($names.Count -gt 1000 -or $seen -gt 1500){exit 4}",
  "    $rows+=@{dir=$p;names=$names}",
  "  }",
  "  ConvertTo-Json -InputObject $rows -Compress -Depth 4",
  "}else{'ok'}"
].join('\n');

async function winCheck(dirs,{file,list,listDirs,visible,tree}={}) {
  if(!WIN)return null;
  try {
    const {stdout}=await exec('powershell.exe',['-NoProfile','-NonInteractive','-Command',winScript],{
      windowsHide:true,timeout:12000,maxBuffer:2*1024*1024,
      env:{...process.env,LOCAL_AI_EXCHANGE_CHECK:JSON.stringify({dirs,file,list,listDirs,visible,tree})}
    });
    if(list||listDirs||tree) {
      const values=JSON.parse(stdout.trim());
      if(!Array.isArray(values))throw new Error('invalid list');
      return values;
    }
    if(stdout.trim()!=='ok')throw new Error('invalid attribute status');
    return null;
  }catch(e) {
    if(e?.code===3)throw fault(403,'Ссылки, скрытые и системные файлы запрещены');
    if(e?.code===4)throw fault(409,'В хранилище слишком много файлов (до 1500, до 1000 на категорию)');
    throw fault(503,'Не удалось безопасно проверить файловый каталог');
  }
}

async function safeDirectory(dir,{native=true}={}) {
  const dirs=ancestors(dir);
  let result;
  for(const current of dirs) {
    const info=await statOrMissing(current);
    if(!info?.isDirectory() || info.isSymbolicLink())throw fault(403,'Каталог обмена недоступен или является ссылкой');
    const real=await fs.realpath(current);
    if(!samePath(real,current))throw fault(403,'Каталог обмена находится за разрешёнными границами');
    result=info;
  }
  if(native)await winCheck(dirs);
  return result;
}
async function inspectFile(dir,name,{native=true}={}) {
  const target=directoryFile(dir,name);
  await safeDirectory(dir,{native:false});
  const info=await statOrMissing(target);
  if(!info)throw fault(404,'Файл не найден');
  if(!info.isFile() || info.isSymbolicLink() || info.nlink!==1)
    throw fault(403,'Ссылки и специальные файлы запрещены');
  const actual=await fs.realpath(target);
  // Reject DOS aliases, odd casing and alternate path spellings; the UI
  // passes exactly the name returned by the listing.
  if(!samePath(path.dirname(actual),dir)||path.basename(actual)!==name)
    throw fault(403,'Путь файла не соответствует разрешённому имени');
  if(native)await winCheck(ancestors(dir),{file:target});
  return {target,info};
}
async function openFile(dir,name) {
  const first=await inspectFile(dir,name);
  const handle=await fs.open(first.target,'r');
  try {
    const opened=await handle.stat();
    const second=await inspectFile(dir,name);
    if(!opened.isFile() || opened.nlink!==1 || !sameIdentity(first.info,opened) ||
       !sameIdentity(opened,second.info) || opened.size!==second.info.size)
      throw fault(409,'Файл изменился. Обновите список и повторите');
    return {handle,info:opened};
  }catch(e){await handle.close().catch(()=>{});throw e;}
}
async function listDirectory(dir,prefetched=null) {
  await safeDirectory(dir,{native:false});
  let names;
  if(Array.isArray(prefetched))names=prefetched;
  else if(WIN)names=await winCheck(ancestors(dir),{list:dir});
  else {
    names=[];
    const handle=await fs.opendir(dir);
    for await(const entry of handle) {
      if(entry.isFile())names.push(entry.name);
      if(names.length>MAX_ENTRIES)break;
    }
  }
  if(names.length>MAX_ENTRIES)throw fault(409,'В каталоге слишком много файлов (до 1000). Переместите лишние файлы локально');
  const result=[];
  // Bound I/O concurrency; skip an invalid/link file rather than exposing it.
  for(let i=0;i<names.length;i+=16) {
    const group=names.slice(i,i+16).filter(isSafeName);
    const items=await Promise.all(group.map(async name=>{
      try{
        const {info}=await inspectFile(dir,name,{native:false});
        return meta(name,info);
      }catch(e){ if(e?.status===403 || e?.status===404 || missing(e))return null; throw e; }
    }));
    result.push(...items.filter(Boolean));
  }
  return result.sort((a,b)=>b.modified.localeCompare(a.modified)||a.name.localeCompare(b.name,'ru'));
}
async function removeOwnedTemp(dir,dirInfo,target,identity) {
  // Never delete a replacement or follow a replaced parent directory.
  try {
    const currentDir=await safeDirectory(dir,{native:false});
    if(!sameIdentity(currentDir,dirInfo))return false;
    const current=await statOrMissing(target);
    if(!current || !current.isFile() || !sameIdentity(current,identity))return false;
    await fs.unlink(target);
    return true;
  }catch{return false;}
}
async function publishNew(dir,name,produce) {
  const target=directoryFile(dir,name);
  const dirInfo=await safeDirectory(dir);
  if(await statOrMissing(target))throw fault(409,'Файл с таким именем уже существует');
  const temp=path.join(dir,'.local-ai-'+crypto.randomUUID()+'.tmp');
  let handle,identity,published=false,cleaned=false;
  try {
    handle=await fs.open(temp,'wx',0o600);
    identity=await handle.stat();
    await produce(handle);
    await handle.sync();
    await handle.close();
    handle=null;
    const currentDir=await safeDirectory(dir);
    const tempStat=await fs.lstat(temp);
    if(!sameIdentity(dirInfo,currentDir)||!sameIdentity(identity,tempStat)||
       !tempStat.isFile()||tempStat.nlink!==1)throw fault(409,'Каталог обмена изменился');
    // Atomic no-overwrite publication: create a hard link with exclusive name.
    // The temporary name is removed immediately; final file has one link.
    try { await fs.link(temp,target); }
    catch(e){if(e.code==='EEXIST')throw fault(409,'Файл с таким именем уже существует');throw e;}
    published=true;
    cleaned=await removeOwnedTemp(dir,dirInfo,temp,identity);
    if(!cleaned)throw fault(503,'Не удалось завершить сохранение файла. Проверьте каталог локально');
    const final=await inspectFile(dir,name);
    if(!sameIdentity(identity,final.info))throw fault(409,'Сохранённый файл изменился');
    return meta(name,final.info);
  }finally {
    if(handle)await handle.close().catch(()=>{});
    if(identity&&!cleaned)await removeOwnedTemp(dir,dirInfo,temp,identity);
    // Never delete a published destination on failure; a user may now own it.
  }
}
async function copyHandle(source,dest,{max=MAX_UPLOAD}={}) {
  const buffer=Buffer.allocUnsafe(256*1024);
  let total=0;
  while(true){
    const {bytesRead}=await source.read(buffer,0,buffer.length,null);
    if(!bytesRead)break;
    if((total+=bytesRead)>max)throw fault(413,'Размер файла превышает 100 МБ');
    await writeAll(dest,buffer.subarray(0,bytesRead));
  }
  return total;
}
async function writeAll(handle,buffer) {
  for(let offset=0;offset<buffer.length;){
    const {bytesWritten}=await handle.write(buffer,offset,buffer.length-offset,null);
    if(!bytesWritten)throw fault(503,'Не удалось записать файл');
    offset+=bytesWritten;
  }
}
function downloadDisposition(name) {
  const fallback=name.replace(/[^\x20-\x7e]/g,'_').replace(/["\\]/g,'_');
  const utf8=encodeURIComponent(name).replace(/['()*]/g,ch=>'%'+ch.charCodeAt(0).toString(16).toUpperCase());
  return 'attachment; filename="'+fallback+'"; filename*=UTF-8\'\''+utf8;
}
function singleParam(url,key) {
  const values=url.searchParams.getAll(key);
  if(values.length!==1)throw fault(400,'Некорректный параметр');
  return values[0];
}

export function createFileExchange({root,outputs,getJob,json,body,getLanguage=()=> 'ru'}) {
  const base=path.join(root,'Files To(or)Frow Local Model');
  const folders=Object.freeze({
    input:path.join(base,'To Local Model'),
    output:path.join(base,'From Local Model')
  });
  let active=0,writing=0;
  const handle=async(req,res,url)=>{
    if(active>=MAX_OPERATIONS)throw fault(429,'Слишком много одновременных файловых операций');
    active++;
    let write=false;
    try{
      if(req.method==='GET'&&url.pathname==='/v1/exchange'){
        const [input,output]=await Promise.all([listDirectory(folders.input),listDirectory(folders.output)]);
        return json(res,200,{input,output});
      }
      if(req.method==='GET'&&url.pathname==='/v1/exchange/download'){
        const folder=singleParam(url,'folder'),name=singleParam(url,'name');
        if(!Object.hasOwn(folders,folder))throw fault(400,'Неизвестный каталог');
        const {handle,info}=await openFile(folders[folder],name);
        try{
          if(info.size>MAX_UPLOAD)throw fault(413,'Размер файла превышает 100 МБ');
          res.writeHead(200,{
            'Content-Type':'application/octet-stream',
            'Content-Length':info.size,
            'Content-Disposition':downloadDisposition(name),
            'X-Content-Type-Options':'nosniff'
          });
          await pipeline(handle.createReadStream({start:0,end:info.size ? info.size-1 : undefined,autoClose:false}),res);
        }finally{await handle.close().catch(()=>{});}
        return;
      }
      if(req.method==='POST'&&['/v1/exchange/upload','/v1/exchange/save-result'].includes(url.pathname)){
        if(writing>=MAX_WRITES)throw fault(429,'Слишком много одновременных загрузок');
        writing++;write=true;
        if(url.pathname==='/v1/exchange/upload'){
          const name=validateName(singleParam(url,'name'));
          if(!/^application\/octet-stream(?:\s*;|$)/i.test(req.headers['content-type']??''))
            throw fault(415,'Ожидается application/octet-stream');
          const declared=Number(req.headers['content-length']??0);
          if(declared>MAX_UPLOAD){res.setHeader('Connection','close');throw fault(413,'Размер файла превышает 100 МБ');}
          const result=await publishNew(folders.input,name,async handle=>{
            let total=0;
            // Do not destroy the whole connection on an early size check,
            // but ask HTTP to close it after sending the 413 response.
            for await(const chunk of req.iterator({destroyOnReturn:false})){
              total+=chunk.length;
              if(total>MAX_UPLOAD){res.setHeader('Connection','close');throw fault(413,'Размер файла превышает 100 МБ');}
              await writeAll(handle,chunk);
            }
            if(!req.complete||req.aborted||(req.headers['content-length']!==undefined&&total!==declared))
              throw fault(400,'Загрузка файла прервана');
          });
          return json(res,201,result);
        }
        const payload=await body(req,2*1024*1024);
        if(!payload||typeof payload!=='object'||Array.isArray(payload))throw fault(400,'Укажите файл или текстовый результат');
        const choices=['file','jobId','text'].filter(k=>Object.hasOwn(payload,k));
        if(choices.length!==1||typeof payload[choices[0]]!=='string')throw fault(400,'Укажите только один файл или текстовый результат');
        // A visible assistant reply can outlive a volatile job or be synchronized to another device.
        // Explicit export uses the exact supplied text, never reads other chat records or starts a model.
        if(choices[0]==='text'){
          if(payload.stepId!==undefined||!payload.text.trim())throw fault(400,'Укажите непустой текст ответа');
          const bytes=Buffer.from(payload.text,'utf8');if(bytes.length>MAX_TEXT)throw fault(413,'Текстовый результат превышает 1 МБ');
          const name=validateName(payload.name??(getLanguage()==='ru'?'Studio-ответ.md':'Studio-answer.md'));
          if(!['.txt','.md'].includes(path.extname(name).toLowerCase()))throw fault(400,'Для текста используйте расширение .txt или .md');
          return json(res,201,await publishNew(folders.output,name,h=>writeAll(h,bytes)));
        }
        if(typeof payload.file==='string'){
          if(!GENERATED.test(payload.file))throw fault(400,'Некорректный идентификатор результата');
          const name=validateName(payload.name??payload.file);
          if(path.extname(name).toLowerCase()!==path.extname(payload.file))throw fault(400,'Расширение файла должно совпадать с результатом');
          const source=await openFile(outputs,payload.file);
          try{
            if(source.info.size>MAX_UPLOAD)throw fault(413,'Размер файла превышает 100 МБ');
            const saved=await publishNew(folders.output,name,async handle=>{
              const copied=await copyHandle(source.handle,handle);
              const final=await source.handle.stat();
              if(copied!==source.info.size||final.size!==source.info.size||final.mtimeMs!==source.info.mtimeMs)
                throw fault(409,'Исходный результат изменился');
            });
            return json(res,201,saved);
          }finally{await source.handle.close().catch(()=>{});}
        }
        if(!UUID.test(payload.jobId))throw fault(400,'Некорректный идентификатор задания');
        const job=await getJob(payload.jobId);
        if(!job||!['chat','agent','semantic','ocr','workflow'].includes(job.kind)||!(job.state==='done'||(job.kind==='workflow'&&['error','cancelled'].includes(job.state)&&Array.isArray(job.result?.steps)&&job.result.steps.some(s=>s.state==='done'))))
          throw fault(404,'Завершённый текстовый результат не найден');
        let result=job.result;
        if(payload.stepId!==undefined){
          if(job.kind!=='workflow'||typeof payload.stepId!=='string'||payload.stepId.length>80||!Array.isArray(job.result?.steps))throw fault(400,'Некорректный этап');
          const completed=job.result.steps.find(step=>step.id===payload.stepId&&step.state==='done');
          if(!completed)throw fault(404,'Завершённый этап не найден');result=completed.result;
        }
        if(typeof result?.text!=='string')throw fault(404,'Завершённый текстовый результат не найден');
        const text=Buffer.from(result.text,'utf8');
        if(text.length>MAX_TEXT)throw fault(413,'Текстовый результат превышает 1 МБ');
        const name=validateName(payload.name??(payload.jobId+'.md'));
        if(!['.txt','.md'].includes(path.extname(name).toLowerCase()))
          throw fault(400,'Для текста используйте расширение .txt или .md');
        return json(res,201,await publishNew(folders.output,name,h=>writeAll(h,text)));
      }
      return json(res,404,{error:'Маршрут не найден'});
    }finally{if(write)writing--;active--;}
  };
  return handle;
}


// The general file library is deliberately separate from AI input/output
// exchange. It has exactly one fixed root and one physical category level.
const MAX_CATEGORIES=40;
const MAX_LIBRARY_FILES=1500;
const TYPE_GROUPS=Object.freeze({
  document:new Set('.txt .md .csv .tsv .pdf .doc .docx .xls .xlsx .ppt .pptx .odt .ods .odp .rtf'.split(' ')),
  image:new Set('.png .jpg .jpeg .webp .gif .bmp .tiff .tif .heic .heif .avif .svg'.split(' ')),
  audio:new Set('.mp3 .wav .ogg .flac .m4a .aac'.split(' ')),
  video:new Set('.mp4 .mov .webm .mkv .avi'.split(' ')),
  archive:new Set('.zip .7z .rar .tar .gz .bz2 .xz'.split(' '))
});
const AUTO_CATEGORIES=Object.freeze({
  ru:Object.freeze({document:'Документы',image:'Изображения',audio:'Аудио',video:'Видео',archive:'Архивы',other:'Другие'}),
  en:Object.freeze({document:'Documents',image:'Images',audio:'Audio',video:'Video',archive:'Archives',other:'Other'})
});
function categoryAlias(category){
  for(const key of Object.keys(AUTO_CATEGORIES.ru)){
    if(AUTO_CATEGORIES.ru[key]===category)return AUTO_CATEGORIES.en[key];
    if(AUTO_CATEGORIES.en[key]===category)return AUTO_CATEGORIES.ru[key];
  }
  return null;
}
export async function ensureExchangeRoots(root){
  const base=path.join(root,'Files To(or)Frow Local Model');
  for(const dir of [base,path.join(base,'To Local Model'),path.join(base,'From Local Model'),path.join(base,'Files')]){
    const parent=path.dirname(dir),before=await safeDirectory(parent);
    if(!await statOrMissing(dir)){
      try{await fs.mkdir(dir,{recursive:false})}catch(e){if(e.code!=='EEXIST')throw e}
    }
    await safeDirectory(dir);
    if(!sameIdentity(before,await safeDirectory(parent)))throw fault(409,'File exchange directory changed.');
  }
}
function fileType(name){
  const ext=path.extname(name).toLowerCase();
  return Object.keys(TYPE_GROUPS).find(key=>TYPE_GROUPS[key].has(ext))??'other';
}
function libraryMeta(info,category){return {...info,category,type:fileType(info.name)};}
function validateCategory(name){
  if(typeof name!=='string'||name.length<1||name.length>60||
     Buffer.byteLength(name,'utf8')>180||name.trim()!==name||
     name.startsWith('.')||name.endsWith('.')||badName.test(name)||
     /[\ud800-\udfff]/u.test(name)||RESERVED.test(name)||
     name.toLowerCase()==='auto')
    throw fault(400,'Недопустимое имя категории');
  return name;
}
function isSafeCategory(name){try{validateCategory(name);return true;}catch{return false;}}
function categoryPath(root,category){
  validateCategory(category);
  const target=path.resolve(root,category);
  if(!isWithin(root,target))throw fault(400,'Недопустимая категория');
  return target;
}
async function visibleDirectory(dir){
  const info=await safeDirectory(dir,{native:false});
  await winCheck(ancestors(dir),{visible:dir});
  return info;
}
async function existingCategory(root,category){
  const target=categoryPath(root,category);
  await visibleDirectory(root);
  const info=await statOrMissing(target);
  if(!info)throw fault(404,'Категория не найдена');
  if(!info.isDirectory()||info.isSymbolicLink())throw fault(403,'Категория является ссылкой или специальным файлом');
  const real=await fs.realpath(target);
  if(!samePath(path.dirname(real),root)||path.basename(real)!==category)
    throw fault(403,'Путь категории не соответствует разрешённому имени');
  await visibleDirectory(target);
  return target;
}
async function resolveCategory(root,category){
  if(category===''){await visibleDirectory(root);return root;}
  try{return await existingCategory(root,category)}
  catch(e){
    // Historical chat references used the original category name. Only a
    // missing known standard category may resolve to its exact bilingual alias.
    const alias=categoryAlias(category);
    if(e.status!==404||!alias||await statOrMissing(categoryPath(root,category)))throw e;
    return existingCategory(root,alias);
  }
}
async function listCategories(root){
  await safeDirectory(root,{native:false});
  let names;
  if(WIN)names=await winCheck(ancestors(root),{visible:root,listDirs:root});
  else{
    names=[];
    const handle=await fs.opendir(root);
    for await(const entry of handle){
      if(entry.isDirectory())names.push(entry.name);
      if(names.length>MAX_CATEGORIES)break;
    }
  }
  if(names.length>MAX_CATEGORIES)throw fault(409,'В хранилище слишком много категорий (до 40)');
  const result=[];
  // Node also validates every real path; the native listing already filtered
  // hidden, system and reparse entries without opening their contents.
  for(const name of names.filter(isSafeCategory)){
    try{
      const target=categoryPath(root,name);
      const info=await safeDirectory(target,{native:false});
      const real=await fs.realpath(target);
      if(info.isDirectory()&&samePath(path.dirname(real),root)&&path.basename(real)===name)result.push(name);
    }catch(error){if(!missing(error)&&![403,404].includes(error?.status))throw error;}
  }
  return result.sort((a,b)=>a.localeCompare(b,'ru'));
}
async function createCategory(root,name,{allowExisting=false}={}){
  const target=categoryPath(root,name);
  const original=await visibleDirectory(root);
  const known=await statOrMissing(target);
  if(known){
    if(allowExisting)return existingCategory(root,name);
    throw fault(409,'Категория с таким именем уже существует');
  }
  if((await listCategories(root)).length>=MAX_CATEGORIES)throw fault(409,'Достигнут лимит категорий (40)');
  const before=await visibleDirectory(root);
  if(!sameIdentity(original,before))throw fault(409,'Хранилище изменилось. Повторите операцию');
  try{await fs.mkdir(target,{recursive:false});}
  catch(error){
    if(error.code==='EEXIST'){
      if(allowExisting)return existingCategory(root,name);
      throw fault(409,'Категория с таким именем уже существует');
    }
    throw error;
  }
  const after=await visibleDirectory(root);
  if(!sameIdentity(original,after))throw fault(409,'Хранилище изменилось. Проверьте каталог локально');
  return existingCategory(root,name);
}
async function listLibrary(root,{countOnly=false}={}){
  const names=await listCategories(root);
  const selected=[{name:'',dir:root},...names.map(name=>({name,dir:categoryPath(root,name)}))];
  let batch=null;
  if(WIN){
    // One fixed-script native enumeration for all previously validated first-level
    // directories. The native script independently rejects links and hidden/system
    // directories/files and caps total names before returning its JSON.
    const rows=await winCheck(ancestors(root),{visible:root,tree:selected.map(x=>x.dir)});
    batch=new Map();
    for(const row of rows){
      if(!row||typeof row.dir!=='string'||!Array.isArray(row.names)||
         !selected.some(item=>item.dir===row.dir)||batch.has(row.dir))
        throw fault(503,'Не удалось безопасно проверить файловый каталог');
      batch.set(row.dir,row.names);
    }
    if(!batch.has(root))throw fault(403,'Хранилище недоступно');
  }
  const categories=[],files=[];
  let total=0;
  for(let i=0;i<selected.length;i+=3){
    const results=await Promise.all(selected.slice(i,i+3).map(async item=>{
      const prefetched=batch?.get(item.dir);
      if(batch&&!prefetched)return null;
      try{
        if(countOnly&&prefetched){
          // Conservative quota: even a local hardlink counts as a slot.
          // Upload admission need not inspect every metadata record.
          return {name:item.name,count:prefetched.filter(isSafeName).length};
        }
        const items=await listDirectory(item.dir,prefetched??null);
        return {name:item.name,count:items.length,items};
      }catch(error){
        if(item.name!==''&&([403,404].includes(error?.status)||missing(error)))return null;
        throw error;
      }
    }));
    for(const result of results.filter(Boolean)){
      categories.push({name:result.name,count:result.count});
      total+=result.count;
      if(total>MAX_LIBRARY_FILES)throw fault(409,'В хранилище слишком много файлов (до 1500)');
      if(!countOnly)files.push(...result.items.map(item=>libraryMeta(item,result.name)));
    }
  }
  return countOnly?{categories,total}:{categories,files:files.sort((a,b)=>b.modified.localeCompare(a.modified)||a.name.localeCompare(b.name,'ru'))};
}
async function sendLibraryFile(res,dir,name){
  const {handle,info}=await openFile(dir,name);
  try{
    if(info.size>MAX_UPLOAD)throw fault(413,'Размер файла превышает 100 МБ');
    res.writeHead(200,{
      'Content-Type':'application/octet-stream',
      'Content-Length':info.size,
      'Content-Disposition':downloadDisposition(name),
      'X-Content-Type-Options':'nosniff'
    });
    await pipeline(handle.createReadStream({start:0,end:info.size?info.size-1:undefined,autoClose:false}),res);
  }finally{await handle.close().catch(()=>{});}
}

// Read exactly the authenticated attachment selected by the user. Reuse the
// existing visible-file, identity, reparse and hardlink checks.
export async function readLibraryMediaAttachment(root,ref,signal){
  const directory=path.join(root,'Files To(or)Frow Local Model','Files');
  const name=validateName(ref.name),dir=await resolveCategory(directory,ref.category);
  const {handle,info}=await openFile(dir,name);
  try{
    if(info.size!==ref.size||info.size<1||info.size>MAX_UPLOAD)throw fault(409,'Вложение изменилось или превышает допустимый размер.');
    const raw=Buffer.allocUnsafe(info.size);let offset=0;
    while(offset<raw.length){signal?.throwIfAborted();const {bytesRead}=await handle.read(raw,offset,raw.length-offset,offset);if(!bytesRead)throw fault(409,'Вложение изменилось при чтении.');offset+=bytesRead;}
    const after=await handle.stat();
    if(info.size!==after.size||info.mtimeMs!==after.mtimeMs||!sameIdentity(info,after))throw fault(409,'Вложение изменилось при чтении.');
    return raw;
  }finally{await handle.close();}
}
export function createFileLibrary({root,json,body,getLanguage=()=> 'ru'}){
  const directory=path.join(root,'Files To(or)Frow Local Model','Files');
  let active=0,writing=0,migrating=false,pendingLocale=null;
  // Serialize new category creation: concurrent manual/automatic requests
  // cannot exceed the limit or race through a missing category decision.
  let categoryChain=Promise.resolve();
  function serializedCategory(action){
    const result=categoryChain.then(action,action);
    categoryChain=result.catch(()=>{});
    return result;
  }
  async function localize(language){
    if(!Object.hasOwn(AUTO_CATEGORIES,language))throw fault(400,'Unsupported language.');
    if(active||migrating){pendingLocale=language;return {renamed:0,created:0,preserved:0,deferred:true}}
    migrating=true;pendingLocale=null;
    let renamed=0,created=0,preserved=0;
    try{
      const originalRoot=await visibleDirectory(directory);let categoryCount=null;
      for(const type of Object.keys(AUTO_CATEGORIES[language])){
        const name=AUTO_CATEGORIES[language][type],oldName=categoryAlias(name);
        const target=categoryPath(directory,name),source=categoryPath(directory,oldName);
        try{
          const sourceInfo=await statOrMissing(source),targetInfo=await statOrMissing(target);
          if(targetInfo){
            // Fast path after restart: no modification or reading takes place.
            // File operations still perform the complete visible-directory checks.
            if(sourceInfo||!targetInfo.isDirectory()||targetInfo.isSymbolicLink())preserved++;
            continue;
          }
          if(!sourceInfo){
            if(categoryCount===null)categoryCount=(await listCategories(directory)).length;
            if(categoryCount>=MAX_CATEGORIES||!sameIdentity(originalRoot,await safeDirectory(directory,{native:false}))){preserved++;continue}
            try{await fs.mkdir(target,{recursive:false})}catch(e){if(e.code==='EEXIST'){preserved++;continue}throw e}
            await visibleDirectory(target);categoryCount++;created++;continue;
          }
          await existingCategory(directory,oldName);
          const parent=await visibleDirectory(directory);
          // Only rename a normal first-level category whose complete contents
          // are visible regular library files. Preserve unusual user data.
          const entries=await fs.readdir(source,{withFileTypes:true});
          if(entries.some(entry=>!entry.isFile()||entry.isSymbolicLink())||
            (await listDirectory(source)).length!==entries.length){preserved++;continue}
          if(!sameIdentity(parent,await visibleDirectory(directory))||!sameIdentity(sourceInfo,await safeDirectory(source))||await statOrMissing(target)){
            preserved++;continue;
          }
          await fs.rename(source,target);
          try{if(!sameIdentity(sourceInfo,await safeDirectory(await existingCategory(directory,name))))throw fault(409,'Category move not verified.')}
          catch(e){
            try{if(!await statOrMissing(source)&&sameIdentity(sourceInfo,await safeDirectory(target)))await fs.rename(target,source)}catch{}
            throw e;
          }
          renamed++;
        }catch{preserved++}
      }
      return {renamed,created,preserved,deferred:false};
    }finally{migrating=false}
  }
  const handle=async(req,res,url)=>{
    if(migrating)throw fault(409,'Language setup is finishing. Please try again.');
    if(active>=MAX_OPERATIONS)throw fault(429,'Слишком много одновременных файловых операций');
    active++;
    let write=false;
    try{
      if(req.method==='GET'&&url.pathname==='/v1/file-library')
        return json(res,200,await listLibrary(directory));
      if(req.method==='GET'&&url.pathname==='/v1/file-library/download'){
        const category=singleParam(url,'category'),name=validateName(singleParam(url,'name'));
        const dir=await resolveCategory(directory,category);
        return await sendLibraryFile(res,dir,name);
      }
      if(req.method!=='POST'||!['/v1/file-library/category','/v1/file-library/upload'].includes(url.pathname))
        return json(res,404,{error:'Маршрут не найден'});
      if(writing>=MAX_WRITES)throw fault(429,'Слишком много одновременных файловых операций');
      writing++;write=true;
      if(url.pathname==='/v1/file-library/category'){
        const payload=await body(req,8*1024);
        if(!payload||typeof payload!=='object'||Array.isArray(payload)||
           Object.keys(payload).some(key=>key!=='name'))
          throw fault(400,'Укажите имя новой категории');
        const name=validateCategory(payload.name);
        const locale=getLanguage();
        if(Object.hasOwn(AUTO_CATEGORIES,locale)&&Object.values(AUTO_CATEGORIES[locale==='ru'?'en':'ru']).includes(name)&&!await statOrMissing(categoryPath(directory,name)))
          throw fault(409,locale==='en'?'Use the standard category name for the selected language.':'Используйте стандартное название категории выбранного языка.');
        await serializedCategory(()=>createCategory(directory,name));
        return json(res,201,{name,count:0});
      }
      const name=validateName(singleParam(url,'name'));
      let category=singleParam(url,'category');
      if(!/^application\/octet-stream(?:\s*;|$)/i.test(req.headers['content-type']??''))
        throw fault(415,'Ожидается application/octet-stream');
      const declared=Number(req.headers['content-length']??0);
      if(declared>MAX_UPLOAD){res.setHeader('Connection','close');throw fault(413,'Размер файла превышает 100 МБ');}
      let dir;
      if(category==='auto'){
        const locale=getLanguage();if(!Object.hasOwn(AUTO_CATEGORIES,locale))throw fault(409,'Choose the Studio language before creating automatic categories.');
        category=AUTO_CATEGORIES[locale][fileType(name)];
        dir=await serializedCategory(()=>createCategory(directory,category,{allowExisting:true}));
      }else{dir=await resolveCategory(directory,category);if(category!=='')category=path.basename(dir)}
      // Count all exposed files when opening the write slot. Two concurrent
      // uploads reserve an additional slot so the global cap cannot overflow.
      const current=await listLibrary(directory,{countOnly:true});
      if(current.total+writing>MAX_LIBRARY_FILES)
        throw fault(409,'Достигнут лимит файлов (1500)');
      if((current.categories.find(item=>item.name===category)?.count??0)+writing>MAX_ENTRIES)
        throw fault(409,'Достигнут лимит файлов в категории (1000)');
      const result=await publishNew(dir,name,async handle=>{
        let total=0;
        for await(const chunk of req.iterator({destroyOnReturn:false})){
          total+=chunk.length;
          if(total>MAX_UPLOAD){res.setHeader('Connection','close');throw fault(413,'Размер файла превышает 100 МБ');}
          await writeAll(handle,chunk);
        }
        if(!req.complete||req.aborted||(req.headers['content-length']!==undefined&&total!==declared))
          throw fault(400,'Загрузка файла прервана');
      });
      return json(res,201,libraryMeta(result,category));
    }finally{if(write)writing--;active--;if(!active&&pendingLocale){const next=pendingLocale;pendingLocale=null;queueMicrotask(()=>localize(next).catch(()=>{}))}}
  };
  handle.localize=localize;
  return handle;
}



// File operations reused by per-chat storage. The caller supplies an already
// authorized project data directory, never a path supplied by the browser.
export async function ensureChatStorage(base,parts){
  await safeDirectory(base);
  let dir=base;for(const part of parts){
    if(typeof part!=='string'||!/^[-A-Za-z0-9_]{1,90}$/.test(part)||part==='.'||part==='..')throw fault(400,'Некорректная папка чата');
    const next=path.join(dir,part);if(!await statOrMissing(next)){await safeDirectory(dir,{native:false});try{await fs.mkdir(next,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}}
    await safeDirectory(next,{native:false});dir=next;
  }await safeDirectory(dir);return dir;
}
export async function uploadChatStorage(req,res,dir,name,max=MAX_UPLOAD){
  validateName(name);max=Math.min(MAX_UPLOAD,max);
  if(!/^application\/octet-stream(?:\s*;|$)/i.test(req.headers['content-type']??''))throw fault(415,'Ожидается application/octet-stream');
  const declared=Number(req.headers['content-length']??0);if(declared>max){res.setHeader('Connection','close');throw fault(413,'Вложение слишком велико')}
  return publishNew(dir,name,async handle=>{
    let total=0;for await(const chunk of req.iterator({destroyOnReturn:false})){total+=chunk.length;if(total>max){res.setHeader('Connection','close');throw fault(413,'Вложение слишком велико')}await writeAll(handle,chunk)}
    if(total<1||!req.complete||req.aborted||req.headers['content-length']!==undefined&&total!==declared)throw fault(400,'Загрузка прервана или файл пуст');
  });
}
export async function readChatStorage(dir,name,size,signal){
  const {handle,info}=await openFile(dir,name);
  try{
    if(info.size<1||info.size>MAX_UPLOAD||size!==undefined&&size!==info.size)throw fault(409,'Вложение изменилось или слишком велико');
    const raw=Buffer.alloc(info.size);let offset=0;while(offset<raw.length){signal?.throwIfAborted();const {bytesRead}=await handle.read(raw,offset,raw.length-offset,offset);if(!bytesRead)throw fault(409,'Файл изменился');offset+=bytesRead}
    const after=await handle.stat();if(after.size!==info.size||after.mtimeMs!==info.mtimeMs||!sameIdentity(after,info))throw fault(409,'Файл изменился при чтении');
    return raw;
  }finally{await handle.close()}
}
export async function storeChatStorageBytes(dir,name,bytes){
  if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX_UPLOAD)throw fault(413,'Вложение слишком велико или пусто');
  validateName(name);
  try{return await publishNew(dir,name,handle=>writeAll(handle,bytes))}
  catch(e){if(e.status!==409)throw e;const existing=await readChatStorage(dir,name,bytes.length);if(!existing.equals(bytes))throw fault(409,'В папке чата уже есть другой файл с этим именем');return {name,size:bytes.length}}
}
export async function downloadChatStorage(res,dir,name){return sendLibraryFile(res,dir,name)}

export async function verifyChatStorageFile(dir,name,size,{native=true}={}){const {info}=await inspectFile(dir,name,{native});if(info.size!==size)throw fault(409,'Вложение изменилось');return [info.dev,info.ino,info.size,info.mtimeMs,info.ctimeMs].join(':')}

// Internal metadata check only; encrypted records are never valid downloadable library files.
export async function verifyChatRecordStamp(dir){await safeDirectory(dir,{native:false});const file=path.join(dir,'chat.enc'),info=await statOrMissing(file);if(!info?.isFile()||info.isSymbolicLink()||info.nlink!==1||!samePath(await fs.realpath(file),file))throw fault(409,'Архив чата изменился');return [info.dev,info.ino,info.size,info.mtimeMs,info.ctimeMs].join(':')}
