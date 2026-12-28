// Local Windows dictionary adapter. Never logs, saves, or sends draft text outside Studio.
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
const fail=(status,message)=>Object.assign(Error(message),{status});
export const MAX_SPELL_TEXT=6000,MAX_WORDS=220;
const wordRE=/[\p{L}\p{M}]+(?:['’\-][\p{L}\p{M}]+)*/gu;
// Exclude code, links, addresses, mathematical markup, and filesystem paths.
function excluded(text) {
 const ranges=[];
 const patterns=[/```[\s\S]*?(?:```|$)/g,/`[^`\r\n]*`/g,/\$\$[\s\S]*?\$\$/g,/\$[^$\r\n]+\$/g,/\\\([\s\S]*?\\\)/g,/\\\[[\s\S]*?\\\]/g,/(?:https?:\/\/|www\.)[^\s<>"']+/giu,/[\w.+-]+@[\w.-]+\.[a-z]{2,}/giu,/(?:\b[A-Za-z]:[\\/]|(?:[\w.-]+[\\/])+)[^\s<>"']+/gu,/(?:^|\n)[ \t]*(?:async\s+function|function|const|let|var|def|class|import|from\s+\S+\s+import|using|return\s+[\w(]|#include|\/\/)[ \t]+[^\n]*/gmu];
 for(const p of patterns)for(const m of text.matchAll(p))ranges.push([m.index,m.index+m[0].length]);
 return ranges;
}
export function collectSpellWords(text){
 const spans=excluded(text), tokens=[],positions=new Map(),seen=new Map();let limited=false;
 for(const match of text.matchAll(wordRE)){
  const word=match[0],start=match.index,end=start+word.length;
  if(word.length<2||word.length>80||spans.some(([a,b])=>start<b&&end>a))continue;
  if(/[\p{L}\p{N}_@]/u.test(text[start-1]||'')||/[\p{L}\p{N}_@]/u.test(text[end]||''))continue;
  if(word===word.toLocaleUpperCase()&&word!==word.toLocaleLowerCase())continue;
  const ru=/\p{Script=Cyrillic}/u.test(word),en=/\p{Script=Latin}/u.test(word);
  if(ru===en||/[^\p{Script=Cyrillic}\p{Script=Latin}\p{M}'’\-]/u.test(word))continue;
  const lang=ru?'ru':'en',key=lang+':'+word;
  let id=seen.get(key);
  if(id===undefined){
   if(tokens.length>=MAX_WORDS){limited=true;continue;}
   id=tokens.length;seen.set(key,id);tokens.push({id,word,lang});
  }
  if(!positions.has(id))positions.set(id,[]);
  positions.get(id).push({start,length:word.length});
 }
 return {tokens,positions,limited};
}
export function createSpellcheck({root,idleMs=120000}={}){
 let worker=null,reader=null,request=null,idle=null,nextId=0;
 const unavailable=()=>fail(503,'Локальная проверка орфографии недоступна');
 function close(){
  clearTimeout(idle);idle=null;
  const child=worker;worker=null;reader?.close();reader=null;
  if(child){try{child.stdin.end();child.kill()}catch{}}
  if(request){const old=request;request=null;clearTimeout(old.timer);old.signal?.removeEventListener('abort',old.onAbort);old.reject(unavailable());}
 }
 function armIdle(){clearTimeout(idle);idle=setTimeout(close,idleMs);idle.unref?.()}
 function finish(child,line){
  if(worker!==child||!request)return;
  if(line.length>200000){close();return}
  let reply;try{reply=JSON.parse(line)}catch{close();return}
  if(reply.id!==request.id||reply.error||!Array.isArray(reply.hits)||!Array.isArray(reply.languages)){close();return}
  const current=request;request=null;clearTimeout(current.timer);current.signal?.removeEventListener('abort',current.onAbort);armIdle();current.resolve(reply);
 }
 function ensure(){
  if(worker)return worker;
  if(process.platform!=='win32')throw unavailable();
  const executable=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const script=path.join(root,'app','spellcheck-worker.ps1');
  const child=spawn(executable,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script],{windowsHide:true,stdio:['pipe','pipe','pipe'],cwd:path.join(root,'app')});
  worker=child;reader=createInterface({input:child.stdout,crlfDelay:Infinity});
  reader.on('line',line=>finish(child,line));child.stderr.resume();
  child.on('error',()=>{if(worker===child)close()});child.stdin.on('error',()=>{if(worker===child)close()});
  child.on('exit',()=>{if(worker===child)close()});
  return child;
 }
 function query(tokens,signal){
  if(signal?.aborted)return Promise.reject(unavailable());
  if(request)return Promise.reject(fail(429,'Проверка орфографии занята'));
  const child=ensure();clearTimeout(idle);idle=null;
  return new Promise((resolve,reject)=>{
   const id=++nextId,timer=setTimeout(close,15000);timer.unref?.();
   // An abandoned HTTP request does not kill the initialized local dictionary.
   // Drain its response before accepting another request.
   const onAbort=()=>{if(request?.id===id){request.abandoned=true;reject(unavailable())}};
   request={id,resolve,reject,timer,onAbort,signal};signal?.addEventListener('abort',onAbort,{once:true});
   child.stdin.write(JSON.stringify({id,tokens})+'\n','utf8');
  });
 }
 async function check(input,{signal}={}){
  if(!input||typeof input.text!=='string'||input.text.length>MAX_SPELL_TEXT)throw fail(400,'Проверка орфографии: до 6000 символов');
  const {tokens,positions,limited}=collectSpellWords(input.text);
  if(!tokens.length)return {errors:[],languages:['ru','en'],limited};
  const reply=await query(tokens,signal),errors=[];
  const languages=reply.languages.filter(x=>x==='ru'||x==='en');
  for(const hit of reply.hits){
   if(!Number.isInteger(hit?.id)||!positions.has(hit.id)||!Array.isArray(hit.suggestions))continue;
   const suggestions=hit.suggestions.filter(v=>typeof v==='string'&&v.length>0&&v.length<=80&&v!==tokens[hit.id].word).slice(0,5);
   for(const pos of positions.get(hit.id))errors.push({...pos,suggestions,language:tokens[hit.id].lang});
  }
  errors.sort((a,b)=>a.start-b.start);
  return {errors:errors.slice(0,350),languages,limited:limited||errors.length>350};
 }
 return {check,close};
}
