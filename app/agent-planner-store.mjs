import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

// Local planner: closed, declared actions only. No shell, browser, network,
// external inboxes or implicit device access. Owner authority is checked by handle().
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i, TOKEN=/^[a-zA-Z0-9_.:-]{1,100}$/;
const LIMITS=Object.freeze({tasks:80,notes:500,calendar:500,runs:2000,textChars:4000,noteChars:8200,minIntervalMinutes:5});
const MAX=16*1024*1024,SEALED=MAX+64,AAD=Buffer.from('local-ai-studio/agent-planner/v1');
const fail=(status,message)=>Object.assign(new Error(message),{status}),invalid=()=>fail(400,'Некорректные данные планировщика.'),conflict=()=>fail(409,'Планировщик изменился. Обновите данные.'),unavailable=()=>fail(500,'Защищённое хранилище планировщика недоступно. Данные не изменены.'),full=()=>fail(413,'Достигнут предел локального хранилища. Записи сохранены.');
const own=x=>x!==null&&typeof x==='object'&&!Array.isArray(x),statuses=['queued','running','done','error','cancelled'],origins=['manual','studio','browser'],actions=['reminder','note','calendar','summary','calendarText'];
const same=(a,b)=>process.platform==='win32'?path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase():path.resolve(a)===path.resolve(b);
const identity=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;
const dirIdentity=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino;
const chains=new Map(),formatters=new Map();
function keys(v,allowed){if(!own(v)||Object.keys(v).some(k=>!allowed.includes(k)))throw invalid();return v}
function text(v,max=LIMITS.textChars,required=false){if(typeof v!=='string'||v.length>max||required&&!v.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(v))throw invalid();return v.trim()}
function uuid(v){if(typeof v!=='string'||!UUID.test(v))throw invalid();return v.toLowerCase()}
function token(v){if(typeof v!=='string'||!TOKEN.test(v))throw invalid();return v}
function integer(v,min=0,max=Number.MAX_SAFE_INTEGER){if(!Number.isSafeInteger(v)||v<min||v>max)throw invalid();return v}
function bool(v){if(typeof v!=='boolean')throw invalid();return v}
function zone(v){v=text(v,80,true);try{const f=new Intl.DateTimeFormat('en-CA',{timeZone:v,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});if(formatters.size<64)formatters.set(v,f);return v}catch{throw invalid()}}
function local(at,tz){const f=formatters.get(tz)||new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),p=Object.fromEntries(f.formatToParts(new Date(at)).map(x=>[x.type,x.value]));return {day:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute}}
export function plannerSchedule(v){keys(v,['type','intervalMinutes','time','timezone','origin','scope']);if(!['manual','interval','daily','event'].includes(v.type))throw invalid();
 if(v.type==='interval'){if(Object.keys(v).some(k=>!['type','intervalMinutes'].includes(k)))throw invalid();return {type:v.type,intervalMinutes:integer(v.intervalMinutes,5,43200)}}
 if(v.type==='daily'){if(Object.keys(v).some(k=>!['type','time','timezone'].includes(k))||typeof v.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.time))throw invalid();return {type:v.type,time:v.time,timezone:zone(v.timezone)}}
 if(v.type==='event'){if(Object.keys(v).some(k=>!['type','origin','scope'].includes(k))||!origins.includes(v.origin))throw invalid();return {type:v.type,origin:v.origin,scope:token(v.scope)}}
 if(Object.keys(v).length!==1)throw invalid();return {type:'manual'}
}
// First future matching local minute; skip nonexistent spring-forward time,
// and avoid a repeated fall-back occurrence on a day already executed.
export function nextPlannerOccurrence(schedule,after,{previous=null}={}){
 const s=plannerSchedule(schedule);integer(after);if(s.type==='interval'){const step=s.intervalMinutes*60000;return previous!==null?previous+Math.max(1,Math.floor((after-previous)/step)+1)*step:after+step}
 if(s.type!=='daily')return null;const skip=previous===null?'':local(previous,s.timezone).day;
 for(let at=Math.floor(after/60000)*60000+60000,i=0;i<4321;i++,at+=60000){const t=local(at,s.timezone);if(t.time===s.time&&t.day!==skip)return at}
 throw fail(503,'Не удалось определить ближайшее локальное время задачи.')
}
function action(v){keys(v,['kind','text','durationMinutes','offsetMinutes','timezone']);if(!actions.includes(v.kind))throw invalid();const value={kind:v.kind,text:text(v.text??'')};
 if(v.kind==='calendar'){if(v.timezone!==undefined)throw invalid();value.durationMinutes=integer(v.durationMinutes??30,5,1440);value.offsetMinutes=integer(v.offsetMinutes??0,0,10080)}
 else if(v.kind==='calendarText'){if(v.offsetMinutes!==undefined)throw invalid();value.durationMinutes=integer(v.durationMinutes??30,5,1440);value.timezone=zone(v.timezone)}
 else if(v.durationMinutes!==undefined||v.offsetMinutes!==undefined||v.timezone!==undefined)throw invalid();return value}
function task(v){const schedule=plannerSchedule(v.schedule),act=action(v.action);if(act.kind==='calendarText'&&!['event','manual'].includes(schedule.type))throw invalid();return {id:uuid(v.id),title:text(v.title,100,true),enabled:bool(v.enabled),archived:bool(v.archived),schedule,action:act,nextAt:v.nextAt===null?null:integer(v.nextAt),created:integer(v.created),updated:integer(v.updated),...(v.pauseReason?{pauseReason:text(v.pauseReason,200)}:{})}}
function note(v){if(!['note','reminder','summary'].includes(v.kind))throw invalid();return {id:uuid(v.id),title:text(v.title,100,true),content:text(v.content,LIMITS.noteChars),kind:v.kind,archived:bool(v.archived),created:integer(v.created),updated:integer(v.updated),...(v.taskId?{taskId:uuid(v.taskId)}:{}),...(v.runId?{runId:uuid(v.runId)}:{})}}

// Date extraction is intentionally literal. No relative dates, inferred times,
// semantic actions or model interpretation are used for calendar side effects.
function dayKey(y,m,d){return String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0')}
function nextDayKey(y,m,d){const t=new Date(Date.UTC(y,m-1,d+1));return dayKey(t.getUTCFullYear(),t.getUTCMonth()+1,t.getUTCDate())}
function localCandidates(day,time,tz){
 const [y,m,d]=day.split('-').map(Number),[h,mi]=time?time.split(':').map(Number):[0,0],center=Date.UTC(y,m-1,d,h,mi),matches=[];
 // UTC offsets range from -12 to +14; scan a bounded minute window to
 // detect non-existent or repeated DST times without guessing an offset.
 for(let at=center-15*3600000;at<=center+15*3600000;at+=60000){const p=local(at,tz);if(p.day===day&&(!time||p.time===time)){matches.push(at);if(!time)break}}
 return matches;
}
export function extractPlannerDate(source,timezone,durationMinutes=30){
 const tz=zone(timezone),duration=integer(durationMinutes,5,1440),value=text(source,LIMITS.textChars);
 const dates=[...value.matchAll(/(?<![\p{L}\p{N}])(?:\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4})(?!\d)/gu)];
 if(dates.length!==1)return {ok:false,reason:dates.length?'Найдено несколько дат. Событие не создано.':'Не найдена явная дата YYYY-MM-DD или DD.MM.YYYY.'};
 const match=dates[0],parts=match[0].split(/[-.]/).map(Number),[y,m,d]=match[0].includes('-')?parts:[parts[2],parts[1],parts[0]];
 const day=dayKey(y,m,d),utc=new Date(Date.UTC(y,m-1,d));
 if(y<1970||y>9998||utc.getUTCFullYear()!==y||utc.getUTCMonth()+1!==m||utc.getUTCDate()!==d)return {ok:false,reason:'Указана несуществующая или неподдерживаемая дата.'};
 const tail=value.slice(match.index+match[0].length),tm=/^(?:[Tt]|[\s,]+(?:(?:в|at)[\s,]+)?)(\d{1,2}):(\d{1,2})(?![\d:])/iu.exec(tail);
 if(!tm&&/^(?:[Tt]|\p{L}|[\s,]+(?:(?:в|at)\s+)?\d{1,2}(?::|\s*(?:час|ч\.|h\b))|[\s,]+(?:в|at)\s+\d{1,2}\b)/iu.test(tail))return {ok:false,reason:'Время указано неоднозначно или в неподдерживаемом формате. Используйте HH:mm.'};
 if(tm){
  const h=Number(tm[1]),min=Number(tm[2]),rest=tail.slice(tm[0].length);if(h>23||min>59||tm[2].length!==2||/^\s*(?:Z\b|[+-]\d{2}:?\d{2}\b|UTC\b|GMT\b)/iu.test(rest))return {ok:false,reason:'Указано недопустимое время или дополнительный часовой пояс. Проверьте HH:mm и пояс задачи.'};
  const localTime=String(h).padStart(2,'0')+':'+String(min).padStart(2,'0'),candidates=localCandidates(day,localTime,tz);
  if(candidates.length!==1||candidates[0]<0)return {ok:false,reason:'Локальное время не существует или повторяется из-за перевода часов. Уточните время.'};
  return {ok:true,start:candidates[0],end:candidates[0]+duration*60000,allDay:false,timezone:tz,localDate:day,localTime};
 }
 const first=localCandidates(day,null,tz)[0],next=localCandidates(nextDayKey(y,m,d),null,tz)[0];
 if(!Number.isFinite(first)||!Number.isFinite(next)||first<0||next<=first)return {ok:false,reason:'Этот локальный день отсутствует в выбранном часовом поясе.'};
 return {ok:true,start:first,end:next,allDay:true,timezone:tz,localDate:day,localTime:''};
}

function calendar(v){const start=integer(v.start,0,8640000000000000),end=integer(v.end,0,8640000000000000);if(end<=start||end-start>7*86400000)throw invalid();return {id:uuid(v.id),title:text(v.title,100,true),content:text(v.content,LIMITS.noteChars),start,end,archived:bool(v.archived),created:integer(v.created),updated:integer(v.updated),...(v.taskId?{taskId:uuid(v.taskId)}:{}),...(v.runId?{runId:uuid(v.runId)}:{}),...(v.localDate!==undefined?{allDay:bool(v.allDay),timezone:zone(v.timezone),localDate:text(v.localDate,10,true),localTime:text(v.localTime??'',5)}:{})}}
function run(v){if(!statuses.includes(v.status)||!['manual','schedule','event'].includes(v.source)||typeof v.key!=='string'||!/^[a-f0-9]{64}$/.test(v.key)||typeof v.inputHash!=='string'||!/^[a-f0-9]{64}$/.test(v.inputHash))throw invalid();return {id:uuid(v.id),taskId:uuid(v.taskId),title:text(v.title,100,true),action:action(v.action),source:v.source,key:v.key,inputHash:v.inputHash,input:text(v.input),status:v.status,attempts:integer(v.attempts,0,3),scheduledAt:integer(v.scheduledAt),created:integer(v.created),finished:v.finished===null?null:integer(v.finished),resultId:v.resultId?uuid(v.resultId):'',...(v.noteId?{noteId:uuid(v.noteId)}:{}),error:text(v.error??'',500)}}
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
function runUuid(v){const h=hash(v).slice(0,32);return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20)}
const fresh=()=>({revision:0,tasks:[],notes:[],calendar:[],runs:[]});
function snapshot(v){if(!own(v)||!Array.isArray(v.tasks)||!Array.isArray(v.notes)||!Array.isArray(v.calendar)||!Array.isArray(v.runs))throw invalid();const out={revision:integer(v.revision),tasks:v.tasks.map(task),notes:v.notes.map(note),calendar:v.calendar.map(calendar),runs:v.runs.map(run)};
 for(const k of ['tasks','notes','calendar','runs']){if(out[k].length>LIMITS[k])throw full();if(new Set(out[k].map(x=>x.id)).size!==out[k].length)throw invalid()}
 if(new Set(out.runs.map(x=>x.key)).size!==out.runs.length||out.runs.some(x=>!out.tasks.some(t=>t.id===x.taskId)))throw invalid();
 if(Buffer.byteLength(JSON.stringify(out))>MAX)throw full();return out}
function publicRun({key,inputHash,input,...v}){return {...v,action:{kind:v.action.kind}}}
const view=s=>({revision:s.revision,tasks:s.tasks,notes:s.notes,calendar:s.calendar,runs:s.runs.map(publicRun).reverse(),limits:LIMITS});
async function directory(p){const s=await fs.lstat(p);if(!s.isDirectory()||s.isSymbolicLink()||!same(await fs.realpath(p),p))throw unavailable();return s}
async function inspect(p,max){const s=await fs.lstat(p).catch(e=>{if(e.code==='ENOENT')return null;throw e});if(s&&(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>max||!same(await fs.realpath(p),p)))throw unavailable();return s}
async function checkedRead(p,max){const s=await inspect(p,max);if(!s)throw unavailable();const h=await fs.open(p,'r');try{if(!identity(s,await h.stat()))throw unavailable();const b=await h.readFile();if(b.length>max||!identity(s,await h.stat())||!identity(s,await inspect(p,max)))throw unavailable();return {bytes:b,stat:s}}finally{await h.close()}}
function seal(v,key){const b=Buffer.from(JSON.stringify(v));if(b.length>MAX)throw full();const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);c.setAAD(AAD);return Buffer.concat([Buffer.from([1]),iv,c.update(b),c.final(),c.getAuthTag()])}
function unseal(b,key){try{if(b.length<30||b[0]!==1)throw Error();const d=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(1,13));d.setAAD(AAD);d.setAuthTag(b.subarray(-16));return snapshot(JSON.parse(Buffer.concat([d.update(b.subarray(13,-16)),d.final()]).toString('utf8')))}catch{throw unavailable()}}
export function createPlannerStore({dataDirectory,now=()=>Date.now()}){
 const base=path.resolve(dataDirectory),root=path.join(base,'agent-planner'),active=path.join(root,'planner.enc'),backup=path.join(root,'planner.previous.enc'),keyFile=path.join(root,'planner.key'),lock=process.platform==='win32'?root.toLowerCase():root;
 const serial=fn=>{const prev=chains.get(lock)||Promise.resolve(),r=prev.then(fn,fn),tail=r.catch(()=>{});chains.set(lock,tail);void tail.finally(()=>{if(chains.get(lock)===tail)chains.delete(lock)});return r};
 const at=()=>integer(now());
 async function ensure(){await directory(base);try{await fs.mkdir(root,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw unavailable()}return directory(root)}
 async function key(create=false){let s=await inspect(keyFile,32);if(s){if(s.size!==32)throw unavailable();return (await checkedRead(keyFile,32)).bytes}if(!create)throw unavailable();const b=crypto.randomBytes(32);let h;try{h=await fs.open(keyFile,'wx',0o600);await h.writeFile(b);await h.sync()}catch(e){if(e.code==='EEXIST')return key(false);throw e}finally{await h?.close()}return (await checkedRead(keyFile,32)).bytes}
 async function read(){await ensure();const s=await inspect(active,SEALED);if(!s){if(await inspect(keyFile,32)||await inspect(backup,SEALED))throw unavailable();return {state:fresh(),raw:null,stat:null,k:null}}const r=await checkedRead(active,SEALED);if(!identity(s,r.stat))throw unavailable();const k=await key();return {state:unseal(r.bytes,k),raw:r.bytes,stat:r.stat,k}}
 async function durable(file,b,old){const r=await ensure(),a=await directory(base),tmp=path.join(root,'.planner-'+crypto.randomUUID()+'.tmp');let h,owned;
  try{h=await fs.open(tmp,'wx',0o600);owned=await h.stat();await h.writeFile(b);await h.sync();await h.close();h=null;
   if(!dirIdentity(r,await directory(root))||!dirIdentity(a,await directory(base)))throw unavailable();const target=await inspect(file,SEALED),t=await inspect(tmp,SEALED);if(!t||t.ino!==owned.ino||t.dev!==owned.dev||t.size!==b.length||(old?!identity(old,target):target!==null))throw conflict();await fs.rename(tmp,file);
   const installed=await inspect(file,SEALED);if(!installed||installed.ino!==owned.ino||installed.dev!==owned.dev)throw unavailable()
  }finally{await h?.close().catch(()=>{});if(owned&&dirIdentity(r,await directory(root).catch(()=>null))){const st=await inspect(tmp,SEALED).catch(()=>null);if(st&&st.ino===owned.ino&&st.dev===owned.dev)await fs.unlink(tmp).catch(()=>{})}}
 }
 async function commit(p,s){const clean=snapshot({...s,revision:p.state.revision+1}),k=p.k||await key(true),b=seal(clean,k);await durable(backup,p.raw||b,await inspect(backup,SEALED));await durable(active,b,p.stat);return clean}
 function cas(s,v){if(integer(v)!==s.revision)throw conflict()}
 function locate(list,v){const id=uuid(v),item=list.find(x=>x.id===id);if(!item)throw fail(404,'Запись не найдена.');return item}
 function room(list,max){if(list.length>=max)throw full()}
 function addRun(s,t,{id,key,source,input='',scheduledAt}){const normalized=text(input),inputHash=hash(normalized),old=s.runs.find(r=>r.key===key||r.id===id);if(old){if(old.key!==key||old.taskId!==t.id||old.inputHash!==inputHash)throw conflict();return old}
  room(s.runs,LIMITS.runs);const created=at(),v={id,key,inputHash,taskId:t.id,title:t.title,action:{...t.action},source,input:normalized,status:'queued',attempts:0,scheduledAt,created,finished:null,resultId:'',error:''};s.runs.push(v);return v}
 const store={
  get:()=>serial(async()=>view((await read()).state)),
  change:input=>serial(async()=>{keys(input,['expectedRevision','op','id','title','enabled','schedule','action','content','start','end']);const p=await read(),s=structuredClone(p.state);cas(s,input.expectedRevision);const now=at(),op=input.op;
   if(op==='createTask'){room(s.tasks,LIMITS.tasks);const schedule=plannerSchedule(input.schedule),enabled=input.enabled===undefined?true:bool(input.enabled);s.tasks.push({id:crypto.randomUUID(),title:text(input.title,100,true),enabled,archived:false,schedule,action:action(input.action),nextAt:enabled?nextPlannerOccurrence(schedule,now):null,created:now,updated:now})}
   else if(op==='updateTask'||op==='archiveTask'||op==='restoreTask'){const t=locate(s.tasks,input.id);if(op==='restoreTask'){if(!t.archived)throw conflict();t.archived=false;t.enabled=false;t.nextAt=null;delete t.pauseReason;}else if(t.archived)throw conflict();else if(op==='archiveTask'){t.archived=true;t.enabled=false;t.nextAt=null;for(const r of s.runs)if(r.taskId===t.id&&r.status==='queued'){r.status='cancelled';r.finished=now;r.error='Задача перенесена в архив.'}}
    else{const was=t.enabled,old=JSON.stringify(t.schedule);if(input.title!==undefined)t.title=text(input.title,100,true);if(input.enabled!==undefined){t.enabled=bool(input.enabled);delete t.pauseReason;}if(input.schedule!==undefined)t.schedule=plannerSchedule(input.schedule);if(input.action!==undefined)t.action=action(input.action);if(!t.enabled){t.nextAt=null;for(const r of s.runs)if(r.taskId===t.id&&r.status==='queued'){r.status='cancelled';r.finished=now;r.error='Задача поставлена на паузу.'}}else if(!was||old!==JSON.stringify(t.schedule))t.nextAt=nextPlannerOccurrence(t.schedule,now)}
    t.updated=now}
   else if(op==='createNote'){room(s.notes,LIMITS.notes);s.notes.push({id:crypto.randomUUID(),title:text(input.title,100,true),content:text(input.content,LIMITS.noteChars),kind:'note',archived:false,created:now,updated:now})}
   else if(op==='updateNote'||op==='archiveNote'||op==='restoreNote'){const n=locate(s.notes,input.id);if(op==='restoreNote'){if(!n.archived)throw conflict();n.archived=false}else if(n.archived)throw conflict();else if(op==='archiveNote')n.archived=true;else{if(input.title!==undefined)n.title=text(input.title,100,true);if(input.content!==undefined)n.content=text(input.content,LIMITS.noteChars)}n.updated=now}
   else if(op==='createCalendar'){room(s.calendar,LIMITS.calendar);s.calendar.push({id:crypto.randomUUID(),title:text(input.title,100,true),content:text(input.content??'',LIMITS.noteChars),start:integer(input.start),end:integer(input.end),archived:false,created:now,updated:now})}
   else if(op==='updateCalendar'||op==='archiveCalendar'||op==='restoreCalendar'){const c=locate(s.calendar,input.id);if(op==='restoreCalendar'){if(!c.archived)throw conflict();c.archived=false}else if(c.archived)throw conflict();else if(op==='archiveCalendar')c.archived=true;else{if(input.title!==undefined)c.title=text(input.title,100,true);if(input.content!==undefined)c.content=text(input.content,LIMITS.noteChars);const changed=input.start!==undefined&&input.start!==c.start||input.end!==undefined&&input.end!==c.end;if(input.start!==undefined)c.start=integer(input.start);if(input.end!==undefined)c.end=integer(input.end);if(changed){delete c.allDay;delete c.timezone;delete c.localDate;delete c.localTime}}c.updated=now}
   else throw invalid();return view(await commit(p,s))}),
  manual:input=>serial(async()=>{keys(input,['expectedRevision','taskId','runId','content']);const p=await read(),s=structuredClone(p.state),id=uuid(input.runId),t=locate(s.tasks,input.taskId),value=text(input.content??'');const k=hash('manual:'+id);const prior=s.runs.find(r=>r.id===id||r.key===k);if(prior){if(prior.taskId!==t.id||prior.inputHash!==hash(value)||prior.key!==k)throw conflict();return {state:view(s),run:publicRun(prior)}}cas(s,input.expectedRevision);if(t.archived)throw conflict();const r=addRun(s,t,{id,key:k,source:'manual',input:value,scheduledAt:at()});return {state:view(await commit(p,s)),run:publicRun(r)}}),
  event:(input,{trustedBrowser=false}={})=>serial(async()=>{keys(input,['expectedRevision','eventId','origin','scope','content']);const p=await read(),s=structuredClone(p.state),eventId=token(input.eventId),scope=token(input.scope),value=text(input.content??'',LIMITS.textChars,true);if(!origins.includes(input.origin)||input.origin==='browser'&&!trustedBrowser||trustedBrowser&&input.origin!=='browser')throw invalid();const matched=s.tasks.filter(t=>!t.archived&&t.enabled&&t.schedule.type==='event'&&t.schedule.origin===input.origin&&t.schedule.scope===scope);
   const keyFor=tid=>hash(JSON.stringify(['event',input.origin,scope,eventId,tid])),prior=s.runs.filter(r=>r.source==='event'&&r.key===keyFor(r.taskId));if(!matched.length){if(!trustedBrowser)cas(s,input.expectedRevision);return {matched:0,created:0,state:view(s),runs:[]}}if(prior.some(r=>r.inputHash!==hash(value)))throw conflict();if(prior.length){const current=prior.filter(r=>matched.some(t=>t.id===r.taskId));return {matched:current.length,created:0,state:view(s),runs:current.map(publicRun)}}
   if(!trustedBrowser)cas(s,input.expectedRevision);const now=at(),runs=matched.map(t=>addRun(s,t,{id:runUuid(keyFor(t.id)),key:keyFor(t.id),source:'event',input:value,scheduledAt:now}));return {matched:runs.length,created:runs.length,state:view(await commit(p,s)),runs:runs.map(publicRun)}}),
  cancel:input=>serial(async()=>{keys(input,['expectedRevision','runId']);const p=await read(),s=structuredClone(p.state);cas(s,input.expectedRevision);const r=locate(s.runs,input.runId);if(!['queued','running'].includes(r.status))return view(s);r.status='cancelled';r.finished=at();r.error='Остановлено пользователем.';return view(await commit(p,s))}),
  retry:input=>serial(async()=>{keys(input,['expectedRevision','runId']);const p=await read(),s=structuredClone(p.state);cas(s,input.expectedRevision);const r=locate(s.runs,input.runId),t=locate(s.tasks,r.taskId);if(r.status!=='error'||r.resultId||r.attempts>=3||t.archived)throw conflict();r.status='queued';r.finished=null;r.error='';return view(await commit(p,s))}),
  scheduleDue:()=>serial(async()=>{const p=await read(),s=structuredClone(p.state),now=at();let changed=false;for(const t of s.tasks){if(!t.enabled||t.archived||t.nextAt===null||t.nextAt>now)continue;if(s.runs.length>=LIMITS.runs){t.enabled=false;t.nextAt=null;t.pauseReason='Лимит журнала запусков. История сохранена.';t.updated=now;changed=true;continue}const due=t.nextAt,k='schedule:'+t.id+':'+due;addRun(s,t,{id:runUuid(k),key:hash(k),source:'schedule',scheduledAt:due});t.nextAt=nextPlannerOccurrence(t.schedule,now,{previous:due});t.updated=now;changed=true}return changed?view(await commit(p,s)):view(s)}),
  recover:()=>serial(async()=>{const p=await read(),s=structuredClone(p.state);let changed=false;for(const r of s.runs)if(r.status==='running'){const t=s.tasks.find(t=>t.id===r.taskId);if(t?.archived||!t?.enabled&&r.source!=='manual'){r.status='cancelled';r.finished=at();r.error='Задача остановлена.'}else if(r.attempts>=2){r.status='error';r.finished=at();r.error='Выполнение прервано повторным перезапуском.'}else r.status='queued';changed=true}return changed?view(await commit(p,s)):view(s)}),
  claim:({summaries=false}={})=>serial(async()=>{const p=await read(),s=structuredClone(p.state);const r=s.runs.find(r=>r.status==='queued'&&r.action.kind!=='summary')||(summaries?s.runs.find(r=>r.status==='queued'&&r.action.kind==='summary'):null);if(!r)return null;r.status='running';r.attempts++;await commit(p,s);return structuredClone(r)}),
  finish:({runId,result,error})=>serial(async()=>{const p=await read(),s=structuredClone(p.state),r=locate(s.runs,runId);if(r.status!=='running')return view(s);const now=at();r.finished=now;
   if(error){r.status='error';r.error=text(String(error).slice(0,500),500);return view(await commit(p,s))}
   const body=text(result??[r.action.text,r.input].filter(Boolean).join('\n\n'),LIMITS.noteChars);try{if(r.action.kind==='calendarText'){
     if(!r.input.trim()){r.status='error';r.error='Для извлечения даты передайте исходный текст события или ручного запуска.';return view(await commit(p,s))}
     room(s.notes,LIMITS.notes);const noteId=crypto.randomUUID();s.notes.push({id:noteId,title:r.title,content:r.input,kind:'note',archived:false,created:now,updated:now,taskId:r.taskId,runId:r.id});r.noteId=noteId;r.resultId=noteId;
     const extracted=extractPlannerDate(r.input,r.action.timezone,r.action.durationMinutes);if(!extracted.ok){r.status='error';r.error=extracted.reason+' Исходный текст сохранён в заметке.';r.resultId=noteId;r.input='';return view(await commit(p,s))}
     room(s.calendar,LIMITS.calendar);const id=crypto.randomUUID(),{ok,...when}=extracted;s.calendar.push({id,title:r.title,content:r.input,...when,archived:false,created:now,updated:now,taskId:r.taskId,runId:r.id});r.resultId=id
   }else if(r.action.kind==='calendar'){room(s.calendar,LIMITS.calendar);const id=crypto.randomUUID(),start=r.scheduledAt+r.action.offsetMinutes*60000;s.calendar.push({id,title:r.title,content:body,start,end:start+r.action.durationMinutes*60000,archived:false,created:now,updated:now,taskId:r.taskId,runId:r.id});r.resultId=id}
    else{room(s.notes,LIMITS.notes);const id=crypto.randomUUID();s.notes.push({id,title:r.title,content:body||r.title,kind:r.action.kind,archived:false,created:now,updated:now,taskId:r.taskId,runId:r.id});r.resultId=id}
    r.status='done';r.error='';
   }catch(e){r.status='error';r.error=e?.status===413?r.noteId?'Лимит календаря. Исходный текст сохранён в заметке.':'Лимит заметок или календаря. Исходная задача сохранена.':'Не удалось сохранить результат.'}
   if(r.status==='done')r.input='';return view(await commit(p,s))})
 };
 return Object.freeze(store);
}
export function createPlanner({dataDirectory,json,body,now,canRunSummary=()=>false,summarize}){
 const store=createPlannerStore({dataDirectory,now});let running=false,recovered=false;const controllers=new Map();
 async function tick(){if(running)return;running=true;try{if(!recovered){await store.recover();recovered=true}await store.scheduleDue();for(let i=0;i<8;i++){let allowed=false;try{allowed=typeof summarize==='function'&&await canRunSummary()}catch{}const r=await store.claim({summaries:allowed});if(!r)break;if(r.action.kind!=='summary'){await store.finish({runId:r.id});continue}
    const controller=new AbortController();controllers.set(r.id,controller);try{const input=[r.action.text,r.input].filter(Boolean).join('\n\n');if(!input.trim())throw Error('Для сводки не передано ни одного текста.');const result=await summarize({text:input,title:r.title,signal:controller.signal});if(controller.signal.aborted)continue;if(typeof result!=='string'||!result.trim())throw Error('Локальная модель не вернула сводку.');await store.finish({runId:r.id,result:result.slice(0,LIMITS.textChars)})}catch(e){if(!controller.signal.aborted)await store.finish({runId:r.id,error:e?.status===503?'Локальная модель временно недоступна.':'Не удалось создать локальную сводку.'})}finally{controllers.delete(r.id)}break}
  }finally{running=false}}
 return {store,tick,async ingestBrowserEvent({eventId,scope,content}={}){const result=await store.event({eventId:uuid(eventId),origin:'browser',scope,content},{trustedBrowser:true});if(result.created)void tick().catch(()=>{});return {matched:result.matched,accepted:result.matched>0}},async handle(req,res,url,principal){
   try{if(principal?.type!=='owner')throw fail(403,'Планировщик доступен только владельцу Studio.');res.setHeader?.('Cache-Control','no-store');const p=url.pathname;
    if(req.method==='GET'&&p==='/v1/planner')return json(res,200,{...await store.get(),summaryAvailable:typeof summarize==='function'});
    if(req.method==='POST'&&p==='/v1/planner/change')return json(res,200,await store.change(await body(req,32768)));
    if(req.method==='POST'&&p==='/v1/planner/run'){const result=await store.manual(await body(req,16384));void tick().catch(()=>{});return json(res,202,result)}
    if(req.method==='POST'&&p==='/v1/planner/event'){const result=await store.event(await body(req,16384));if(result.created)void tick().catch(()=>{});return json(res,202,result)}
    if(req.method==='POST'&&p==='/v1/planner/retry'){const result=await store.retry(await body(req,8192));void tick().catch(()=>{});return json(res,202,result)}
    if(req.method==='POST'&&p==='/v1/planner/cancel'){const input=await body(req,8192),result=await store.cancel(input);controllers.get(String(input.runId).toLowerCase())?.abort();return json(res,200,result)}
    return json(res,404,{error:'Маршрут планировщика не найден.'})
   }catch(e){return json(res,Number.isInteger(e?.status)&&e.status>=400&&e.status<=599?e.status:500,{error:e?.status?String(e.message).slice(0,200):'Планировщик временно недоступен.'})}
 }};
}
