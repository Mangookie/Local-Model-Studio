import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createAgentCallStore,publicCall,callMeta} from '../agent-call-store.mjs';
import {createAgentDialogStore} from '../agent-dialog-store.mjs';
const uuid=()=>crypto.randomUUID(),opts={model:'qwen3.5:4b',reasoning:false,contextMessages:24};
async function fixture(fn){const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-agent-call-unit-'));try{await fn(root)}finally{const actual=await fs.realpath(root);assert.equal(path.dirname(actual),await fs.realpath(os.tmpdir()));assert.ok(path.basename(actual).startsWith('studio-agent-call-unit-'));await fs.rm(actual,{recursive:true,force:true})}}
test('separate protected call turns, idempotency, pending end, restart and one visible summary',()=>fixture(async root=>{
 let now=1000,call=createAgentCallStore({dataDirectory:root,now:()=>now++}),dialog=createAgentDialogStore({dataDirectory:root,now:()=>now++});
 const callId=uuid(),turnId=uuid(),jobId=uuid();
 let c=await call.begin({callId,settings:opts});assert.equal(c.status,'active');
 assert.equal((await call.begin({callId,settings:opts})).id,callId);
 await assert.rejects(call.begin({callId:uuid(),settings:opts}),e=>e.status===409);
 c=await call.beginTurn({callId,turnId,content:'PRIVATE USER REPLICA',model:opts.model,attachmentLabel:'camera.jpg'});
 assert.equal(c.pending.turnId,turnId);assert.deepEqual((await dialog.get()).messages,[]);
 assert.equal((await call.beginTurn({callId,turnId,content:'PRIVATE USER REPLICA',model:opts.model,attachmentLabel:'camera.jpg'})).revision,c.revision);
 await assert.rejects(call.beginTurn({callId,turnId,content:'other',model:opts.model}),e=>e.status===409);
 c=await call.bindJob({callId,turnId,jobId});assert.equal(c.pending.jobId,jobId);
 c=await call.end(callId);assert.equal(c.status,'ending');
 await assert.rejects(call.beginTurn({callId,turnId:uuid(),content:'late',model:opts.model}),e=>e.status===409);
 // Reopened store keeps pending / typed turns; no raw messages in its public projection.
 call=createAgentCallStore({dataDirectory:root,now:()=>now++});c=await call.get(callId);assert.equal(c.pending.jobId,jobId);assert.equal('messages' in publicCall(c),false);assert.equal('messages' in callMeta(c),false);
 c=await call.finishTurn({callId,turnId,jobId,content:'PRIVATE ASSISTANT REPLICA',model:opts.model,status:'done'});assert.equal(c.status,'summarizing');assert.equal(publicCall(c).lastReply.content,'PRIVATE ASSISTANT REPLICA');
 assert.equal(c.summary.inputs.length,1);assert.match(c.summary.inputs[0],/PRIVATE USER/);assert.deepEqual((await dialog.get()).messages,[]);
 const summaryJob=uuid();c=await call.bindSummary({callId,jobId:summaryJob,model:opts.model});assert.equal(c.summary.status,'running');
 c=await call.finishSummary({callId,jobId:summaryJob,status:'done',content:'Safe short summary'});assert.equal(c.summary.status,'ready');
 const args={callId,content:c.summary.text,model:c.summary.model,durationMs:c.endedAt-c.created,turnCount:1};
 let d=await dialog.appendCallSummary(args);const rev=d.revision;assert.equal(d.messages.length,2);assert.equal(d.messages[1].content,'Safe short summary');assert.equal(d.messages[0].kind,'call-summary');assert.equal(d.messages[1].kind,'call-summary');assert.equal(d.messages[1].callId,callId);
 d=await dialog.appendCallSummary(args);assert.equal(d.revision,rev);assert.equal(d.messages.length,2);
 c=await call.saved(callId);assert.equal(c.status,'ended');assert.equal((await call.listOpen()).length,0);
 const bytes=await fs.readFile(path.join(root,'agent-calls',callId+'.enc'));assert.equal(bytes.includes(Buffer.from('PRIVATE USER')),false);assert.equal(bytes.includes(Buffer.from('PRIVATE ASSISTANT')),false);
 const ordinary=await fs.readFile(path.join(root,'agent-dialog','dialog.enc'));assert.equal(ordinary.includes(Buffer.from('Safe short summary')),false);assert.equal((await dialog.get()).messages.some(m=>m.content.includes('PRIVATE')),false);
 assert.equal((await createAgentCallStore({dataDirectory:root}).get(callId)).messages.length,2);
}));
test('empty ends skip summary, interrupted job and retry recovery, failed summary metadata survives restart',()=>fixture(async root=>{
 const c=createAgentCallStore({dataDirectory:root}),cid=uuid();await c.begin({callId:cid,settings:opts});let row=await c.end(cid);assert.equal(row.status,'ended');assert.equal(row.summary.status,'skipped');
 const id=uuid(),turn=uuid();await c.begin({callId:id,settings:opts});await c.beginTurn({callId:id,turnId:turn,content:'hello',model:opts.model});await c.end(id);row=await c.finishTurn({callId:id,turnId:turn,status:'error',content:'Interrupted'});assert.equal(row.status,'summarizing');
 const job=uuid();await c.bindSummary({callId:id,jobId:job,model:opts.model});row=await c.recoverSummary(id);assert.equal(row.summary.status,'pending');const next=uuid();await c.bindSummary({callId:id,jobId:next,model:opts.model});row=await c.finishSummary({callId:id,jobId:next,status:'error',error:'temporary'});assert.equal(row.summary.status,'failed');assert.equal(row.status,'ended');assert.equal((await createAgentCallStore({dataDirectory:root}).listOpen())[0].id,id);
 row=await c.end(id);assert.equal(row.status,'summarizing');assert.equal(row.summary.status,'pending');
}));
test('long transcript summarized in chunks without dropping any input; corruption fails closed',()=>fixture(async root=>{
 const callId=uuid(),c=createAgentCallStore({dataDirectory:root});await c.begin({callId,settings:opts});for(let i=0;i<5;i++){const tid=uuid(),jid=uuid();await c.beginTurn({callId,turnId:tid,content:'marker-'+i+' '+'а'.repeat(2500),model:opts.model});await c.bindJob({callId,turnId:tid,jobId:jid});await c.finishTurn({callId,turnId:tid,jobId:jid,content:'answer-'+i+' '+'б'.repeat(2500),model:opts.model,status:'done'})}
 let row=await c.end(callId);assert.ok(row.summary.inputs.length>2);const all=row.summary.inputs.join('');for(let i=0;i<5;i++){assert.ok(all.includes('marker-'+i));assert.ok(all.includes('answer-'+i))}let rounds=0;while(row.summary.status==='pending'){const j=uuid();await c.bindSummary({callId,jobId:j,model:opts.model});row=await c.finishSummary({callId,jobId:j,status:'done',content:'part '+rounds++});assert.ok(rounds<30)}assert.equal(row.summary.status,'ready');assert.ok(rounds>1);
 const file=path.join(root,'agent-calls',callId+'.enc'),b=await fs.readFile(file);b[b.length-1]^=1;await fs.writeFile(file,b);await assert.rejects(c.get(callId),e=>e.status===500);assert.deepEqual(await fs.readFile(file),b)
}));

 test('active call can remain alive over two hours while heartbeats continue; idle remains bounded',()=>fixture(async root=>{let now=1000;const c=createAgentCallStore({dataDirectory:root,now:()=>now});const callId=uuid();await c.begin({callId,settings:opts});for(let i=0;i<30;i++){now+=5*60000;await c.touch(callId);assert.equal((await c.stale()).length,0)}now+=15*60000;assert.equal((await c.stale())[0].id,callId);assert.equal((await c.get(callId)).status,'active');}));
