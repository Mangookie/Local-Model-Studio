// Bounded, on-demand semantic search over only the selected project's authorized text files.
const MAX_FILES=24,MAX_CHUNKS=48,CHUNK=850;
const fault=(status,message)=>Object.assign(new Error(message),{status});
const words=s=>String(s).toLowerCase().match(/[\p{L}\p{N}_-]{3,}/gu)||[];
const clean=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim();
function similarity(a,b){
  if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length||!a.length||a.length>4096)throw fault(502,'Некорректный результат локальной модели поиска');
  let dot=0,aa=0,bb=0;
  for(let i=0;i<a.length;i++){if(!Number.isFinite(a[i])||!Number.isFinite(b[i]))throw fault(502,'Некорректный результат локальной модели поиска');dot+=a[i]*b[i];aa+=a[i]**2;bb+=b[i]**2}
  if(!aa||!bb)return 0;return Math.max(-1,Math.min(1,dot/Math.sqrt(aa*bb)));
}
export async function runSemanticSearch({input,job,projectWorkspace,embed}){
  const signal=job?.controller?.signal;
  const query=typeof input?.query==='string'?clean(input.query):'';
  if(!query||query.length>1000||typeof input.projectId!=='string')throw fault(400,'Укажите проект и поисковый запрос до 1000 символов');
  signal?.throwIfAborted();const listing=await projectWorkspace.listProjectFiles(input.projectId);
  const files=(listing?.files||[]).filter(f=>typeof f.path==='string'),terms=words(query);
  const rank=f=>terms.reduce((s,t)=>s+(f.path.toLowerCase().includes(t)?1:0),0);
  const sorted=[...files].sort((a,b)=>rank(b)-rank(a)||a.path.localeCompare(b.path));
  let scanned=0,partialFiles=0;const chunks=[];
  for(const entry of sorted.slice(0,MAX_FILES)){
    signal?.throwIfAborted();if(chunks.length>=MAX_CHUNKS)break;
    let r;try{r=await projectWorkspace.readProject(input.projectId,entry.path)}catch(e){if(signal?.aborted)throw e;if([400,403,404,409,413,415].includes(e?.status))continue;throw e}
    const text=typeof r?.content==='string'?clean(r.content):'';
    scanned++;if(!text)continue;
    const offsets=text.length<=CHUNK?[0]:[0,Math.max(0,text.length-CHUNK)];
    if(text.length>CHUNK*2){const matched=terms.map(t=>text.toLowerCase().indexOf(t)).filter(n=>n>=0);offsets[1]=matched.length?Math.max(0,Math.min(text.length-CHUNK,matched[0]-CHUNK/3)):Math.max(0,text.length-CHUNK);partialFiles++}
    for(const pos of [...new Set(offsets.map(Math.floor))]){if(chunks.length>=MAX_CHUNKS)break;const snippet=clean(text.slice(pos,pos+CHUNK));if(snippet)chunks.push({path:entry.path,snippet})}
  }
  const scope={scanned,total:files.length,omitted:Math.max(0,files.length-scanned),chunks:chunks.length,partialFiles};
  if(!chunks.length)return {text:'Нет доступного текста для смыслового поиска.',matches:[],scope};
  signal?.throwIfAborted();const result=await embed([query,...chunks.map(c=>c.snippet)],{signal});
  signal?.throwIfAborted();const vectors=result?.embeddings;
  if(!Array.isArray(vectors)||vectors.length!==chunks.length+1)throw fault(502,'Модель не вернула ожидаемые векторы поиска');
  const matches=chunks.map((c,i)=>({...c,score:Math.round(similarity(vectors[0],vectors[i+1])*1000)/1000})).sort((a,b)=>b.score-a.score);
  const used=new Set();const best=matches.filter(m=>{if(used.has(m.path))return false;used.add(m.path);return true}).slice(0,6).map(m=>({...m,snippet:m.snippet.slice(0,650)}));
  const text='Смысловой поиск (локально): '+scanned+' из '+files.length+' файлов, '+chunks.length+' фрагментов.'+(partialFiles?' Часть длинных файлов просмотрена фрагментами: '+partialFiles+'.':'')+'\n\n'+best.map((m,i)=>(i+1)+'. '+m.path+' (сходство '+m.score+')\n'+m.snippet).join('\n\n');
  return {text,matches:best,scope};
}
