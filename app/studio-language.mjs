import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const LANGUAGES=new Set(['en','ru']);
const FILE='studio-language.json';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const missing=e=>e?.code==='ENOENT';
const stat=async p=>{try{return await fs.lstat(p)}catch(e){if(missing(e))return null;throw e}};
const samePath=(a,b)=>path.relative(a,b)==='';
const identity=(a,b)=>!!a&&!!b&&a.dev===b.dev&&a.ino===b.ino;
const corrupt=()=>fail(503,'Studio language settings are unavailable. Existing settings have not been changed.');

export async function createStudioLanguage(dataDirectory){
 const root=path.resolve(dataDirectory),file=path.join(root,FILE);
 let language=null,problem=false,chain=Promise.resolve();
 async function rootInfo(){
  const st=await stat(root);
  if(!st?.isDirectory()||st.isSymbolicLink()||!samePath(root,await fs.realpath(root)))throw corrupt();
  return st;
 }
 async function load(){
  await rootInfo();const first=await stat(file);
  if(!first)return null;
  if(!first.isFile()||first.isSymbolicLink()||first.nlink!==1||first.size>4096||!samePath(file,await fs.realpath(file)))throw corrupt();
  const h=await fs.open(file,'r');
  try{
   const opened=await h.stat();if(!identity(first,opened)||opened.size!==first.size)throw corrupt();
   const raw=JSON.parse(await h.readFile('utf8')),after=await h.stat(),current=await stat(file);
   if(!identity(opened,after)||!identity(opened,current)||after.mtimeMs!==opened.mtimeMs||after.size!==opened.size)throw corrupt();
   if(raw?.version!==1||!LANGUAGES.has(raw.language)||Object.keys(raw).some(k=>!['version','language'].includes(k)))throw corrupt();
   return raw.language;
  }finally{await h.close()}
 }
 try{language=await load()}catch{problem=true}
 function state(owner=false){
  if(problem)throw corrupt();
  return {language,configured:language!==null,canChoose:owner&&language===null,default:'en'};
 }
 function serial(fn){const run=chain.then(fn,fn);chain=run.catch(()=>{});return run}
 async function choose(input){
  if(problem)throw corrupt();
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==1||!LANGUAGES.has(input.language))throw fail(400,'Choose English or Russian.');
  if(language!==null)throw fail(409,'Studio language has already been selected.');
  try{const current=await load();if(current!==null){language=current;throw fail(409,'Studio language has already been selected.')}}catch(e){if(e.status===409)throw e;problem=true;throw corrupt()}
  const original=await rootInfo(),temp=path.join(root,'.studio-language-'+crypto.randomUUID()+'.tmp');
  let handle,owned;
  try{
   handle=await fs.open(temp,'wx',0o600);owned=await handle.stat();
   await handle.writeFile(JSON.stringify({version:1,language:input.language})+'\n','utf8');await handle.sync();await handle.close();handle=null;
   if(!identity(original,await rootInfo())||!identity(owned,await stat(temp)))throw corrupt();
   try{await fs.link(temp,file)}catch(e){if(e.code==='EEXIST')throw fail(409,'Studio language has already been selected.');throw e}
   // Commit the choice only after a no-overwrite publication.
   await fs.unlink(temp);
   const verified=await load();if(verified!==input.language)throw corrupt();
   language=verified;return state(true);
  }catch(e){
   if(e.status===409){try{language=await load()}catch{problem=true}}
   throw e;
  }finally{
   if(handle)await handle.close().catch(()=>{});
   try{const st=await stat(temp);if(owned&&identity(st,owned)&&identity(original,await rootInfo()))await fs.unlink(temp)}catch{}
  }
 }
 return {current:()=>language,state,choose:input=>serial(()=>choose(input))};
}
