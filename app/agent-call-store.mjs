import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

// Per-call encrypted transcript, never mixed with the ordinary Agent dialog.
// The state of summary generation is encrypted alongside the transcript.
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i, ID=/^[A-Za-z0-9_-]{1,80}$/;const DEVICE_SCOPE=/^[a-f0-9]{64}$/;
const FILE=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(?:wav|png|mp4|txt)$/i;
const MAX_TURNS=120, MAX_CALLS=500, MAX_BYTES=8*1024*1024, MAX_SEALED=MAX_BYTES+64;
const IDLE_MS=15*60*1000;
const AAD='local-ai-studio/voice-calls/v1/';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const invalid=()=>fail(400,'Некорректные данные голосового звонка.');
const conflict=()=>fail(409,'Звонок изменился или уже завершён.');
const corrupt=()=>fail(500,'Защищённое хранилище звонков недоступно. Исходные данные сохранены.');
const full=()=>fail(413,'Достигнут предел защищённого хранилища звонков.');
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const same=(a,b)=>process.platform==='win32'?path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase():path.resolve(a)===path.resolve(b);
const identity=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;
const dirIdentity=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino;
const chains=new Map();
const statuses=['active','ending','summarizing','ended'];
const summaryStatuses=['none','pending','running','ready','saved','failed','skipped'];
const terminal=['done','error','cancelled'];
function id(v){if(typeof v!=='string'||!UUID.test(v))throw invalid();return v.toLowerCase()}
function time(v){if(!Number.isSafeInteger(v)||v<0)throw invalid();return v}
function text(v,max,required=false){if(typeof v!=='string'||v.length>max||required&&!v.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(v))throw invalid();return v}
function label(v=''){return text(v,160).replace(/[\p{Cc}\p{Cf}]/gu,'')}
function scope(projectId='',projectName=''){if(projectId&&(!ID.test(projectId)||typeof projectId!=='string'))throw invalid();return {projectId:projectId||'',projectName:projectId?text(projectName,100):''}}
function jobId(v=''){return v?id(v):''}
function files(v=[]){if(!Array.isArray(v)||v.length>8||v.some(x=>typeof x!=='string'||!FILE.test(x)))throw invalid();return [...new Set(v)]}
function settings(v){if(!obj(v)||typeof v.reasoning!=='boolean'||!Number.isInteger(v.contextMessages)||v.contextMessages<8||v.contextMessages>60)throw invalid();return {model:text(v.model,128),reasoning:v.reasoning,contextMessages:v.contextMessages}}
function summary(v={}){if(!obj(v)||!summaryStatuses.includes(v.status)||!Array.isArray(v.inputs)||v.inputs.length>250||!Array.isArray(v.parts)||v.parts.length>250||!Number.isInteger(v.cursor)||v.cursor<0||v.cursor>v.inputs.length||!Number.isInteger(v.attempts)||v.attempts<0||v.attempts>4)throw invalid();
 return {status:v.status,jobId:jobId(v.jobId),inputs:v.inputs.map(x=>text(x,5400,true)),parts:v.parts.map(x=>text(x,1800,true)),cursor:v.cursor,attempts:v.attempts,model:text(v.model,128),text:text(v.text,1800),error:text(v.error,500)}}
const initialSummary=()=>({status:'none',jobId:'',inputs:[],parts:[],cursor:0,attempts:0,model:'',text:'',error:''});
function msg(v){if(!obj(v)||!['user','assistant'].includes(v.role))throw invalid();const out={id:id(v.id),role:v.role,turnId:id(v.turnId),content:text(v.content,v.role==='user'?4000:100000,v.role==='user'),created:time(v.created),...scope(v.projectId,v.projectName),model:text(v.model,128)};
 if(v.role==='user')return {...out,...(v.attachmentLabel?{attachmentLabel:label(v.attachmentLabel)}:{})};
 if(!terminal.includes(v.status)||v.status==='done'&&!v.jobId)throw invalid();return {...out,status:v.status,jobId:jobId(v.jobId),files:files(v.files),...(v.error?{error:text(v.error,500)}:{})}}
function validate(v,callId){
 if(v?.deviceScope!==undefined&&(typeof v.deviceScope!=='string'||!DEVICE_SCOPE.test(v.deviceScope)))throw invalid();
 if(!obj(v)||id(v.id)!==callId||!statuses.includes(v.status)||!Array.isArray(v.messages)||v.messages.length>2*MAX_TURNS)throw invalid();
 const pending=v.pending===null?null:obj(v.pending)?{turnId:id(v.pending.turnId),jobId:jobId(v.pending.jobId),created:time(v.pending.created)}:null;
 if(v.pending!==null&&!pending)throw invalid();
 const messages=v.messages.map(msg),seen=new Set(),turns=new Set();for(let i=0;i<messages.length;i+=2){const u=messages[i],a=messages[i+1];if(u.role!=='user'||seen.has(u.id)||turns.has(u.turnId))throw invalid();seen.add(u.id);turns.add(u.turnId);if(!a){if(!pending||pending.turnId!==u.turnId)throw invalid();break}if(a.role!=='assistant'||a.turnId!==u.turnId||a.projectId!==u.projectId||seen.has(a.id))throw invalid();seen.add(a.id)}
 if(Boolean(messages.length%2)!==Boolean(pending)||pending&&!['active','ending'].includes(v.status))throw invalid();
 const s=summary(v.summary);if(v.status==='active'&&s.status!=='none'||v.status==='summarizing'&&!['pending','running','ready','failed'].includes(s.status)||v.status==='ended'&&!['saved','skipped','failed'].includes(s.status))throw invalid();
 const out={id:callId,...(v.deviceScope?{deviceScope:v.deviceScope}:{}),revision:time(v.revision),status:v.status,created:time(v.created),updated:time(v.updated),endedAt:time(v.endedAt),...scope(v.projectId,v.projectName),settings:settings(v.settings),messages,pending,summary:s};
 if(Buffer.byteLength(JSON.stringify(out))>MAX_BYTES)throw full();return out;
}
export function callMeta(call){if(!call)return null;return {id:call.id,revision:call.revision,status:call.status,created:call.created,updated:call.updated,endedAt:call.endedAt,projectId:call.projectId,projectName:call.projectName,turnCount:call.messages.filter(m=>m.role==='user').length,summaryStatus:call.summary.status,...(call.summary.status==='failed'?{summaryError:call.summary.error}:{})}}
export function publicCall(call){return {...callMeta(call),pending:call.pending,lastReply:call.messages.findLast(m=>m.role==='assistant')||null,...(call.summary.status==='failed'?{summaryError:call.summary.error}:{})}}
export function callTranscript(call){if(!call||!call.endedAt||call.pending||['active','ending'].includes(call.status))throw fail(409,'Разговор ещё не завершён.');return {id:call.id,created:call.created,endedAt:call.endedAt,durationMs:Math.max(0,call.endedAt-call.created),turnCount:call.messages.filter(m=>m.role==='user').length,projectName:call.projectName,messages:call.messages.map(m=>({role:m.role,content:m.content,created:m.created,...(m.role==='assistant'?{status:m.status}:{})}))}}
function chunks(items,max=3000){const out=[];let acc='';for(const item of items){let rest=item;while(rest.length>max){if(acc){out.push(acc);acc=''}out.push(rest.slice(0,max));rest=rest.slice(max)}if(acc&&acc.length+rest.length+2>max){out.push(acc);acc=''}if(rest)acc+=(acc?'\n\n':'')+rest}if(acc)out.push(acc);return out}
function initialInputs(messages){return chunks(messages.map(m=>(m.role==='user'?'Пользователь: ':'Агент: ')+m.content+(m.role==='assistant'&&m.status!=='done'?' [реплика прервана]':'')))}
function closeCall(call,at){const closed={...call,status:call.pending?'ending':'summarizing',endedAt:call.endedAt||at};if(call.pending)return closed;const inputs=initialInputs(call.messages);
 if(!inputs.length)return {...closed,status:'ended',summary:{...initialSummary(),status:'skipped'}};
 return {...closed,summary:{...initialSummary(),status:'pending',inputs}}
}
async function dir(p){const st=await fs.lstat(p);if(!st.isDirectory()||st.isSymbolicLink()||!same(await fs.realpath(p),p))throw corrupt();return st}
async function checked(p,max){const s=await fs.lstat(p).catch(e=>{if(e.code==='ENOENT')return null;throw e});if(s&&(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>max||!same(await fs.realpath(p),p)))throw corrupt();return s}
async function readFile(p,max){const st=await checked(p,max);if(!st)throw corrupt();const h=await fs.open(p,'r');try{if(!identity(st,await h.stat()))throw corrupt();const b=await h.readFile();if(b.length>max||!identity(st,await h.stat())||!identity(st,await checked(p,max)))throw corrupt();return {bytes:b,stat:st}}finally{await h.close()}}
function seal(v,key){const bytes=Buffer.from(JSON.stringify(v));if(bytes.length>MAX_BYTES)throw full();const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(AAD+v.id));return Buffer.concat([Buffer.from([1]),iv,c.update(bytes),c.final(),c.getAuthTag()])}
function unseal(bytes,key,callId){try{if(bytes.length<30||bytes[0]!==1)throw Error();const d=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(1,13));d.setAAD(Buffer.from(AAD+callId));d.setAuthTag(bytes.subarray(-16));return validate(JSON.parse(Buffer.concat([d.update(bytes.subarray(13,-16)),d.final()]).toString('utf8')),callId)}catch{throw corrupt()}}
export function createAgentCallStore({dataDirectory,now=()=>Date.now()}){
 const base=path.resolve(dataDirectory),root=path.join(base,'agent-calls'),keyPath=path.join(root,'calls.key'),lock=process.platform==='win32'?root.toLowerCase():root;
 let openIds=null;
 const serial=fn=>{const prev=chains.get(lock)||Promise.resolve(),r=prev.then(fn,fn),tail=r.catch(()=>{});chains.set(lock,tail);void tail.finally(()=>{if(chains.get(lock)===tail)chains.delete(lock)});return r};
 async function ensure(){await dir(base);try{await fs.mkdir(root,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw corrupt()}return dir(root)}
 async function key(create=false){const st=await checked(keyPath,32);if(st){if(st.size!==32)throw corrupt();return (await readFile(keyPath,32)).bytes}if(!create)throw corrupt();const bytes=crypto.randomBytes(32);let h;try{h=await fs.open(keyPath,'wx',0o600);await h.writeFile(bytes);await h.sync()}catch(e){if(e.code==='EEXIST')return key(false);throw e}finally{await h?.close()}return (await readFile(keyPath,32)).bytes}
 const filename=callId=>path.join(root,id(callId)+'.enc');
 async function load(callId,missing=false){await ensure();const name=filename(callId),stat=await checked(name,MAX_SEALED);if(!stat){if(missing)return null;throw fail(404,'Звонок не найден.')}const row=await readFile(name,MAX_SEALED);if(!identity(stat,row.stat))throw corrupt();return {state:unseal(row.bytes,await key(),id(callId)),stat:row.stat}}
 async function write(old,v){const info=await ensure(),baseInfo=await dir(base),value=validate({...v,revision:old?old.state.revision+1:0,updated:time(now())},v.id);const target=filename(v.id),tmp=path.join(root,'.call-'+crypto.randomUUID()+'.tmp'),k=await key(!old);let h,owned;
  try{h=await fs.open(tmp,'wx',0o600);owned=await h.stat();const bytes=seal(value,k);await h.writeFile(bytes);await h.sync();await h.close();h=null;
   if(!dirIdentity(info,await dir(root))||!dirIdentity(baseInfo,await dir(base)))throw corrupt();
   const existing=await checked(target,MAX_SEALED),temp=await checked(tmp,MAX_SEALED);if(!temp||temp.ino!==owned.ino||temp.dev!==owned.dev||temp.size!==bytes.length||(old?!identity(old.stat,existing):!!existing))throw conflict();
   await fs.rename(tmp,target);const installed=await checked(target,MAX_SEALED);if(!installed||installed.ino!==owned.ino||installed.dev!==owned.dev)throw corrupt();
  }finally{await h?.close().catch(()=>{});if(owned&&dirIdentity(info,await dir(root).catch(()=>null))){const st=await checked(tmp,MAX_SEALED).catch(()=>null);if(st&&st.ino===owned.ino&&st.dev===owned.dev)await fs.unlink(tmp).catch(()=>{})}}
  if(openIds){if(value.status!=='ended'||value.summary.status==='failed')openIds.add(v.id);else openIds.delete(v.id)}return value;
 }
 async function scan(){await ensure();const names=(await fs.readdir(root)).filter(n=>n.endsWith('.enc'));if(names.length>MAX_CALLS||names.some(n=>!UUID.test(n.slice(0,-4))))throw corrupt();return names.map(n=>n.slice(0,-4))}
 async function opened(){if(!openIds){openIds=new Set();for(const cid of await scan()){const v=(await load(cid)).state;if(v.status!=='ended'||v.summary.status==='failed')openIds.add(cid)}}const list=[];for(const cid of [...openIds]){const v=(await load(cid)).state;if(v.status==='ended'&&v.summary.status!=='failed')openIds.delete(cid);else list.push(v)}return list}
 return {
  listOpen:()=>serial(opened),
  get:callId=>serial(async()=> (await load(id(callId))).state),
  begin:({callId,projectId='',projectName='',settings:opts,deviceScope})=>serial(async()=>{callId=id(callId);if(deviceScope!==undefined&&(typeof deviceScope!=='string'||!DEVICE_SCOPE.test(deviceScope)))throw invalid();const old=await load(callId,true);if(old){if(old.state.deviceScope!==deviceScope)throw fail(404,'Звонок не найден.');return old.state}openIds=null;const list=await opened();if(list.some(v=>v.deviceScope===deviceScope&&['active','ending'].includes(v.status)))throw fail(409,'Другой голосовой звонок уже активен в этом браузере.');if((await scan()).length>=MAX_CALLS)throw full();const at=time(now());return write(null,{id:callId,...(deviceScope?{deviceScope}:{}),status:'active',created:at,updated:at,endedAt:0,...scope(projectId,projectName),settings:settings(opts),messages:[],pending:null,summary:initialSummary()})}),
  touch:callId=>serial(async()=>{const p=await load(callId),s=p.state,at=time(now());if(s.status==='active'&&at-s.updated>=IDLE_MS)return write(p,closeCall(s,at));if(s.status==='active'&&at-s.updated>=30000)return write(p,s);return s}),
  beginTurn:({callId,turnId,content,projectId='',projectName='',model,attachmentLabel})=>serial(async()=>{const p=await load(callId),s=p.state,tid=id(turnId),draft={content:text(content,4000,true),...scope(projectId,projectName),model:text(model,128,true),attachmentLabel:label(attachmentLabel)};
   const prior=s.messages.find(m=>m.role==='user'&&m.turnId===tid);if(prior){if(prior.content!==draft.content||(prior.attachmentLabel||'')!==draft.attachmentLabel)throw conflict();return s}
   if(s.status!=='active'||s.pending)throw conflict();if(s.messages.length>=MAX_TURNS*2||Buffer.byteLength(JSON.stringify(s.messages))>550000)throw full();const created=time(now());return write(p,{...s,...scope(projectId,projectName),pending:{turnId:tid,jobId:'',created},messages:[...s.messages,{id:crypto.randomUUID(),role:'user',turnId:tid,created,content:draft.content,projectId:draft.projectId,projectName:draft.projectName,model:draft.model,...(draft.attachmentLabel?{attachmentLabel:draft.attachmentLabel}:{})}]})}),
  bindJob:({callId,turnId,jobId:j})=>serial(async()=>{const p=await load(callId),s=p.state,tid=id(turnId),jid=id(j);if(s.pending?.turnId!==tid){if(s.messages.some(m=>m.role==='assistant'&&m.turnId===tid&&m.jobId===jid))return s;throw conflict()}if(s.pending.jobId===jid)return s;if(s.pending.jobId)throw conflict();return write(p,{...s,pending:{...s.pending,jobId:jid}})}),
  finishTurn:({callId,turnId,jobId:j='',content='',model='',status,files:output=[],error=''})=>serial(async()=>{const p=await load(callId),s=p.state,tid=id(turnId),jid=jobId(j);if(!terminal.includes(status)||status==='done'&&!jid)throw invalid();if(s.pending?.turnId!==tid){if(s.messages.some(m=>m.role==='assistant'&&m.turnId===tid&&m.jobId===jid&&m.status===status))return s;throw conflict()}if(s.pending.jobId!==jid)throw conflict();const u=s.messages.at(-1),a={id:crypto.randomUUID(),role:'assistant',turnId:tid,created:time(now()),...scope(u.projectId,u.projectName),content:text(content,100000),model:text(model||u.model,128),status,jobId:jid,files:files(output),...(error?{error:text(error,500)}:{})};let next={...s,pending:null,messages:[...s.messages,a]};if(s.status==='ending')next=closeCall(next,s.endedAt||time(now()));return write(p,next)}),
  end:callId=>serial(async()=>{const p=await load(callId),s=p.state;if(s.status==='active')return write(p,closeCall(s,time(now())));if(s.summary.status==='failed'&&s.summary.attempts<4)return write(p,{...s,status:'summarizing',summary:{...s.summary,status:'pending',jobId:'',error:''}});return s}),
  bindSummary:({callId,jobId:j,model})=>serial(async()=>{const p=await load(callId),s=p.state,jid=id(j);if(s.summary.jobId===jid&&s.summary.status==='running')return s;if(s.status!=='summarizing'||s.summary.status!=='pending')throw conflict();return write(p,{...s,summary:{...s.summary,status:'running',jobId:jid,model:text(model,128,true)}})}),
  finishSummary:({callId,jobId:j,content='',status,error=''})=>serial(async()=>{const p=await load(callId),s=p.state,q=s.summary,jid=id(j);if(q.jobId!==jid||q.status!=='running')throw conflict();if(status!=='done'||!String(content).trim())return write(p,{...s,status:'ended',summary:{...q,status:'failed',jobId:'',attempts:q.attempts+1,error:text(error||'Не удалось сформировать итоги звонка.',500)}});const value=text(String(content).trim().slice(0,1800),1800,true);
   if(q.inputs.length===1)return write(p,{...s,summary:{...q,status:'ready',jobId:'',inputs:[],parts:[],cursor:0,text:value,error:''}});
   const parts=[...q.parts,value],cursor=q.cursor+1;if(cursor<q.inputs.length)return write(p,{...s,summary:{...q,status:'pending',jobId:'',cursor,parts,error:''}});
   return write(p,{...s,summary:{...q,status:'pending',jobId:'',cursor:0,parts:[],inputs:chunks(parts),error:''}})}),
  failSummary:({callId,error})=>serial(async()=>{const p=await load(callId),s=p.state;if(s.summary.status!=='pending')return s;return write(p,{...s,status:'ended',summary:{...s.summary,status:'failed',attempts:s.summary.attempts+1,error:text(error,500)}})}),
  recoverSummary:callId=>serial(async()=>{const p=await load(callId),s=p.state;if(s.summary.status!=='running')return s;return write(p,{...s,summary:{...s.summary,status:'pending',jobId:''}})}),
  saved:callId=>serial(async()=>{const p=await load(callId),s=p.state;if(s.summary.status==='saved')return s;if(s.summary.status!=='ready')throw conflict();return write(p,{...s,status:'ended',summary:{...s.summary,status:'saved'}})}),
  stale:()=>serial(async()=>{const at=time(now()),list=await opened();return list.filter(s=>s.status==='active'&&at-s.updated>=IDLE_MS)})
 };
}
