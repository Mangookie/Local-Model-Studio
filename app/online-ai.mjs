// Online models: fixed official endpoints, short-lived memory-only credentials.
// This interface never uploads workspace files; the browser supplies explicitly approved text.
import crypto from 'node:crypto';
import {readProviderStream} from './online-stream.mjs';

const providers=Object.freeze({
  openrouter:{id:'openrouter',name:'OpenRouter',endpoint:'https://openrouter.ai/api/v1/chat/completions',keyUrl:'https://openrouter.ai/settings/keys',docs:'https://openrouter.ai/collections/free-models',cost:'free',note:'Только :free и openrouter/free, с нулевым ценовым пределом. Лимиты и доступность меняются.'},
  groq:{id:'groq',name:'Groq',endpoint:'https://api.groq.com/openai/v1/chat/completions',keyUrl:'https://console.groq.com/keys',docs:'https://console.groq.com/docs/rate-limits',cost:'conditional',note:'Бесплатная квота и платный тариф зависят от аккаунта. Studio не может проверить ваш тариф.'},
  gemini:{id:'gemini',name:'Gemini API',endpoint:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',keyUrl:'https://aistudio.google.com/apikey',docs:'https://aistudio.google.com/docs/pricing',cost:'conditional',note:'Некоторые модели и аккаунты имеют бесплатный уровень. На платном уровне запросы могут тарифицироваться. Бесплатный уровень может использовать данные для улучшения сервиса.'}
});
const defaultModels=Object.freeze([
  {provider:'openrouter',id:'openrouter/free',name:'Автовыбор бесплатной модели',free:true,context:null},
  {provider:'groq',id:'openai/gpt-oss-20b',name:'GPT-OSS 20B · Groq',free:false,context:null},
  {provider:'groq',id:'openai/gpt-oss-120b',name:'GPT-OSS 120B · Groq',free:false,context:null},
  {provider:'gemini',id:'gemini-3.1-flash-lite',name:'Gemini 3.1 Flash-Lite',free:false,context:null},
  {provider:'gemini',id:'gemini-helium',name:'Gemini Helium',free:false,context:null}
]);
const services=Object.freeze([
  {id:'chatgpt',name:'ChatGPT',mark:'GPT',url:'https://chatgpt.com/',docs:'https://help.openai.com/en/articles/9275245-chatgpt-free-tier-faq',tag:'Веб · Free',note:'Обычный чат и файлы; действуют ограничения аккаунта. Веб-подписка не является API-кредитом.'},
  {id:'codex',name:'Codex',mark:'CX',url:'https://chatgpt.com/codex',docs:'https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits',tag:'Веб · код',note:'Кодирование и проекты в вашем аккаунте. Возможности и квота зависят от тарифа.'},
  {id:'claude',name:'Claude',mark:'CL',url:'https://claude.ai/',docs:'https://claude.com/pricing',tag:'Веб · Free',note:'Базовый веб-доступ ограничен квотой. Отдельный Claude API не имеет бесплатного уровня.'},
  {id:'gemini-web',name:'Gemini',mark:'GE',url:'https://gemini.google.com/',docs:'https://aistudio.google.com/docs/pricing',tag:'Веб · аккаунт',note:'Открывает официальный сервис Google, возможности зависят от аккаунта.'},
  {id:'groq-web',name:'Groq',mark:'GR',url:'https://console.groq.com/playground',docs:'https://console.groq.com/docs/rate-limits',tag:'Веб · квота',note:'Быстрые открытые модели, доступ по правилам сервиса.'},
  {id:'openrouter-web',name:'OpenRouter',mark:'OR',url:'https://openrouter.ai/chat',docs:'https://openrouter.ai/collections/free-models',tag:'Веб · Free',note:'Каталог моделей и чат, в том числе бесплатные варианты.'}
]);
const MODEL=/^[A-Za-z0-9][A-Za-z0-9._/-]{0,150}(?::free)?$/;
const HANDLE=/^[a-f0-9]{64}$/;
const TTL=2*60*60*1000;
const fail=(status,message)=>Object.assign(new Error(message),{status});
const own=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const tokenCount=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const modelValid=id=>typeof id==='string'&&MODEL.test(id)&&!id.includes('..')&&!id.includes('//')&&!id.endsWith('/');
const text=(v,max)=>typeof v==='string'?v.slice(0,max):'';
const freeModel=id=>id==='openrouter/free'||(modelValid(id)&&id.endsWith(':free'));
const isZero=x=>typeof x==='string'&&x.trim()!==''&&Number(x)===0||typeof x==='number'&&x===0;
const providerPublic=Object.values(providers).map(({endpoint,...p})=>p);

export function normalizeFreeModels(payload){
  if(!own(payload)||!Array.isArray(payload.data))throw fail(502,'Каталог вернул неподдерживаемый формат.');
  const result=[],seen=new Set();
  for(const m of payload.data.slice(0,5000)){
    if(!own(m)||!freeModel(m.id)||m.id==='openrouter/free'||seen.has(m.id))continue;
    const p=m.pricing;
    if(!own(p)||!isZero(p.prompt)||!isZero(p.completion)||Object.entries(p).some(([k,v])=>v!==null&&v!==undefined&&!isZero(v)))continue;
    const a=m.architecture;
    if(!own(a)||!Array.isArray(a.input_modalities)||!a.input_modalities.includes('text')||!Array.isArray(a.output_modalities)||!a.output_modalities.includes('text'))continue;
    const label=text(m.name,140)||m.id;
    seen.add(m.id);result.push({provider:'openrouter',id:m.id,name:label,free:true,context:tokenCount(m.context_length)});
    if(result.length>=150)break;
  }
  return result.sort((a,b)=>a.name.localeCompare(b.name));
}
function validInput(input,session){
  if(!own(input)||Object.keys(input).some(k=>!['session','provider','model','messages','consent','billingConsent','maxOutput'].includes(k)))throw fail(400,'Некорректный запрос.');
  if(input.provider!==session.provider||input.consent!==true)throw fail(400,'Подтвердите передачу текста выбранному провайдеру.');
  if(!modelValid(input.model))throw fail(400,'Некорректный идентификатор модели.');
  if(input.provider==='openrouter'&&!freeModel(input.model))throw fail(400,'Разрешены только бесплатные модели OpenRouter и openrouter/free.');
  if(input.provider!=='openrouter'&&input.billingConsent!==true)throw fail(400,'Подтвердите возможное списание средств для этого запроса.');
  if(input.provider==='gemini'&&!/^gemini-[A-Za-z0-9._-]+$/.test(input.model))throw fail(400,'Укажите точный ID Gemini.');
  if(!Array.isArray(input.messages)||input.messages.length<1||input.messages.length>15)throw fail(400,'Укажите от 1 до 15 сообщений.');
  let count=0;
  const messages=input.messages.map(m=>{
    if(!own(m)||Object.keys(m).some(k=>!['role','content'].includes(k))||!['user','assistant','system'].includes(m.role)||typeof m.content!=='string'||!m.content.trim()||m.content.length>60_000)throw fail(400,'Сообщение должно содержать только текст.');
    count+=m.content.length;return {role:m.role,content:m.content};
  });
  if(count>90_000||messages.at(-1).role!=='user')throw fail(400,'Последнее сообщение должно быть запросом; общий предел — 90 000 символов.');
  const maxOutput=input.maxOutput??2048;
  if(!Number.isSafeInteger(maxOutput)||maxOutput<128||maxOutput>4096)throw fail(400,'Предел ответа: 128–4096 токенов.');
  return {model:input.model,messages,maxOutput};
}
async function boundedJSON(response,max){
  const n=Number(response.headers?.get?.('content-length')||0);if(n>max)throw fail(502,'Ответ провайдера слишком большой.');
  if(!response.body?.getReader){
    const t=await response.text();if(Buffer.byteLength(t)>max)throw fail(502,'Ответ провайдера слишком большой.');return JSON.parse(t);
  }
  const reader=response.body.getReader(),chunks=[];let total=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){await reader.cancel();throw fail(502,'Ответ провайдера слишком большой.')}chunks.push(Buffer.from(value))}
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }finally{reader.releaseLock()}
}
function providerError(status){
  if(status===401||status===403)return fail(409,'Ключ или доступ к модели отклонён. Проверьте аккаунт и квоту у провайдера.');
  if(status===402)return fail(409,'Провайдер запросил оплату. Studio не переключился на платную модель.');
  if(status===404)return fail(404,'Модель не найдена или больше недоступна.');
  if(status===429)return fail(429,'Лимит запросов или загрузка провайдера. Попробуйте позже; автоматического повтора нет.');
  return fail(502,'Провайдер отклонил запрос. Проверьте доступность и выбранную модель.');
}
export function createOnlineAI({json,body,fetcher=globalThis.fetch,now=Date.now}){
  const sessions=new Map();let catalog=[],catalogAt=0,refreshing=null,active=0;
  const cleanup=()=>{for(const [id,s] of sessions)if(s.expiresAt<=now()&&!s.busy)sessions.delete(id)};
  const sweep=setInterval(cleanup,60_000);sweep.unref?.();
  function findSession(handle){cleanup();if(typeof handle!=='string'||!HANDLE.test(handle))throw fail(401,'Подключите API-ключ в этом сеансе.');const s=sessions.get(handle);if(!s||s.expiresAt<=now())throw fail(401,'Сеанс ключа истёк. Подключите ключ снова.');return s}
  function view(){return {providers:providerPublic,services,models:[...defaultModels,...catalog],catalogAt:catalogAt||null,freeLimit:'OpenRouter: :free обычно 20 запросов в минуту, 50 в день без покупки кредитов. Возможны меньшие квоты и недоступность.'}}
  async function refresh(){
    if(catalogAt&&now()-catalogAt<30_000)return view();
    if(refreshing)return refreshing;
    refreshing=(async()=>{
      try{
        const r=await fetcher('https://openrouter.ai/api/v1/models',{method:'GET',headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(18_000)});
        if(!r.ok)throw providerError(r.status);
        catalog=normalizeFreeModels(await boundedJSON(r,10*1024*1024));catalogAt=now();return view();
      }catch(e){if(e?.status)throw e;throw fail(502,'Не удалось обновить публичный каталог OpenRouter. Проверьте сеть.')}
    })().finally(()=>{refreshing=null});
    return refreshing;
  }
  async function complete(input,stream=null){
    if(!own(input))throw fail(400,'Некорректный запрос.');
    stream?.signal.throwIfAborted();const s=findSession(input.session),v=validInput(input,s);
    if(active>=3||s.busy)throw fail(429,'Дождитесь окончания предыдущего онлайн-запроса.');
    if(s.lastAt!==null&&now()-s.lastAt<1200)throw fail(429,'Подождите немного перед новым запросом.');
    s.busy=true;s.lastAt=now();active++;
    const started=now();
    try{
      const payload={model:v.model,messages:v.messages,max_tokens:v.maxOutput,stream:!!stream};
      if(s.provider==='openrouter')payload.provider={max_price:{prompt:0,completion:0,request:0,image:0},allow_fallbacks:false,data_collection:'deny'};
      if(s.provider==='groq'){delete payload.max_tokens;payload.max_completion_tokens=v.maxOutput}
      const r=await fetcher(providers[s.provider].endpoint,{method:'POST',headers:{Authorization:'Bearer '+s.key,'Content-Type':'application/json',Accept:stream?'text/event-stream':'application/json'},body:JSON.stringify(payload),redirect:'error',signal:stream?AbortSignal.any([stream.signal,AbortSignal.timeout(90_000)]):AbortSignal.timeout(90_000)});
      if(!r.ok)throw providerError(r.status);
      const checkCost=usage=>{const raw=usage?.cost,n=typeof raw==='number'||typeof raw==='string'&&raw.trim()!==''?Number(raw):NaN,cost=Number.isFinite(n)&&n>=0?n:null;if(s.provider==='openrouter'&&cost!==null&&cost>0){sessions.delete(input.session);throw fail(502,'Провайдер сообщил ненулевую стоимость вопреки ограничению. Сеанс отключён; проверьте биллинг.')}return cost;};
      const upstreamStream=!!stream&&/text\/event-stream/i.test(r.headers?.get?.('content-type')||'');
      const data=upstreamStream?await readProviderStream(r,{model:v.model,signal:stream.signal,onDelta:(text,model)=>stream.emit({type:'delta',text,model}),onUsage:checkCost}):await boundedJSON(r,2*1024*1024);
      const answer=upstreamStream?data.text:data?.choices?.[0]?.message?.content;
      if(typeof answer!=='string'||!answer.trim())throw fail(502,'Провайдер не вернул текстовый ответ. Повторите вручную или смените модель.');
      const cost=checkCost(data.usage);
      return {text:answer.slice(0,100_000),model:typeof data.model==='string'?data.model.slice(0,180):v.model,provider:s.provider,elapsedMs:Math.max(0,now()-started),usage:{inputTokens:tokenCount(data.usage?.prompt_tokens),outputTokens:tokenCount(data.usage?.completion_tokens),costUSD:cost},billing:s.provider==='openrouter'?'free-only':'account-dependent',...((upstreamStream?data.finishReason:data?.choices?.[0]?.finish_reason)==='length'?{finishReason:'length'}:{})};
    }catch(e){if(e?.status)throw e;throw fail(502,'Онлайн-провайдер не ответил или превысил время ожидания. Повтор не выполнялся.')}
    finally{s.busy=false;active--;cleanup()}
  }
  return {close(){clearInterval(sweep);sessions.clear()},handle:async(req,res,url)=>{
    try{
      if(req.method==='GET'&&url.pathname==='/v1/online/catalog')return json(res,200,view());
      if(req.method==='POST'&&url.pathname==='/v1/online/catalog/refresh'){const input=await body(req,1024);if(!own(input)||Object.keys(input).length)throw fail(400,'Укажите пустой объект.');return json(res,200,await refresh())}
      if(req.method==='POST'&&url.pathname==='/v1/online/session'){
        const input=await body(req,4096);cleanup();
        if(!own(input)||!Object.hasOwn(providers,input.provider)||typeof input.key!=='string'||!/^[\x21-\x7e]{8,512}$/.test(input.key)||Object.keys(input).some(k=>!['provider','key'].includes(k)))throw fail(400,'Введите действительный API-ключ выбранного провайдера.');
        if(sessions.size>=12)throw fail(429,'Слишком много подключённых сеансов. Отключите старые ключи либо дождитесь истечения срока.');
        const handle=crypto.randomBytes(32).toString('hex'),expiresAt=now()+TTL;sessions.set(handle,{provider:input.provider,key:input.key,expiresAt,busy:false,lastAt:null});input.key='';
        return json(res,201,{session:handle,provider:input.provider,expiresAt});
      }
      if(req.method==='POST'&&url.pathname==='/v1/online/disconnect'){const input=await body(req,4096);if(own(input)&&typeof input.session==='string'&&HANDLE.test(input.session))sessions.delete(input.session);return json(res,200,{ok:true})}
      if(req.method==='POST'&&url.pathname==='/v1/online/completions'){
        const input=await body(req,512*1024);if(!String(req.headers?.accept||'').includes('application/x-ndjson'))return json(res,200,await complete(input));
        if(req.aborted||res.destroyed)return;const controller=new AbortController(),onClose=()=>{if(!res.writableEnded)controller.abort()};
        const emit=event=>{controller.signal.throwIfAborted();if(res.destroyed)throw new DOMException('Client disconnected','AbortError');if(!res.headersSent)res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store','X-Accel-Buffering':'no'});res.write(JSON.stringify(event)+'\n');};
        res.once('close',onClose);
        try{const result=await complete(input,{signal:controller.signal,emit});emit({type:'done',result});res.end();}
        catch(e){if(controller.signal.aborted||res.destroyed)return;if(!res.headersSent)throw e;emit({type:'error',status:Number.isInteger(e?.status)?e.status:502,error:e?.status?String(e.message).slice(0,250):'Поток ответа прервался. Повтор не выполнялся.'});res.end();}
        finally{res.off('close',onClose)}return;
      }
      return json(res,404,{error:'Онлайн-маршрут не найден.'});
    }catch(e){return json(res,Number.isInteger(e?.status)&&e.status>=400&&e.status<=599?e.status:500,{error:e?.status?String(e.message).slice(0,250):'Ошибка онлайн-сервиса.'})}
  }};
}
