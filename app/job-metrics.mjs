const count=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const duration=x=>Number.isFinite(x)&&x>=0?x:null;
const elapsed=(from,to)=>Number.isFinite(from)&&Number.isFinite(to)?Math.max(0,to-from):null;
const engineFields=['engineLoadMs','promptEvalMs','engineTotalMs','cachedInputTokens'];
const workerFields=['importMs','torchImportMs','audioImportMs','threadInitMs','modelLoadMs','decodeMs','inferenceMs','writeMs','totalMs'];
export function normalizeWorkerTimings(value){if(!value||typeof value!=='object')return null;const out={};for(const k of workerFields)if(duration(value[k])!==null&&value[k]<=1200000)out[k]=value[k];return Object.keys(out).length?out:null}
function optionalEngine(value){const out={};for(const k of engineFields){const n=k==='cachedInputTokens'?count(value?.[k]):duration(value?.[k]);if(n!==null)out[k]=n}return out}
export function modelUsage(result){
  const ns=n=>duration(n)===null?undefined:n/1e6;return {inputTokens:count(result?.prompt_eval_count),outputTokens:count(result?.eval_count),generationMs:duration(result?.eval_duration)===null?null:result.eval_duration/1e6,...optionalEngine({engineLoadMs:ns(result?.load_duration),promptEvalMs:ns(result?.prompt_eval_duration),engineTotalMs:ns(result?.total_duration),cachedInputTokens:result?.prompt_eval_cached_count})};
}
export function normalizeUsage(value){
  if(!value||typeof value!=='object')return null;
  return {inputTokens:count(value.inputTokens),outputTokens:count(value.outputTokens),generationMs:duration(value.generationMs),partial:value.partial===true,...optionalEngine(value)};
}
export function sumUsage(values){
  const usages=values.map(normalizeUsage);
  if(!usages.length)return null;
  const sum=key=>{const numbers=usages.map(v=>v?.[key]).filter(v=>v!==null&&v!==undefined);return numbers.length?numbers.reduce((a,b)=>a+b,0):null;};
  const optional=Object.fromEntries(engineFields.filter(k=>usages.every(v=>Number.isFinite(v?.[k]))).map(k=>[k,sum(k)]));return {inputTokens:sum('inputTokens'),outputTokens:sum('outputTokens'),generationMs:sum('generationMs'),...optional,partial:usages.some(v=>!v||v.partial||v.inputTokens===null||v.outputTokens===null||v.generationMs===null)};
}
export function withRates(value,wallMs=null){
  const usage=normalizeUsage(value);if(!usage)return null;
  const {inputTokens,outputTokens,generationMs,partial}=usage;
  return {...usage,outputTokensPerMinute:!partial&&outputTokens!==null&&generationMs>0?outputTokens*60000/generationMs:null,wallTokensPerMinute:!partial&&outputTokens!==null&&wallMs>0?outputTokens*60000/wallMs:null};
}
export async function trackStage(job,{id,kind,model,tokenExpected=false},action){
  const stages=job.metricStages??(job.metricStages=[]);
  const stage={id,kind,model,tokenExpected,started:Date.now(),state:'running'};stages.push(stage);
  try{
    const result=await action();
    stage.usage=normalizeUsage(result?.usage);stage.workerTimings=normalizeWorkerTimings(result?.timings);
    stage.state='done';
    return result;
  }catch(error){stage.state=error?.name==='AbortError'?'cancelled':'error';throw error;}
  finally{stage.finished=Date.now();}
}
function coveredStageTime(stages,start,end){
  const intervals=stages.filter(s=>Number.isFinite(s.started)).map(s=>[Math.max(start,s.started),Math.min(end,s.finished??end)]).filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0]);
  let covered=0,from=null,to=null;
  for(const [a,b] of intervals){if(from===null){from=a;to=b}else if(a<=to)to=Math.max(to,b);else{covered+=to-from;from=a;to=b}}
  return covered+(from===null?0:to-from);
}
export function jobMetrics(job,now=Date.now()){
  const queuedMs=elapsed(job.created,job.started??job.finished??now);
  const executionMs=job.started===undefined?null:elapsed(job.started,job.workFinished??job.finished??now);
  const cleanupMs=job.workFinished===undefined?null:elapsed(job.workFinished,job.finished??now);
  const preparationMs=job.handlerStarted===undefined?null:elapsed(job.started,job.handlerStarted),handlerMs=job.handlerStarted===undefined?null:elapsed(job.handlerStarted,job.workFinished??job.finished??now);
  const stages=(job.metricStages??[]).map(s=>{
    const wallMs=elapsed(s.started,s.finished??now);
    return {id:s.id,kind:s.kind,model:s.model,state:s.state,wallMs,usage:withRates(s.usage,wallMs),...(s.workerTimings?{workerTimings:s.workerTimings}:{})};
  });
  const stageGapMs=handlerMs!==null&&stages.length?Math.max(0,handlerMs-coveredStageTime(job.metricStages,job.handlerStarted,job.workFinished??job.finished??now)):null;
  const expected=(job.metricStages??[]).filter(s=>s.tokenExpected);
  const usage=expected.length?sumUsage(expected.map(s=>s.usage)):normalizeUsage(job.result?.usage);
  return {queuedMs,executionMs,cleanupMs,...(preparationMs!==null?{preparationMs,handlerMs}:{}),...(stageGapMs!==null?{stageGapMs}:{}),totalMs:elapsed(job.created,job.finished??now),usage:withRates(usage,executionMs),...(normalizeWorkerTimings(job.result?.timings)?{workerTimings:normalizeWorkerTimings(job.result.timings)}:{}),stages};
}

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
const HISTORY_LIMIT=100;
const HISTORY_MAX=2*1024*1024;
const JOB_KINDS=new Set(['chat','agent','workflow','semantic','ocr','image','upscale','video','interpolate','speech','transcription']);
const DONE=new Set(['done','error','cancelled']);
const STAGE_KINDS=new Set(['vision','ocr','planner','synthesis','review','chat','code','image','speech','video','upscale','translation','media-startup']);
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const pathEqual=(a,b)=>process.platform==='win32'?path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase():path.resolve(a)===path.resolve(b);
export function createMetricsHistory(directory,modelIds=[]){
  const root=path.resolve(directory),file=path.join(root,'job-history.json'),allowed=new Set(modelIds);
  const model=id=>allowed.has(id)?id:null;
  const time=x=>Number.isSafeInteger(x)&&x>=0?x:null;
  function cleanMetrics(m){
    const stages=(Array.isArray(m?.stages)?m.stages:[]).slice(0,24).filter(s=>s&&/^(?:vision|ocr|planner|compound-plan|synthesis|review(?:-2)?|step-(?:[1-9]|1[0-2])|translation-(?:[1-9]|1\d|2[0-4])|media-startup-[1-3])$/.test(s.id)&&STAGE_KINDS.has(s.kind)).map(s=>({id:s.id,kind:s.kind,model:model(s.model),state:DONE.has(s.state)?s.state:'unknown',wallMs:duration(s.wallMs),usage:withRates(s.usage,duration(s.wallMs)),...(normalizeWorkerTimings(s.workerTimings)?{workerTimings:normalizeWorkerTimings(s.workerTimings)}:{})}));
    const executionMs=duration(m?.executionMs);
    return {queuedMs:duration(m?.queuedMs),executionMs,cleanupMs:duration(m?.cleanupMs),...Object.fromEntries(['preparationMs','handlerMs','stageGapMs'].filter(k=>duration(m?.[k])!==null).map(k=>[k,m[k]])),totalMs:duration(m?.totalMs),usage:withRates(m?.usage,executionMs),...(normalizeWorkerTimings(m?.workerTimings)?{workerTimings:normalizeWorkerTimings(m.workerTimings)}:{}),stages};
  }
  function clean(row){
    if(!row||!UUID.test(row.id)||!JOB_KINDS.has(row.kind)||!DONE.has(row.state)||time(row.created)===null||time(row.finished)===null)return null;
    return {id:row.id,kind:row.kind,model:model(row.model),state:row.state,created:time(row.created),started:time(row.started),finished:time(row.finished),metrics:cleanMetrics(row.metrics),archived:true,...(['chat','workspace'].includes(row.request?.historyScope)?{request:{historyScope:row.request.historyScope,...(row.request.source==='assistant'?{source:'assistant'}:{})}}:{})};
  }
  let chain=Promise.resolve();
  function serial(action){const p=chain.then(action,action);chain=p.catch(()=>{});return p;}
  async function checkRoot(){
    const st=await fs.lstat(root);
    if(!st.isDirectory()||st.isSymbolicLink()||!pathEqual(await fs.realpath(root),root))throw Error('Invalid job history directory');
  }
  async function read(){
    await checkRoot();
    let st;
    try{st=await fs.lstat(file);}catch(e){if(e.code==='ENOENT')return [];throw e;}
    if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>HISTORY_MAX||!pathEqual(await fs.realpath(file),file))throw Error('Invalid job history file');
    const data=JSON.parse(await fs.readFile(file,'utf8'));
    if(data?.v!==1||!Array.isArray(data.rows)||data.rows.length>HISTORY_LIMIT)throw Error('Invalid job history format');
    return data.rows.map(clean).filter(Boolean);
  }
  async function writeRows(rows){
    const temp=path.join(root,'.job-history-'+crypto.randomUUID()+'.tmp');
    let created=false;
    try{await fs.writeFile(temp,JSON.stringify({v:1,rows}),{flag:'wx',mode:0o600});created=true;await fs.rename(temp,file)}
    finally{if(created)await fs.unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e})}
  }
  return {
    allowModel:id=>{if(typeof id==='string'&&id.length<=150)allowed.add(id);},
    list:()=>serial(read),
    remove:ids=>serial(async()=>{const previous=await read(),set=new Set(ids),rows=previous.filter(r=>!set.has(r.id));if(rows.length!==previous.length)await writeRows(rows);return previous.length-rows.length}),
    add:job=>serial(async()=>{
      const entry=clean({...job,metrics:jobMetrics(job)});
      if(!entry)return;
      const previous=await read(),rows=[entry,...previous.filter(r=>r.id!==entry.id)].sort((a,b)=>b.finished-a.finished).slice(0,HISTORY_LIMIT);
      await writeRows(rows);
    })
  };
}

// Fixed-function tools use their installed engine even when the browser omits
// a model selector (or sends a meaningless model value). Record that engine.
const FIXED_JOB_MODELS=Object.freeze({speech:'silero-ru',transcription:'whisper-small',ocr:'pp-ocrv5-mobile-ru',upscale:'realesrgan-x4plus',interpolate:'rife-v4',video:'animatediff',semantic:'qwen3-embedding:0.6b'});
export function jobModelId(kind,requested){return Object.hasOwn(FIXED_JOB_MODELS,kind)?FIXED_JOB_MODELS[kind]:kind==='image'?(requested||'DreamShaper_8_pruned.safetensors'):requested}