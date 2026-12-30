import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {modelUsage,sumUsage,jobMetrics,trackStage,createMetricsHistory} from '../job-metrics.mjs';
test('exact model counters distinguish generation and entire job speed',()=>{
 const usage=modelUsage({prompt_eval_count:20,eval_count:60,eval_duration:30e9});
 const metrics=jobMetrics({created:1000,started:3000,workFinished:63000,finished:65000,result:{usage}});
 assert.equal(metrics.queuedMs,2000);assert.equal(metrics.executionMs,60000);assert.equal(metrics.cleanupMs,2000);assert.equal(metrics.totalMs,64000);
 assert.equal(metrics.usage.inputTokens,20);assert.equal(metrics.usage.outputTokens,60);assert.equal(metrics.usage.outputTokensPerMinute,120);assert.equal(metrics.usage.wallTokensPerMinute,60);
 assert.deepEqual(modelUsage({}),{inputTokens:null,outputTokens:null,generationMs:null});
 assert.equal(jobMetrics({created:1,finished:2}).executionMs,null);
 assert.equal(jobMetrics({created:1,started:2,finished:3,result:{file:'generated.png'}}).usage,null);
});
test('workflow aggregates planner, workers and synthesis, media excluded from token totals',async()=>{
 const job={created:1,started:2};
 await trackStage(job,{id:'planner',kind:'planner',model:'qwen',tokenExpected:true},async()=>({usage:modelUsage({prompt_eval_count:2,eval_count:3,eval_duration:1e9})}));
 await trackStage(job,{id:'step-1',kind:'image',model:'image'},async()=>({file:'synthetic.png'}));
 await trackStage(job,{id:'step-2',kind:'code',model:'qwen',tokenExpected:true},async()=>({usage:modelUsage({prompt_eval_count:4,eval_count:5,eval_duration:2e9})}));
 await trackStage(job,{id:'synthesis',kind:'synthesis',model:'qwen',tokenExpected:true},async()=>({usage:modelUsage({prompt_eval_count:6,eval_count:7,eval_duration:3e9})}));
 const metrics=jobMetrics(job);
 assert.equal(metrics.usage.inputTokens,12);assert.equal(metrics.usage.outputTokens,15);assert.equal(metrics.usage.generationMs,6000);assert.equal(metrics.usage.outputTokensPerMinute,150);assert.equal(metrics.stages.length,4);assert.equal(metrics.stages[1].usage,null);
 const partial=sumUsage([modelUsage({eval_count:5,eval_duration:2e9}),null]);assert.equal(partial.partial,true);assert.equal(partial.inputTokens,null);assert.equal(partial.outputTokens,5);
});
test('durable metadata only; fresh process view, repeated updates idempotent and unknown models ignored',async()=>{
 const base=await fs.realpath(os.tmpdir()),dir=await fs.mkdtemp(path.join(base,'studio-job-metadata-'));
 assert.equal(path.dirname(dir),base);
 const id='00000000-0000-0000-0000-000000000001',m='qwen';
 try{
  const store=createMetricsHistory(dir,[m]);
  const job={id,kind:'chat',model:m,state:'done',created:1,started:2,finished:5,input:{prompt:'do-not-persist'},result:{text:'do-not-persist',file:'private-file',usage:modelUsage({prompt_eval_count:4,eval_count:5,eval_duration:1e6})},selection:{label:'private-label'},error:'private-error'};
  await store.add(job);await store.add(job);
  const rows=await createMetricsHistory(dir,[m]).list();
  assert.equal(rows.length,1);assert.equal(rows[0].id,id);assert.equal(rows[0].archived,true);assert.equal(rows[0].metrics.usage.outputTokens,5);
  const serialized=await fs.readFile(path.join(dir,'job-history.json'),'utf8');
  assert.doesNotMatch(serialized,/do-not-persist|private-file|private-label|private-error/);
  await store.add({...job,id:'00000000-0000-0000-0000-000000000002',model:'private-secret',finished:6});
  const fresh=await store.list();assert.equal(fresh[0].model,null);
  assert.doesNotMatch(await fs.readFile(path.join(dir,'job-history.json'),'utf8'),/private-secret/);
 }finally{await fs.unlink(path.join(dir,'job-history.json')).catch(()=>{});await fs.rmdir(dir);}
});

test('review metrics retain a distinct stage and complete token/time counters across restart',async()=>{
 const base=await fs.realpath(os.tmpdir()),dir=await fs.mkdtemp(path.join(base,'studio-review-metadata-'));
 const id='00000000-0000-0000-0000-000000000003',model='qwen';
 try{
  const job={id,kind:'workflow',model,state:'done',created:Date.now()-50,started:Date.now()-40};
  await trackStage(job,{id:'planner',kind:'planner',model,tokenExpected:true},async()=>({usage:modelUsage({prompt_eval_count:5,eval_count:10,eval_duration:1e9})}));
  await trackStage(job,{id:'review',kind:'review',model,tokenExpected:true},async()=>({usage:modelUsage({prompt_eval_count:20,eval_count:30,eval_duration:2e9}),text:'private synthetic review'}));
  job.finished=Date.now();job.workFinished=job.finished;
  await createMetricsHistory(dir,[model]).add(job);
  const [stored]=await createMetricsHistory(dir,[model]).list();
  assert.deepEqual(stored.metrics.stages.map(x=>x.kind),['planner','review']);
  assert.equal(stored.metrics.usage.inputTokens,25);assert.equal(stored.metrics.usage.outputTokens,40);assert.equal(stored.metrics.usage.generationMs,3000);assert.equal(stored.metrics.usage.partial,false);
  assert.ok(stored.metrics.stages.every(x=>Number.isFinite(x.wallMs)));
  assert.doesNotMatch(await fs.readFile(path.join(dir,'job-history.json'),'utf8'),/private synthetic review/);
 }finally{await fs.unlink(path.join(dir,'job-history.json')).catch(()=>{});await fs.rmdir(dir);}
});

import {jobModelId} from '../job-metrics.mjs';
test('fixed-function jobs report their real engine even without a model field',()=>{
 assert.equal(jobModelId('speech'), 'silero-ru');assert.equal(jobModelId('transcription','irrelevant'), 'whisper-small');assert.equal(jobModelId('ocr'), 'pp-ocrv5-mobile-ru');assert.equal(jobModelId('video','DreamShaper_8_pruned.safetensors'),'animatediff');assert.equal(jobModelId('image'),'DreamShaper_8_pruned.safetensors');assert.equal(jobModelId('chat','qwen3.5:0.8b'),'qwen3.5:0.8b');
});
import {normalizeWorkerTimings} from '../job-metrics.mjs';
test('phase metrics preserve measured engine loading and audio timings without inventing unknown values',async()=>{const a=modelUsage({prompt_eval_count:20,eval_count:10,eval_duration:2e9,load_duration:3e9,prompt_eval_duration:1e9,total_duration:6e9,prompt_eval_cached_count:8});assert.equal(a.engineLoadMs,3000);assert.equal(a.promptEvalMs,1000);assert.equal(a.engineTotalMs,6000);assert.equal(a.cachedInputTokens,8);assert.equal(sumUsage([a,a]).engineLoadMs,6000);assert.equal(sumUsage([a,modelUsage({eval_count:1})]).engineLoadMs,undefined);const job={created:1,started:2};await trackStage(job,{id:'step-1',kind:'speech',model:'silero'},async()=>({file:'fixture.wav',timings:{importMs:10,modelLoadMs:20,inferenceMs:30,writeMs:2,totalMs:62,secret:'ignore'}}));const metrics=jobMetrics(job);assert.deepEqual(metrics.stages[0].workerTimings,{importMs:10,modelLoadMs:20,inferenceMs:30,writeMs:2,totalMs:62});assert.equal(normalizeWorkerTimings({totalMs:-1,unknown:1}),null);assert.equal(metrics.usage,null)});

test('handler and preparation gaps are measured separately from engine stages',()=>{const j={created:1,started:10,handlerStarted:110,workFinished:510,finished:550,metricStages:[{id:'step-1',kind:'code',model:'qwen',state:'done',started:200,finished:300}]};const m=jobMetrics(j);assert.equal(m.preparationMs,100);assert.equal(m.handlerMs,400);assert.equal(m.stageGapMs,300);assert.equal(m.executionMs,500);assert.equal(m.cleanupMs,40);assert.equal(jobMetrics({created:1,started:2,finished:3}).preparationMs,undefined)});

test('nested local translation counts tokens, but overlapping media time is not counted twice',async()=>{
 const dir=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'studio-translation-metrics-'));
 try{
 const id='00000000-0000-0000-0000-000000000004';
 const job={id,kind:'image',model:'image-fixture',state:'done',created:0,started:10,handlerStarted:20,workFinished:1020,finished:1030,metricStages:[{id:'step-1',kind:'image',model:'image-fixture',started:100,finished:900,state:'done'},{id:'translation-1',kind:'translation',model:'qwen',started:160,finished:500,state:'done',tokenExpected:true,usage:modelUsage({prompt_eval_count:8,eval_count:12,eval_duration:1e9})}]};
 const m=jobMetrics(job);assert.equal(m.handlerMs,1000);assert.equal(m.stageGapMs,200);assert.equal(m.usage.outputTokens,12);assert.equal(m.usage.inputTokens,8);assert.equal(m.stages[1].kind,'translation');
 await createMetricsHistory(dir,['image-fixture','qwen']).add(job);
 const [r]=await createMetricsHistory(dir,['image-fixture','qwen']).list();assert.equal(r.metrics.stageGapMs,200);assert.equal(r.metrics.stages[1].kind,'translation');assert.equal(r.metrics.stages[1].usage.outputTokens,12);
 }finally{await fs.unlink(path.join(dir,'job-history.json')).catch(()=>{});await fs.rmdir(dir)}
});
test('compound coordinator stage survives archival with measured time, not private planner output',async()=>{
 const base=await fs.realpath(os.tmpdir()),dir=await fs.mkdtemp(path.join(base,'studio-compound-plan-metrics-'));
 try{
 const model='qwen',id='00000000-0000-0000-0000-000000000005';
 const job={id,kind:'workflow',model,state:'done',created:1,started:1,handlerStarted:1,finished:102,workFinished:102,metricStages:[{id:'compound-plan',kind:'planner',model,started:1,finished:80,state:'done',tokenExpected:true,usage:modelUsage({prompt_eval_count:12,eval_count:7,eval_duration:10e6}),result:{text:'private compound coordinator text'}},{id:'step-1',kind:'speech',model,started:80,finished:102,state:'done'}]};
 await createMetricsHistory(dir,[model]).add(job);
 const [stored]=await createMetricsHistory(dir,[model]).list();assert.equal(stored.metrics.stages[0].id,'compound-plan');assert.equal(stored.metrics.stages[0].wallMs,79);assert.equal(stored.metrics.usage.outputTokens,7);
 assert.doesNotMatch(await fs.readFile(path.join(dir,'job-history.json'),'utf8'),/private compound coordinator/);
 }finally{await fs.unlink(path.join(dir,'job-history.json')).catch(()=>{});await fs.rmdir(dir);}
});
