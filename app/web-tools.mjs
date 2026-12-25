import https from 'node:https';
import dns from 'node:dns/promises';
import net from 'node:net';

const MAX_QUERY=180;
const MAX_URL=2048;
const MAX_REQUEST=16*1024;
const MAX_SEARCH_BYTES=512*1024;
const MAX_PAGE_BYTES=1024*1024;
const MAX_PAGE_TEXT=22000;
const MAX_REDIRECTS=3;
const WEB_TIMEOUT=12000;
const MAX_ACTIVE=2;
const MAX_PER_MINUTE=8;
const blockedSuffix=/\.(?:localhost|local|localdomain|internal|intranet|lan|home|test|invalid|example|onion|arpa|ts\.net)$/i;
const blockedParam=/^(?:token|access[_-]?token|refresh[_-]?token|id[_-]?token|api[_-]?key|apikey|key|auth|authorization|password|passwd|secret|signature|sig|session|sessionid|session[_-]?id|jwt|code|email|x-amz-.+|x-goog-.+)$/i;
const likelySecret=/(?:\bBearer\s+[a-z0-9._~+\/=-]{16,}|\bsk-(?:proj-)?[a-z0-9_-]{20,}|\bgh[pousr]_[a-z0-9]{20,}|\bAKIA[A-Z0-9]{16}\b|\b[a-f0-9]{64}\b)/i;
const control=/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
const fault=(status,message)=>Object.assign(new Error(message),{status});

function v4Number(address) {
  if(net.isIP(address)!==4)return null;
  return address.split('.').reduce((n,part)=>(n*256+Number(part))>>>0,0);
}
function v6Number(address) {
  if(net.isIP(address)!==6||address.includes('%'))return null;
  let str=address.toLowerCase();
  if(str.includes('.')) {
    const index=str.lastIndexOf(':');
    const tail=v4Number(str.slice(index+1));
    if(tail===null)return null;
    str=str.slice(0,index+1)+(tail>>>16).toString(16)+':'+(tail&65535).toString(16);
  }
  const split=str.split('::');
  if(split.length>2)return null;
  const left=split[0]?split[0].split(':'):[];
  const right=split.length===2&&split[1]?split[1].split(':'):[];
  let groups;
  if(split.length===2)groups=[...left,...Array(8-left.length-right.length).fill('0'),...right];
  else groups=left;
  if(groups.length!==8)return null;
  return groups.reduce((n,part)=>(n<<16n)|BigInt(parseInt(part,16)),0n);
}
const v4Ranges=[
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],
  ['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],
  ['192.31.196.0',24],['192.52.193.0',24],['192.88.99.0',24],['192.168.0.0',16],
  ['192.175.48.0',24],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],
  ['224.0.0.0',4],['240.0.0.0',4]
].map(([ip,bits])=>[v4Number(ip),bits]);
// IANA IPv6 special-purpose ranges inside ordinary 2000::/3 unicast.
// All other address classes (mapped IPv4, NAT64, ULA, multicast, link-local)
// are rejected by the initial global-unicast check.
const v6Ranges=[['2001::',23],['2001:db8::',32],['2002::',16],
  ['2620:4f:8000::',48],['3fff::',20]].map(([ip,bits])=>[v6Number(ip),bits]);
function v4Prefix(value,base,bits){const shift=32-bits;return (value>>>shift)===(base>>>shift)}
function v6Prefix(value,base,bits){const shift=BigInt(128-bits);return (value>>shift)===(base>>shift)}
const globalV6=v6Number('2000::');

export function isPublicAddress(address) {
  if(typeof address!=='string')return false;
  const family=net.isIP(address);
  if(family===4){
    const value=v4Number(address);
    return !v4Ranges.some(([base,bits])=>v4Prefix(value,base,bits));
  }
  if(family===6) {
    const value=v6Number(address);
    return value!==null&&v6Prefix(value,globalV6,3)&&!v6Ranges.some(([base,bits])=>v6Prefix(value,base,bits));
  }
  return false;
}
function sameAddress(a,b){
  const fa=net.isIP(a??''),fb=net.isIP(b??'');
  if(fa!==fb||!fa)return false;
  return fa===4?v4Number(a)===v4Number(b):v6Number(a)===v6Number(b);
}

export function validatePublicUrl(value) {
  if(typeof value!=='string'||value.length>MAX_URL||value.length<1||
    /[\u0000-\u0020\u007f-\u009f\\]/u.test(value)||control.test(value))
    throw fault(400,'Некорректный адрес. Нужна публичная HTTPS-ссылка');
  let url;
  try {url=new URL(value);}catch{throw fault(400,'Некорректный HTTPS-адрес');}
  const host=url.hostname;
  if(url.protocol!=='https:'||url.port||url.username||url.password)
    throw fault(400,'Разрешены только публичные HTTPS-страницы без логина и нестандартного порта');
  const ipHost=host.startsWith('[')?host.slice(1,-1):host;
  if(net.isIP(ipHost)||!host.includes('.')||host.endsWith('.')||
     host.length>253||blockedSuffix.test(host)||host.toLowerCase()==='localhost'||
     !host.split('.').every(part=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part)))
    throw fault(403,'Локальные, служебные адреса и IP-адреса запрещены');
  for(const [key,value] of url.searchParams){
    if(blockedParam.test(key)||likelySecret.test(value))
      throw fault(400,'Ссылка содержит параметры доступа или секретные данные');
  }
  if(likelySecret.test(url.pathname))throw fault(400,'Ссылка содержит похожие на секрет данные');
  url.hash='';
  return url;
}
export function normalizeQuery(value) {
  if(typeof value!=='string'||control.test(value)||likelySecret.test(value))throw fault(400,'Введите короткий публичный запрос без личных данных и ключей');
  const query=value.trim();
  if(query.length<2||query.length>MAX_QUERY||Buffer.byteLength(query,'utf8')>MAX_QUERY*4)
    throw fault(400,'Поисковый запрос должен содержать от 2 до 180 символов');
  return query;
}

function timeLeft(deadline) {
  const ms=deadline-Date.now();
  if(ms<=0)throw fault(504,'Публичный ресурс не ответил вовремя');
  return ms;
}

function abortError(){return new DOMException('Запрос отменён','AbortError');}
function checkAbort(signal){if(signal?.aborted)throw abortError();}
async function withDeadline(promise,deadline,signal) {
  checkAbort(signal);let timer,onAbort;
  try{
    return await Promise.race([promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(fault(504,'Публичный ресурс не ответил вовремя')),timeLeft(deadline));
      onAbort=()=>reject(abortError());
      signal?.addEventListener('abort',onAbort,{once:true});
    })]);
  }finally{clearTimeout(timer);if(onAbort)signal?.removeEventListener('abort',onAbort);}
}
export async function resolvePinned(url,{lookup=dns.lookup,deadline=Date.now()+WEB_TIMEOUT,signal}={}) {
  const checked=validatePublicUrl(typeof url==='string'?url:url.href);
  let entries;
  try{entries=await withDeadline(lookup(checked.hostname,{all:true,order:'verbatim'}),deadline,signal);}
  catch(e){if(e?.status||e?.name==='AbortError')throw e;throw fault(502,'Не удалось определить публичный адрес ресурса');}
  if(!Array.isArray(entries)||!entries.length||entries.length>64)
    throw fault(502,'У ресурса нет доступного публичного адреса');
  // Disallow mixed public/private responses. Every DNS result must be safe
  // before making the first network connection.
  for(const item of entries){
    if(!item||!isPublicAddress(item.address)||net.isIP(item.address)!==item.family)
      throw fault(403,'Ресурс указывает на локальный или служебный адрес');
  }
  const selected=entries.find(x=>x.family===4)??entries[0];
  return {hostname:checked.hostname,address:selected.address,family:selected.family};
}
function contentType(headers,mode) {
  const type=String(headers['content-type']??'').split(';',1)[0].trim().toLowerCase();
  if(mode==='json'){
    if(type==='application/json'||type.endsWith('+json'))return type;
  }else if(['text/html','text/plain','application/xhtml+xml'].includes(type))return type;
  throw fault(415,'Ресурс не предоставил поддерживаемый текстовый формат');
}
function pinLookup(pinned) {
  return (hostname,options,callback)=>{
    if(typeof options==='function'){callback=options;options={};}
    if(hostname.toLowerCase()!==pinned.hostname.toLowerCase())
      return callback(new Error('Host mismatch'));
    if(options?.all)callback(null,[{address:pinned.address,family:pinned.family}]);
    else callback(null,pinned.address,pinned.family);
  };
}
function remoteStatus(status){
  if(status===429)throw fault(429,'Публичный сервис ограничил запросы. Попробуйте позже');
  if(status===404)throw fault(404,'Публичная страница не найдена');
  if(status===401||status===403)throw fault(502,'Публичный ресурс не разрешил чтение без авторизации');
  throw fault(502,'Публичный ресурс вернул ошибку');
}
const redirectCodes=new Set([301,302,303,307,308]);

// No global agent or environment proxy, credentials, cookies, client-supplied
// headers or methods. TLS validation and the URL's original host/SNI stay on.
function requestOne(url,pinned,{mode,deadline,maxBytes,signal}) {
  return new Promise((resolve,reject)=>{
    let req,settled=false,timer,onAbort;
    const directLookup=pinLookup(pinned);
    const agent=new https.Agent({keepAlive:false,lookup:directLookup,family:pinned.family,maxSockets:1});
    const finish=(error,result)=>{
      if(settled)return;
      settled=true;clearTimeout(timer);if(onAbort)signal?.removeEventListener('abort',onAbort);
      if(error)reject(error);else resolve(result);
      agent.destroy();
    };
    try{
      checkAbort(signal);onAbort=()=>{finish(abortError());req?.destroy();};signal?.addEventListener('abort',onAbort,{once:true});
      timer=setTimeout(()=>{finish(fault(504,'Публичный ресурс не ответил вовремя'));req?.destroy();},timeLeft(deadline));
      req=https.request(url,{
        method:'GET',agent,lookup:directLookup,
        family:pinned.family,autoSelectFamily:false,
        servername:pinned.hostname,rejectUnauthorized:true,maxHeaderSize:16384,
        headers:{
          'User-Agent':'LocalAIStudio-WebReader/1.0 (manual public information lookup)',
          'Accept':mode==='json'?'application/json, application/vnd.github+json':'text/html, application/xhtml+xml, text/plain;q=0.9',
          'Accept-Encoding':'identity',
          'Connection':'close'
        }
      },res=>{
        res.once('error',()=>finish(fault(502,'Соединение с публичным ресурсом прервано')));
        res.once('aborted',()=>finish(fault(502,'Публичный ресурс прервал передачу')));
        const status=res.statusCode??502;
        const headers=res.headers;
        if(redirectCodes.has(status)||status!==200){
          finish(null,{status,headers,bytes:Buffer.alloc(0),truncated:false});
          res.destroy();return;
        }
        try{contentType(headers,mode);}
        catch(error){finish(error);res.destroy();return;}
        const encoding=String(headers['content-encoding']??'identity').trim().toLowerCase();
        if(encoding!=='identity'){finish(fault(415,'Сжатый ответ ресурса не поддерживается'));res.destroy();return;}
        const declared=Number(headers['content-length']??0);
        if(mode==='json'&&declared>maxBytes){finish(fault(413,'Ответ поиска слишком большой'));res.destroy();return;}
        const chunks=[];
        let total=0;
        res.on('data',chunk=>{
          if(settled)return;
          if(total+chunk.length>maxBytes){
            if(mode==='json'){finish(fault(413,'Ответ поиска слишком большой'));res.destroy();return;}
            chunks.push(chunk.subarray(0,maxBytes-total));
            total=maxBytes;
            finish(null,{status,headers,bytes:Buffer.concat(chunks,total),truncated:true});
            res.destroy();return;
          }
          total+=chunk.length;chunks.push(chunk);
        });
        res.once('end',()=>finish(null,{status,headers,bytes:Buffer.concat(chunks,total),truncated:false}));
      });
      req.once('socket',socket=>{
        socket.once('secureConnect',()=>{
          if(!sameAddress(socket.remoteAddress,pinned.address)){
            finish(fault(403,'Подключение не совпало с проверенным публичным адресом'));
            req.destroy();
          }
        });
      });
      req.once('error',()=>finish(fault(502,'Не удалось подключиться к публичному HTTPS-ресурсу')));
      req.end();
    }catch(error){finish(error?.status||error?.name==='AbortError'?error:fault(502,'Не удалось подключиться к публичному HTTPS-ресурсу'));req?.destroy();}
  });
}
export async function fetchPublic(value,{mode='read',allowedHosts,lookup=dns.lookup,transport=requestOne,deadline=Date.now()+WEB_TIMEOUT,signal}={}) {
  if(mode!=='json'&&mode!=='read')throw fault(400,'Недопустимый формат запроса');
  let current=validatePublicUrl(value);
  const maxBytes=mode==='json'?MAX_SEARCH_BYTES:MAX_PAGE_BYTES;
  const visited=new Set();
  for(let redirects=0;redirects<=MAX_REDIRECTS;redirects++){
    checkAbort(signal);timeLeft(deadline);
    if(allowedHosts&&!allowedHosts.has(current.hostname))throw fault(403,'Перенаправление за пределы поискового сервиса запрещено');
    if(visited.has(current.href))throw fault(502,'Публичный ресурс зациклил перенаправления');
    visited.add(current.href);
    const pinned=await resolvePinned(current,{lookup,deadline,signal});
    checkAbort(signal);const response=await withDeadline(transport(current,pinned,{mode,deadline,maxBytes,signal}),deadline,signal);
    timeLeft(deadline);
    if(redirectCodes.has(response.status)){
      if(redirects===MAX_REDIRECTS)throw fault(502,'Слишком много перенаправлений');
      const location=response.headers.location;
      if(typeof location!=='string'||location.length>MAX_URL||/[\u0000-\u0020\u007f-\u009f\\]/u.test(location))
        throw fault(502,'Некорректное перенаправление публичного ресурса');
      let next;
      try{next=new URL(location,current).href;}catch{throw fault(502,'Некорректное перенаправление публичного ресурса');}
      current=validatePublicUrl(next);
      continue;
    }
    if(response.status!==200)remoteStatus(response.status);
    const type=contentType(response.headers,mode);
    if(!Buffer.isBuffer(response.bytes)||response.bytes.length>maxBytes||
       (mode==='json'&&response.truncated))throw fault(413,'Ответ публичного ресурса слишком большой');
    return {...response,type,url:current.href};
  }
  throw fault(502,'Публичный ресурс недоступен');
}
function decodeBody(response) {
  const charset=/charset\s*=\s*['"]?([a-z0-9_-]+)/i.exec(String(response.headers['content-type']??''))?.[1]??'utf-8';
  try{return new TextDecoder(charset).decode(response.bytes);}
  catch{return response.bytes.toString('utf8');}
}
function safePlain(value,max) {
  if(typeof value!=='string')return '';
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu,'')
    .replace(/\r\n?/g,'\n').replace(/[ \t\f\u00a0]+/g,' ')
    .replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim().slice(0,max);
}
const entities=Object.freeze({
  amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',
  hellip:'…',copy:'©',reg:'®',raquo:'»',laquo:'«',rsquo:'’',lsquo:'‘',
  ldquo:'“',rdquo:'”',pound:'£',euro:'€',times:'×',middot:'·'
});
function entityDecode(text){
  return text.replace(/&(#x[a-f0-9]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,15});/gi,(original,id)=>{
    if(id[0]==='#'){
      const point=id[1]?.toLowerCase()==='x'?parseInt(id.slice(2),16):parseInt(id.slice(1),10);
      return point>0&&point<=0x10ffff&&!(point>=0xd800&&point<=0xdfff)?String.fromCodePoint(point):'';
    }
    return Object.hasOwn(entities,id.toLowerCase())?entities[id.toLowerCase()]:original;
  });
}
function readTag(html,from){
  const max=Math.min(html.length,from+8192);
  let quote='';
  for(let pos=from+1;pos<max;pos++){
    const ch=html[pos];
    if(quote){if(ch===quote)quote='';continue;}
    if(ch==='"'||ch==="'"){quote=ch;continue;}
    // An unquoted nested '<' cannot begin a valid tag attribute; advance
    // rather than scanning thousands of characters for every malformed tag.
    if(ch==='<')return null;
    if(ch==='>'){
      const raw=html.slice(from+1,pos);
      const m=/^\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9:-]*)/.exec(raw);
      return {end:pos+1,name:m?.[2]?.toLowerCase()??'',close:m?.[1]==='/',self:/\/\s*$/.test(raw)};
    }
  }
  return null;
}
const rawSkip=new Set(['script','style','template','noscript','iframe','object','svg','canvas','head','nav','footer','header','aside','form','video','audio']);
const blockTags=new Set(['p','div','section','article','main','li','ul','ol','h1','h2','h3','h4','h5','h6','br','hr','pre','blockquote','tr','table','dd','dt']);
function skipClosing(html,lower,tag,start) {
  let cursor=start;
  for(;;){
    const index=lower.indexOf('</'+tag,cursor);
    if(index<0)return html.length;
    const closing=readTag(html,index);
    if(closing?.name===tag&&closing.close)return closing.end;
    cursor=index+2;
  }
}
function findTitle(html,lower){
  let cursor=0;
  while(cursor<html.length){
    const i=lower.indexOf('<',cursor);
    if(i<0)break;
    if(lower.startsWith('<!--',i)){const end=lower.indexOf('-->',i+4);cursor=end<0?html.length:end+3;continue;}
    const tag=readTag(html,i);
    if(!tag){cursor=i+1;continue;}
    if(tag.name==='title'&&!tag.close){
      const end=lower.indexOf('</title',tag.end);
      if(end>=0)return safePlain(entityDecode(html.slice(tag.end,Math.min(end,tag.end+2048))),300);
      return '';
    }
    if(!tag.close&&['script','style','template','noscript'].includes(tag.name))cursor=skipClosing(html,lower,tag.name,tag.end);
    else cursor=tag.end;
  }
  return '';
}
export function extractHtml(html,{max=MAX_PAGE_TEXT}={}) {
  const source=String(html??'').slice(0,MAX_PAGE_BYTES),lower=source.replace(/[A-Z]/g,c=>c.toLowerCase());
  const title=findTitle(source,lower);
  let all='',focused='',focusDepth=0,allOverflow=false,focusOverflow=false;
  // Bound memory independently of input, and keep enough separation for
  // paragraph-oriented readable extraction. Text is never evaluated.
  const reserve=max+2048;
  function append(text){
    if(!text)return;
    const decoded=entityDecode(text);
    if(all.length<reserve)all+=decoded.slice(0,reserve-all.length);
    if(all.length>=reserve)allOverflow=true;
    if(focusDepth){
      if(focused.length<reserve)focused+=decoded.slice(0,reserve-focused.length);
      if(focused.length>=reserve)focusOverflow=true;
    }
  }
  let pos=0;
  while(pos<source.length){
    const i=source.indexOf('<',pos);
    if(i<0){append(source.slice(pos));break;}
    append(source.slice(pos,i));
    if(lower.startsWith('<!--',i)){
      const end=lower.indexOf('-->',i+4);pos=end<0?source.length:end+3;continue;
    }
    const tag=readTag(source,i);
    if(!tag){append('<');pos=i+1;continue;}
    pos=tag.end;
    if(!tag.name)continue;
    if(tag.name==='title'||rawSkip.has(tag.name)){
      if(!tag.close&&(!tag.self||['script','style','template'].includes(tag.name)))pos=skipClosing(source,lower,tag.name,pos);
      continue;
    }
    if(tag.name==='main'||tag.name==='article'){
      if(!tag.close&&!tag.self)focusDepth++;
      else if(tag.close)focusDepth=Math.max(0,focusDepth-1);
    }
    if(blockTags.has(tag.name))append('\n');
    else if(tag.name==='td'||tag.name==='th')append(' ');
  }
  const usefulFocus=safePlain(focused,reserve);
  const useFocus=usefulFocus.length>=150||(!all.trim()&&usefulFocus.length>0);
  const full=useFocus?usefulFocus:safePlain(all,reserve);
  return {title,text:full.slice(0,max),truncated:full.length>max||(useFocus?focusOverflow:allOverflow)||String(html??'').length>source.length};
}
export function sanitizeResultSnippet(value,max=480) {
  if(typeof value!=='string')return '';
  return safePlain(extractHtml(value.slice(0,8192),{max:Math.max(512,max)}).text,max).replace(/\n+/g,' ');
}

const hooks=Object.freeze([
  {id:'guidance',label:'Общие правила',description:'Передача согласованной инструкции в контекст модели, без выполнения команд.',status:'manual'},
  {id:'project-context',label:'Контекст проекта',description:'Только явно выбранный пользователем контекст.',status:'manual'},
  {id:'protected-files',label:'Защищённые файлы',description:'Две выделенные папки обмена, без доступа к остальной файловой системе.',status:'available'},
  {id:'web-search',label:'Публичный поиск',description:'Запрос пользователя к Wikipedia или GitHub; без аккаунтов и ключей.',status:'available'},
  {id:'web-read',label:'Чтение страницы',description:'Извлечение текста из выбранной публичной HTTPS-страницы; без скриптов и cookies.',status:'available'}
]);
const providers=Object.freeze([
  {id:'wikipedia',label:'Wikipedia',description:'Энциклопедические статьи; русский или английский язык по запросу.'},
  {id:'github',label:'GitHub',description:'Публичные репозитории и их описания; не поиск по всему интернету.'}
]);
function wikiResults(data,host,language){
  if(data?.error||!Array.isArray(data?.query?.search))throw fault(502,'Wikipedia не предоставила результат поиска');
  return data.query.search.slice(0,7).map(item=>{
    if(typeof item?.title!=='string'||!item.title.trim())return null;
    const title=sanitizeResultSnippet(item.title,250);
    const url=new URL('/wiki/'+encodeURIComponent(item.title.replace(/ /g,'_')), 'https://'+host).href;
    return {title,url,snippet:sanitizeResultSnippet(item.snippet),source:'Wikipedia ('+language.toUpperCase()+')'};
  }).filter(Boolean);
}
function githubResults(data){
  if(!Array.isArray(data?.items))throw fault(502,'GitHub не предоставил результат поиска');
  return data.items.slice(0,7).map(item=>{
    if(item?.private!==false||typeof item.full_name!=='string'||
       !/^[a-z0-9_.-]{1,100}\/[a-z0-9_.-]{1,150}$/i.test(item.full_name)||
       item.full_name.split('/').some(x=>x==='.'||x==='..'))return null;
    const url='https://github.com/'+item.full_name.split('/').map(encodeURIComponent).join('/');
    const date=typeof item.updated_at==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(item.updated_at)?' · обновлено '+item.updated_at.slice(0,10):'';
    return {title:item.full_name,url,snippet:safePlain(sanitizeResultSnippet(item.description)+date,480),source:'GitHub'};
  }).filter(Boolean);
}
async function publicSearch(query,provider,fetcher,signal){
  let url,host,language,parse;
  if(provider==='wikipedia'){
    language=/[а-яё]/i.test(query)?'ru':'en'; host=language+'.wikipedia.org';
    url=new URL('https://'+host+'/w/api.php');
    url.search=new URLSearchParams({action:'query',list:'search',srsearch:query,srnamespace:'0',srlimit:'7',srprop:'snippet',format:'json',formatversion:'2'});
    parse=data=>wikiResults(data,host,language);
  }else if(provider==='github'){
    host='api.github.com';
    url=new URL('https://'+host+'/search/repositories');
    url.search=new URLSearchParams({q:query,per_page:'7',page:'1'});
    parse=githubResults;
  }else throw fault(400,'Неизвестный источник поиска');
  const result=await fetcher(url.href,{mode:'json',allowedHosts:new Set([host]),signal});
  try{return {provider,results:parse(JSON.parse(decodeBody(result)))};}
  catch(e){if(e?.status)throw e;throw fault(502,'Поисковый сервис вернул неверный формат данных');}
}
async function publicRead(url,fetcher,signal){
  const response=await fetcher(url,{mode:'read',signal});
  const raw=decodeBody(response);
  let result;
  if(response.type==='text/plain'){
    const plain=safePlain(raw,MAX_PAGE_TEXT+1);
    result={title:'',text:plain.slice(0,MAX_PAGE_TEXT),truncated:plain.length>MAX_PAGE_TEXT};
  }else result=extractHtml(raw);
  if(!result.text)throw fault(422,'На публичной странице не найден читаемый текст. Возможно, ресурс требует JavaScript');
  return {title:result.title||new URL(response.url).hostname,url:response.url,text:result.text,truncated:!!response.truncated||result.truncated};
}


export function createWebTools({json,body,fetcher=fetchPublic}) {
  let active=0, recent=[];
  const limited=async(work,signal)=>{
    checkAbort(signal);
    if(active>=MAX_ACTIVE)throw fault(429,'Слишком много одновременных веб-запросов');
    const now=Date.now();
    recent=recent.filter(t=>now-t<60000);
    if(recent.length>=MAX_PER_MINUTE)throw Object.assign(fault(429,'Слишком много веб-запросов. Попробуйте позже'),{retryAfter:Math.ceil((recent[0]+60000-now)/1000)});
    recent.push(now);active++;
    try{const result=await work();checkAbort(signal);return result;}
    finally{active--;}
  };
  const search=(query,provider='wikipedia',{signal}={})=>{
    const checked=normalizeQuery(query);
    if(!providers.some(p=>p.id===provider))throw fault(400,'Неизвестный источник поиска');
    return limited(()=>publicSearch(checked,provider,fetcher,signal),signal);
  };
  const read=(url,{signal}={})=>{
    const selected=validatePublicUrl(url).href;
    return limited(()=>publicRead(selected,fetcher,signal),signal);
  };
  const handle=async(req,res,url)=>{
    if(req.method==='GET'&&url.pathname==='/v1/hooks')
      return json(res,200,{hooks,providers,web:{requiresExplicitRequest:true,maxQuery:MAX_QUERY,maxText:MAX_PAGE_TEXT}});
    if(req.method!=='POST'||!['/v1/hooks/search','/v1/hooks/read'].includes(url.pathname))
      return json(res,404,{error:'Маршрут не найден'});
    if(Number(req.headers?.['content-length']??0)>MAX_REQUEST)throw fault(413,'Запрос веб-инструмента слишком большой');
    const input=await body(req,MAX_REQUEST);
    if(!input||typeof input!=='object'||Array.isArray(input))throw fault(400,'Ожидается объект JSON');
    const isSearch=url.pathname.endsWith('/search');
    // No context, secrets, cookies, headers or arbitrary search destinations accepted.
    const fields=isSearch?['query','provider']:['url'];
    if(Object.keys(input).some(k=>!fields.includes(k)))throw fault(400,'Переданы лишние параметры веб-инструмента');
    try{return json(res,200,isSearch?await search(input.query,input.provider??'wikipedia'):await read(input.url));}
    catch(error){if(error?.retryAfter)res.setHeader('Retry-After',error.retryAfter);throw error;}
  };
  return {handle,search,read};
}
