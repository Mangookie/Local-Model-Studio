import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {workspaceRequest,createWorkspaceJobArchive} from '../job-workspace-history.mjs';

test('workspace job archive encrypts results and bounded request; chat results never saved',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-workspace-history-test-'));
 try{
   const jobId=crypto.randomUUID(),requestId=crypto.randomUUID(),chatId=crypto.randomUUID();
   const request=workspaceRequest({prompt:'Private test prompt',clientRequestId:requestId,file:'raw-binary-payload',model:'test-model',width:512,negative_prompt:'blur',safeMode:true,fast:false,strength:.65,projectId:'example',selectedFiles:['README.md','../escape'],apiKey:'discard-this'},'image');
   assert.equal(request.historyScope,'workspace');assert.equal(request.clientRequestId,requestId);assert.equal(request.hasInput,true);assert.equal(request.file,undefined);assert.equal(request.apiKey,undefined);assert.equal(request.negativePrompt,'blur');assert.equal(request.safeMode,true);assert.equal(request.fast,false);assert.equal(request.strength,.65);assert.deepEqual(request.selectedFiles,['README.md']);
   const chat=workspaceRequest({prompt:'tab-only-secret-text',clientRequestId:requestId,historyScope:'chat'},'workflow');
   assert.deepEqual(chat,{historyScope:'chat',clientRequestId:requestId});
   const archive=createWorkspaceJobArchive(root);
   assert.deepEqual(await archive.list(),[]);
   await archive.add({id:chatId,kind:'workflow',state:'done',request:chat,created:1,finished:2,result:{text:'Tab-only private answer'}});
   assert.deepEqual(await archive.list(),[]);
   await archive.add({id:jobId,kind:'image',state:'done',request,created:2,started:3,finished:4,result:{file:'generated.png',text:'Sensitive result',apiKey:'should-not-store'},metrics:{totalMs:2}});
   const rows=await archive.list();assert.equal(rows.length,1);assert.equal(rows[0].resultAvailable,true);assert.equal(rows[0].result,undefined);assert.equal(rows[0].request.prompt,'Private test prompt');
   const restarted=createWorkspaceJobArchive(root);
   assert.equal((await restarted.list()).length,1);const restored=await restarted.get(jobId);assert.deepEqual(restored.result,{file:'generated.png',text:'Sensitive result'});assert.equal(restored.archived,true);assert.equal(await restarted.get(chatId),null);assert.equal(await restarted.get('../escape'),null);
   const names=await fs.readdir(path.join(root,'workspace-jobs'));for(const n of names){const b=await fs.readFile(path.join(root,'workspace-jobs',n));assert.ok(!b.includes(Buffer.from('Private test prompt')));assert.ok(!b.includes(Buffer.from('Sensitive result')));assert.ok(!b.includes(Buffer.from('raw-binary-payload')))}
   const record=path.join(root,'workspace-jobs',jobId+'.result.enc');const bytes=await fs.readFile(record);bytes[bytes.length-1]^=1;await fs.writeFile(record,bytes);
   const broken=await restarted.get(jobId);assert.equal(broken.resultAvailable,false);assert.equal(broken.result,undefined);
 }finally{const actual=await fs.realpath(root);if(path.dirname(actual)===await fs.realpath(os.tmpdir())&&path.basename(actual).startsWith('studio-workspace-history-test-'))await fs.rm(actual,{recursive:true,force:true})}
});

// Regression: filtering must occur BEFORE the bounded listing; older exact receipts
// and mixed-tool history should remain reachable after more than 100 newer jobs.
test('workspace archive filters older receipts and tools before applying page bounds',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-workspace-history-test-'));
 try{
  const archive=createWorkspaceJobArchive(root),firstId=crypto.randomUUID(),firstRequest=crypto.randomUUID();
  const add=async(id,requestId,kind,created)=>archive.add({id,kind,state:'done',created,finished:created+1,request:{historyScope:'workspace',clientRequestId:requestId},result:{text:'synthetic receipt'}});
  await add(firstId,firstRequest,'image',1);
  for(let i=0;i<105;i++)await add(crypto.randomUUID(),crypto.randomUUID(),'speech',i+10);
  const restarted=createWorkspaceJobArchive(root);
  assert.equal((await restarted.list()).length,100);
  const exact=await restarted.list({requestId:firstRequest});assert.deepEqual(exact.map(j=>j.id),[firstId]);
  const scoped=await restarted.list({kind:'image'});assert.deepEqual(scoped.map(j=>j.id),[firstId]);
  const page=await restarted.list({kind:'speech',limit:20});assert.equal(page.length,20);
  const next=await restarted.list({kind:'speech',limit:20,before:{created:page.at(-1).created,id:page.at(-1).id}});assert.equal(next.length,20);assert.ok(next.every(j=>!page.some(x=>x.id===j.id)));
 }finally{const actual=await fs.realpath(root);if(path.dirname(actual)===await fs.realpath(os.tmpdir())&&path.basename(actual).startsWith('studio-workspace-history-test-'))await fs.rm(actual,{recursive:true,force:true})}
});
