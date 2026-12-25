// Static application shell only. This responder never sees authenticated/API data.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {brotliCompress,gzip,constants} from 'node:zlib';
import {promisify} from 'node:util';
const br=promisify(brotliCompress),gz=promisify(gzip);
const typeCanCompress=type=>/^(?:text\/|image\/svg\+xml|font\/ttf|application\/(?:javascript|manifest\+json|json))/i.test(type||'');
const failure=(status,message)=>Object.assign(new Error(message),{status});
const stamp=s=>[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':');
function qualityMap(header){
 const map=new Map();
 for(const part of String(header||'').split(',')){
  const [name,...args]=part.trim().toLowerCase().split(';').map(x=>x.trim());
  if(!/^(?:[a-z0-9-]+|\*)$/.test(name))continue;
  const q=args.find(x=>x.startsWith('q='));
  const value=q===undefined?1:/^q=(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(q)?Number(q.slice(2)):0;
  map.set(name,Math.max(map.get(name)||0,value));
 }
 return map;
}
export function negotiateEncoding(header,compressible){
 const q=qualityMap(header),wild=q.get('*'),identity=q.get('identity')??(wild===0?0:1);
 const choices=(compressible?[['br',q.get('br')??wild??0],['gzip',q.get('gzip')??wild??0]]:[]).concat([['identity',identity]]);
 return choices.filter(([,score])=>score>0).sort((a,b)=>b[1]-a[1])[0]?.[0]??null;
}
export function matchesEntityTag(header,etag){
 return String(header||'').split(',').some(t=>{const v=t.trim();return v==='*'||v.replace(/^W\//i,'')===etag});
}
function rep(bytes,encoding){return {bytes,encoding,etag:'"'+createHash('sha256').update(bytes).digest('base64url')+'"'}}
export function createStaticAssetResponder({directory,files,types,maxBytes=8*1024*1024,maxFileBytes=2*1024*1024}){
 // Keep a private copy of the precise allowlist; no user-controlled filesystem paths.
 const allowed=new Map(files),cache=new Map();let reserved=0;
 const drop=name=>{const e=cache.get(name);if(e){reserved-=e.cost;cache.delete(name)}};
 async function checkedFile(name){
  if(typeof name!=='string'||path.basename(name)!==name||name==='.'||name==='..')throw failure(404,'Файл не найден');
  const root=await fs.realpath(directory).catch(()=>null);
  const base=await fs.lstat(directory).catch(()=>null);
  if(!root||!base?.isDirectory()||base.isSymbolicLink()||(process.platform==='win32'?root.toLowerCase()!==path.resolve(directory).toLowerCase():root!==path.resolve(directory)))throw failure(404,'Файл не найден');
  const file=path.join(root,name),info=await fs.lstat(file).catch(()=>null),actual=await fs.realpath(file).catch(()=>null);
  if(!info?.isFile()||info.isSymbolicLink()||info.nlink!==1||!actual||path.relative(root,actual)!==name||info.size>maxFileBytes)throw failure(404,'Файл не найден');
  return {file:actual,info,version:stamp(info)};
 }
 async function entry(name){
  const first=await checkedFile(name).catch(e=>{drop(name);throw e});
  let e=cache.get(name);
  if(e?.version===first.version){cache.delete(name);cache.set(name,e);return e}
  drop(name);
  const cost=first.info.size*3+1024;
  e={version:first.version,cost,reps:new Map()};
  if(cost<=maxBytes){
   while(reserved+cost>maxBytes&&cache.size)drop(cache.keys().next().value);
   cache.set(name,e);reserved+=cost;
  }
  e.reps.set('identity',(async()=>{
   const contents=await fs.readFile(first.file);
   const second=await checkedFile(name);
   if(first.version!==second.version||contents.length!==second.info.size)throw failure(503,'Файл обновляется. Повторите запрос.');
   return rep(contents,'identity');
  })());
  // Avoid a rejected cached promise surviving a concurrent edit.
  e.reps.get('identity').catch(()=>{if(cache.get(name)===e)drop(name)});
  return e;
 }
 return async function serve(req,res,pathname){
  const name=allowed.get(pathname);
  if(!name||!['GET','HEAD'].includes(req.method))return false;
  const type=types[path.extname(name)];
  if(!type)throw failure(404,'Файл не найден');
  const e=await entry(name),original=await e.reps.get('identity');
  const encoding=negotiateEncoding(req.headers['accept-encoding'],typeCanCompress(type));
  if(!encoding){res.setHeader('Vary','Accept-Encoding');throw failure(406,'Поддерживаемое кодирование не выбрано')}
  if(!e.reps.has(encoding)){
   const pending=(async()=>rep(encoding==='br'?await br(original.bytes,{params:{[constants.BROTLI_PARAM_QUALITY]:4}}):await gz(original.bytes,{level:6}),encoding))();
   e.reps.set(encoding,pending);pending.catch(()=>{if(e.reps.get(encoding)===pending)e.reps.delete(encoding)});
  }
  const asset=await e.reps.get(encoding);
  res.setHeader('Vary','Accept-Encoding');
  res.setHeader('Cache-Control','private, max-age=0, must-revalidate');
  res.setHeader('ETag',asset.etag);res.setHeader('Content-Type',type);
  if(asset.encoding!=='identity')res.setHeader('Content-Encoding',asset.encoding);
  if(matchesEntityTag(req.headers['if-none-match'],asset.etag)){res.statusCode=304;res.end();return true}
  res.setHeader('Content-Length',asset.bytes.length);res.statusCode=200;
  res.end(req.method==='HEAD'?undefined:asset.bytes);return true;
 };
}
