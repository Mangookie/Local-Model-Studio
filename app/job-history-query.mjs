// History pages contain metadata only, never full answers. Cursor is a stable created/id pair.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const scopes=new Set(['home','image','upscale','speech','ocr','transcription','video','interpolate','agent','workflow','semantic']);
const kinds=new Set([...scopes].filter(x=>x!=='home').concat('chat'));
const states=new Set(['active','done','error','cancelled']);
const labels={workflow:'Аналитика',agent:'Агент',chat:'Чат и код',image:'Изображения',upscale:'Улучшение фото',speech:'Озвучка',ocr:'Текст с фото',transcription:'Распознавание речи',video:'Видео',interpolate:'Плавность видео',semantic:'Поиск'};
const bad=message=>Object.assign(Error(message),{status:400});
export function parseJobQuery(params){
  const requestId=params.get('requestId'),scope=params.get('scope'),rawLimit=params.get('limit'),cursor=params.get('cursor'),kind=params.get('kind'),state=params.get('state'),q=(params.get('q')||'').trim().toLowerCase();
  if(kind!==null&&!kinds.has(kind)||state!==null&&!states.has(state)||q.length>120)throw bad('Некорректный фильтр истории');
  if(requestId!==null&&!uuid.test(requestId))throw bad('Некорректный идентификатор запроса');
  if(scope!==null&&!scopes.has(scope))throw bad('Неизвестный раздел истории');
  const paged=rawLimit!==null||cursor!==null;
  const limit=rawLimit===null?(paged?50:100):Number(rawLimit);
  if(!Number.isSafeInteger(limit)||limit<1||limit>(paged?99:100))throw bad('Размер страницы должен быть от 1 до 99');
  let before=null;if(cursor!==null){const m=/^(\d{1,16}):([a-f0-9-]{36})$/.exec(cursor);const created=m?Number(m[1]):NaN;if(!m||!uuid.test(m[2])||!Number.isSafeInteger(created))throw bad('Некорректная страница истории');before={created,id:m[2]}}
  return {requestId,scope,before,limit,paged,kind,state,q};
}
export function historyScopeMatch(row,scope){
  if(!scope)return true;if(row.request?.historyScope==='chat')return false;
  if(scope==='home')return row.request?.source==='assistant'||(!row.request?.historyScope&&!!row.selection);
  return row.kind===scope;
}
export const historyCompare=(a,b)=>(b.created||0)-(a.created||0)||(a.id<b.id?1:a.id>b.id?-1:0);
export function historyMatch(row,{scope,requestId,before,kind,state,q}){return historyScopeMatch(row,scope)&&(!kind||row.kind===kind)&&(!state||(state==='active'?['queued','running','cancelling'].includes(row.state):row.state===state))&&(!q||[row.id,row.model,row.selection?.label,row.request?.prompt,row.kind,labels[row.kind]].join(' ').toLowerCase().includes(q))&&(!requestId||row.request?.clientRequestId===requestId)&&(!before||(row.created||0)<before.created||(row.created||0)===before.created&&row.id<before.id)}
export async function collectJobHistory({query,current,archive,past}){
 const live=new Map(current.map(r=>[r.id,r]));const matches=r=>historyMatch(r,query);const take=query.limit+(query.paged?1:0);
 if(query.requestId){const exact=current.filter(matches).sort(historyCompare);if(exact.length&&!query.paged)return exact.slice(0,query.limit)}
 let archived;try{archived=await archive.list({scope:query.scope,requestId:query.requestId,before:query.before,limit:take,excludeIds:new Set(live.keys()),match:matches})}catch{throw Object.assign(Error('Защищённый архив истории временно недоступен. Записи не удалены.'),{status:503})}
 const full=new Map(archived.map(r=>[r.id,r]));for(const r of current)if(matches(r))full.set(r.id,r);
 if(!query.requestId)for(const r of await past())if(matches(r)&&!live.has(r.id)&&!full.has(r.id))full.set(r.id,r);
 const rows=[...full.values()].sort(historyCompare).slice(0,take);if(!query.paged)return rows.slice(0,query.limit);
 const page=rows.slice(0,query.limit),last=page.at(-1);return {rows:page,nextCursor:rows.length>query.limit&&last?String(last.created||0)+':'+last.id:null};
}
