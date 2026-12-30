import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const COOKIE='__Secure-studio_session',TOKEN=/^[a-f0-9]{64}$/,UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/,TTL=90*24*60*60*1000,TEMP_TTL=12*60*60*1000,MAX=128,MAX_FILE=64*1024;
const hash=(domain,value)=>crypto.createHash('sha256').update('studio/'+domain+'/v1\0'+value).digest('hex');
const fault=(status,message)=>Object.assign(new Error(message),{status});
const scopeFor=(token,principal)=>hash('auth-browser',principal.type+':'+(principal.id||'')+'\0'+token);
const capability=req=>typeof req.headers['x-studio-browser-session']==='string'&&TOKEN.test(req.headers['x-studio-browser-session'])?req.headers['x-studio-browser-session']:null;

function safeBrowser(req,{originRequired=false}={}){
 if(req.headers['sec-fetch-site']!=='same-origin'||!capability(req))return false;
 const origin=req.headers.origin;
 if(origin===undefined)return !originRequired;
 if(typeof origin!=='string')return false;
 let u;try{u=new URL(origin)}catch{return false}
 if(u.origin!==origin||u.username||u.password)return false;
 return u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)&&u.host===req.headers.host&&!['forwarded','x-forwarded-for','x-forwarded-host','x-forwarded-proto'].some(h=>Object.hasOwn(req.headers,h));
}
function cookieToken(req){
 const raw=req.headers.cookie;if(typeof raw!=='string'||raw.length>8192)return null;
 const matches=raw.split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));
 if(matches.length!==1)return null;const token=matches[0].slice(COOKIE.length+1);return TOKEN.test(token)?token:null;
}
function cookie(res,token,remembered=false,seconds=0){
 res.setHeader('Set-Cookie',COOKIE+'='+token+'; Path=/v1; HttpOnly; Secure; SameSite=Strict'+(remembered?'; Max-Age='+seconds:''));
 res.setHeader('Cache-Control','no-store, private, max-age=0');
}
function clearCookie(res){cookie(res,'',true,0)}
function recordValid(r){
 return r&&Object.keys(r).every(k=>['digest','scope','type','id','ownerFingerprint','remembered','expires'].includes(k))&&TOKEN.test(r.digest)&&TOKEN.test(r.scope)&&typeof r.remembered==='boolean'&&Number.isSafeInteger(r.expires)&&r.expires>0&&(
  r.type==='owner'&&r.id===null&&TOKEN.test(r.ownerFingerprint)||r.type==='device'&&UUID.test(r.id)&&r.ownerFingerprint===null);
}
async function inspect(file){const st=await fs.lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>MAX_FILE)throw Error('Unsafe auth registry');return st}
async function read(file){
 let st;try{st=await inspect(file)}catch(e){if(e.code==='ENOENT')return [];throw e}
 const fd=await fs.open(file,'r');try{const current=await fd.stat();if(current.ino!==st.ino||current.dev!==st.dev||current.nlink!==1||current.size>MAX_FILE)throw Error('Auth registry changed');const data=JSON.parse(await fd.readFile('utf8'));if(data?.version!==1||!Array.isArray(data.sessions)||data.sessions.length>MAX||!data.sessions.every(recordValid)||new Set(data.sessions.map(x=>x.digest)).size!==data.sessions.length)throw Error('Invalid auth registry');return data.sessions}finally{await fd.close()}
}
async function write(file,sessions){
 const temp=path.join(path.dirname(file),'.studio-auth-'+crypto.randomUUID()+'.tmp');let fd;
 try{try{await inspect(file)}catch(e){if(e.code!=='ENOENT')throw e}fd=await fs.open(temp,'wx',0o600);await fd.writeFile(JSON.stringify({version:1,sessions})+'\n','utf8');await fd.sync();await fd.close();fd=null;await fs.rename(temp,file)}finally{await fd?.close().catch(()=>{});await fs.unlink(temp).catch(()=>{})}
}
export async function createStudioBrowserAuth({dataDirectory,ownerToken,isDeviceActive,json,body,clock=Date.now,onError=()=>{}}){
 const file=path.join(dataDirectory,'studio-browser-auth.json'),ownerFingerprint=hash('auth-owner',ownerToken);
 let sessions=[],available=true,chain=Promise.resolve();try{sessions=await read(file)}catch{available=false;onError()}
 const serial=fn=>{const p=chain.then(fn,fn);chain=p.catch(()=>{});return p};
 const persist=async next=>{try{await write(file,next);sessions=next}catch{throw fault(503,'Browser sign-in storage is unavailable.')}};
 const valid=r=>r.expires>clock()&&(r.type==='owner'?r.ownerFingerprint===ownerFingerprint:isDeviceActive(r.id));
 function current(req){
  if(!available||!safeBrowser(req))return null;
  const token=cookieToken(req);if(!token)return null;
  const digest=hash('auth-cookie',token),r=sessions.find(x=>x.digest===digest);
  if(!r||!valid(r))return null;
  const principal=r.type==='owner'?{type:'owner'}:{type:'device',id:r.id};
  return r.scope===scopeFor(capability(req),principal)?{record:r,principal}:null;
 }
 function status(req,res){if(!available)throw fault(503,'Browser sign-in storage is unavailable.');if(!safeBrowser(req))return json(res,200,{authenticated:false});const item=current(req);if(!item&&cookieToken(req))clearCookie(res);return json(res,200,item?{authenticated:true,role:item.principal.type,remembered:item.record.remembered}:{authenticated:false})}
 async function issue(req,res,principal){
  if(!available)throw fault(503,'Browser sign-in storage is unavailable.');
  if(!safeBrowser(req,{originRequired:true}))throw fault(403,'Sign in from a secure current Studio browser.');
  if(!principal||!['owner','device'].includes(principal.type))throw fault(403,'This credential cannot sign in to Studio.');
  const input=await body(req,512);
  if(!input||typeof input.remember!=='boolean'||Object.keys(input).length!==1)throw fault(400,'Choose whether to remember sign-in.');
  const scope=scopeFor(capability(req),principal);
  return serial(async()=>{
   if(principal.type==='device'&&!isDeviceActive(principal.id))throw fault(401,'Device access was revoked.');
   const old=current(req)?.record,now=clock(),next=sessions.filter(r=>valid(r)&&r.scope!==scope&&r.digest!==old?.digest);
   if(next.length>=MAX)throw fault(409,'Too many browser sessions. Sign out an unused browser.');
   const token=crypto.randomBytes(32).toString('hex'),expires=now+(input.remember?TTL:TEMP_TTL);
   const record={digest:hash('auth-cookie',token),scope,type:principal.type,id:principal.id||null,ownerFingerprint:principal.type==='owner'?ownerFingerprint:null,remembered:input.remember,expires};
   await persist([...next,record]);cookie(res,token,input.remember,Math.floor(TTL/1000));return json(res,200,{authenticated:true,role:principal.type,remembered:input.remember});
  });
 }
 async function logout(req,res){
  if(!safeBrowser(req,{originRequired:true}))throw fault(403,'Sign out from the current Studio browser.');
  if(!available)throw fault(503,'Browser sign-in storage is unavailable.');
  return serial(async()=>{const r=current(req)?.record;if(r)await persist(sessions.filter(s=>s.digest!==r.digest));clearCookie(res);return json(res,200,{authenticated:false})});
 }
 async function revokeDevice(id){if(!available)return;return serial(async()=>{const next=sessions.filter(r=>r.type!=='device'||r.id!==id);if(next.length!==sessions.length)await persist(next)})}
 // Dedicated local PIN vault uses a single-use, short-lived bearer grant.
 // This grant never authenticates any Studio API request.
 const grants=new Map();
 function issueVault(req,res){const authenticated=current(req);if(authenticated?.principal.type!=='owner'||!safeBrowser(req,{originRequired:true}))throw fault(403,'Local owner session required.');const now=clock();for(const [k,v] of grants)if(v<=now)grants.delete(k);if(grants.size>=16)throw fault(429,'Too many vault requests.');const secret=crypto.randomBytes(32).toString('hex');grants.set(hash('vault-grant',secret),now+30000);return json(res,200,{grant:secret,expiresIn:30})}
 function takeVaultGrant(req){const value=typeof req.headers.authorization==='string'&&/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization)?.[1];if(!value)return false;const digest=hash('vault-grant',value),expires=grants.get(digest);grants.delete(digest);return typeof expires==='number'&&expires>clock()}
 return {authenticate:req=>current(req)?.principal||null,status,issue,logout,revokeDevice,issueVault,takeVaultGrant};
}
