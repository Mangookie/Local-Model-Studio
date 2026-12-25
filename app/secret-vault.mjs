import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(crypto.scrypt);
const WINDOW=15*60*1000,LOCK=30*60*1000,MAX=5;
const ORIGINS=new Set(['http://127.0.0.1:8787','http://localhost:8787']);
const FORWARDED=['forwarded','x-forwarded-for','x-forwarded-host','x-forwarded-proto','tailscale-user-login','tailscale-user-name'];
const isForwarded=req=>FORWARDED.some(h=>Object.hasOwn(req.headers,h));
export function directStudioRequest(req){
 return req?.socket?.remoteAddress==='127.0.0.1'&&['127.0.0.1:8787','localhost:8787'].includes(req.headers.host)&&!isForwarded(req);
}
async function readOwnedJSON(file){
 const stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>4096)throw Error('Invalid vault configuration');
 const fd=await fs.open(file,'r');try{const opened=await fd.stat();if(opened.ino!==stat.ino||opened.dev!==stat.dev||!opened.isFile()||opened.size>4096)throw Error('Vault file changed');return JSON.parse(await fd.readFile('utf8'))}finally{await fd.close()}
}
export async function makePINConfig(pin){
 if(typeof pin!=='string'||!/^\d{4}$/.test(pin))throw Error('Invalid PIN format');
 const salt=crypto.randomBytes(24);const hash=await scrypt(pin,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 return {version:1,salt:salt.toString('hex'),hash:hash.toString('hex')};
}
function configOK(c){return c?.version===1&&typeof c.salt==='string'&&/^[a-f0-9]{48}$/.test(c.salt)&&typeof c.hash==='string'&&/^[a-f0-9]{64}$/.test(c.hash)}
function stateOK(s){return s&&[s.count,s.windowStart,s.lockedUntil].every(v=>Number.isSafeInteger(v)&&v>=0)&&s.count<=MAX}
async function persistState(file,state){
 const temp=path.join(path.dirname(file),'.vault-state-'+crypto.randomUUID()+'.tmp');
 let handle;try{handle=await fs.open(temp,'wx',0o600);await handle.writeFile(JSON.stringify(state),'utf8');await handle.sync();await handle.close();handle=null;const old=await fs.lstat(file);if(!old.isFile()||old.isSymbolicLink()||old.nlink!==1)throw Error('Invalid state destination');await fs.rename(temp,file)}finally{await handle?.close().catch(()=>{});await fs.unlink(temp).catch(()=>{})}
}
async function boundedJSON(req){if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw Error('Bad content');if(Number(req.headers['content-length']||0)>256)throw Error('Body too large');let length=0,parts=[];for await(const chunk of req){length+=chunk.length;if(length>256)throw Error('Body too large');parts.push(chunk)}return JSON.parse(Buffer.concat(parts).toString('utf8'))}
export function createVaultHandler({data,authorized,getSecret,clock=Date.now,host='127.0.0.1:8788'}){
 const configFile=path.join(data,'secret-vault.json'),stateFile=path.join(data,'secret-vault-state.json');let busy=false;
 function reply(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value))}
 return async(req,res)=>{
  res.setHeader('Cache-Control','no-store, private, max-age=0');res.setHeader('Pragma','no-cache');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");res.setHeader('Vary','Origin');
  const origin=req.headers.origin;
  const local=req.socket.remoteAddress==='127.0.0.1'&&req.headers.host===host&&ORIGINS.has(origin)&&!isForwarded(req);
  if(!local)return reply(res,403,{error:'Доступ только с Studio'});
  res.setHeader('Access-Control-Allow-Origin',origin);
  if(req.url!=='/reveal')return reply(res,404,{error:'Маршрут недоступен'});
  if(req.method==='OPTIONS'){res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');res.setHeader('Access-Control-Max-Age','120');res.writeHead(204);return res.end()}
  if(req.method!=='POST'||!authorized(req))return reply(res,401,{error:'Нужен вход в Studio'});
  if(busy)return reply(res,429,{error:'Подождите завершения проверки'});
  busy=true;
  try{
   const body=await boundedJSON(req);
   if(!body||typeof body.pin!=='string'||!/^\d{4}$/.test(body.pin)||!['studio','pc'].includes(body.target)||Object.keys(body).some(k=>!['target','pin'].includes(k)))return reply(res,400,{error:'Введите четыре цифры'});
   const config=await readOwnedJSON(configFile);let state=await readOwnedJSON(stateFile);if(!configOK(config)||!stateOK(state))throw Error('Invalid vault config');
   const now=clock();
   if(state.lockedUntil>now){res.setHeader('Retry-After',Math.ceil((state.lockedUntil-now)/1000));return reply(res,429,{error:'Слишком много попыток. Доступ временно заблокирован'})}
   if(state.lockedUntil||now-state.windowStart>=WINDOW||now<state.windowStart)state={count:0,windowStart:now,lockedUntil:0};
   state.count++;if(state.count>=MAX)state.lockedUntil=now+LOCK;
   // Count the attempt before checking the PIN; a restart cannot reset unsuccessful guesses.
   await persistState(stateFile,state);
   let candidate;try{candidate=await scrypt(body.pin,Buffer.from(config.salt,'hex'),32,{N:32768,r:8,p:1,maxmem:64*1024*1024})}finally{body.pin=''}
   if(!crypto.timingSafeEqual(candidate,Buffer.from(config.hash,'hex'))){candidate.fill(0);return reply(res,403,{error:state.lockedUntil?'Доступ временно заблокирован':'Неверный PIN'})}
   candidate.fill(0);await persistState(stateFile,{count:0,windowStart:now,lockedUntil:0});
   const value=getSecret(body.target);if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))throw Error('Secret unavailable');
   return reply(res,200,{secret:value,expiresIn:15});
  }catch{return reply(res,503,{error:'Хранилище недоступно. Проверьте Studio на ПК.'})}finally{busy=false}
 };
}
export async function startSecretVault(options){
 try{const c=await readOwnedJSON(path.join(options.data,'secret-vault.json'));const s=await readOwnedJSON(path.join(options.data,'secret-vault-state.json'));if(!configOK(c)||!stateOK(s))return null}catch{return null}
 const server=http.createServer(createVaultHandler(options));server.requestTimeout=15000;server.headersTimeout=5000;server.keepAliveTimeout=2000;server.maxHeadersCount=32;
 server.on('error',()=>console.error('Local secret panel unavailable'));
 server.listen(8788,'127.0.0.1');return server;
}
