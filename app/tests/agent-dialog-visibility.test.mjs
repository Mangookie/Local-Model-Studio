import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createAgentDialogStore} from '../agent-dialog-store.mjs';
import {agentDialogMessages} from '../agent-dialog-routing.mjs';
const uuid=()=>crypto.randomUUID();
async function turn(store,user,answer,projectId=''){
 let s=await store.get(),turnId=uuid(),jobId=uuid();s=await store.beginTurn({expectedRevision:s.revision,turnId,content:user,projectId,projectName:projectId?'Synthetic project':'',model:'qwen3.5:4b'});s=await store.bindJob({turnId,jobId});s=await store.finishTurn({turnId,jobId,content:answer,status:'done',model:'qwen3.5:4b'});return {turnId,user:s.messages.find(m=>m.turnId===turnId&&m.role==='user'),assistant:s.messages.find(m=>m.turnId===turnId&&m.role==='assistant'),state:s}}
async function fixture(fn){const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-agent-visibility-unit-'));try{await fn(root)}finally{const actual=await fs.realpath(root);assert.equal(path.dirname(actual),await fs.realpath(os.tmpdir()));assert.ok(path.basename(actual).startsWith('studio-agent-visibility-unit-'));await fs.rm(actual,{recursive:true,force:true})}}
test('single request or reply hiding preserves counterpart, excludes exact hidden text in context, CAS and recovery survive restart',()=>fixture(async root=>{
 let store=createAgentDialogStore({dataDirectory:root});const a=await turn(store,'PRIVATE REQUEST','Visible reply'),b=await turn(store,'Visible request','PRIVATE REPLY'),other=await turn(store,'Other project request','Other project reply','fixture-project');
 let s=await store.get();s=await store.setVisibility({expectedRevision:s.revision,turnId:a.turnId,messageId:a.user.id,mode:'message',hidden:true});assert.equal(s.hiddenCount,1);assert.equal(s.messages.find(m=>m.id===a.user.id),undefined);assert.equal(s.messages.find(m=>m.id===a.assistant.id).partialTurn,true);
 await assert.rejects(store.setVisibility({expectedRevision:s.revision-1,turnId:b.turnId,messageId:b.assistant.id,mode:'message',hidden:true}),e=>e.status===409);
 s=await store.setVisibility({expectedRevision:s.revision,turnId:b.turnId,messageId:b.assistant.id,mode:'message',hidden:true});assert.equal(s.hiddenCount,2);assert.equal(s.messages.find(m=>m.id===b.user.id).partialTurn,true);assert.ok(s.messages.some(m=>m.id===other.user.id));
 const ctx=agentDialogMessages(s.messages,'',{content:'Next question'});const contents=ctx.messages.map(m=>m.content);assert.ok(contents.includes('Visible reply')&&contents.includes('Visible request'));assert.ok(!contents.includes('PRIVATE REQUEST')&&!contents.includes('PRIVATE REPLY')&&!contents.includes('Other project request'));
 store=createAgentDialogStore({dataDirectory:root});s=await store.get();assert.equal(s.hiddenCount,2);const hidden=await store.hidden();assert.deepEqual(hidden.messages.map(m=>m.content),['PRIVATE REQUEST','PRIVATE REPLY']);assert.equal(hidden.revision,s.revision);
 s=await store.setVisibility({expectedRevision:s.revision,turnId:a.turnId,messageId:a.user.id,mode:'message',hidden:false});assert.equal(s.hiddenCount,1);assert.ok(s.messages.some(m=>m.id===a.user.id));assert.equal(s.messages.find(m=>m.id===a.assistant.id).partialTurn,undefined);
 await assert.rejects(store.setVisibility({expectedRevision:s.revision,turnId:b.turnId,messageId:other.user.id,mode:'message',hidden:true}),e=>e.status===404);
 const pending=uuid();s=await store.beginTurn({expectedRevision:s.revision,turnId:pending,content:'pending',model:'qwen3.5:4b'});await assert.rejects(store.setVisibility({expectedRevision:s.revision,turnId:a.turnId,mode:'turn',hidden:true}),e=>e.status===409);
 s=await store.finishTurn({turnId:pending,status:'cancelled',content:'stopped'});s=await store.setVisibility({expectedRevision:s.revision,turnId:a.turnId,mode:'turn',hidden:true});assert.equal(s.hiddenCount,3);assert.ok(!s.messages.some(m=>m.turnId===a.turnId));
 const archived=await store.archive({expectedRevision:s.revision});assert.equal(archived.messages.length,0);assert.equal(archived.hiddenCount,0);const record=await store.readArchive(archived.archives.at(-1).id);assert.ok(record.messages.some(m=>m.id===a.user.id&&m.content==='PRIVATE REQUEST'&&m.hiddenAt!==undefined));assert.ok(record.messages.some(m=>m.id===b.assistant.id&&m.content==='PRIVATE REPLY'&&m.hiddenAt!==undefined));assert.ok(record.messages.some(m=>m.id===other.user.id&&m.hiddenAt===undefined));
}));
test('call summary visibility removes and restores both internal records without touching transcript or call ID',()=>fixture(async root=>{
 const store=createAgentDialogStore({dataDirectory:root}),callId=uuid();let s=await store.appendCallSummary({callId,content:'Call summary',model:'local',durationMs:1000,turnCount:1});const answer=s.messages.find(m=>m.role==='assistant');s=await store.setVisibility({expectedRevision:s.revision,turnId:answer.turnId,messageId:answer.id,mode:'message',hidden:true});assert.equal(s.messages.length,0);assert.equal(s.hiddenCount,1);const hidden=await store.hidden();assert.equal(hidden.messages.length,1);assert.equal(hidden.messages[0].callId,callId);s=await store.setVisibility({expectedRevision:s.revision,turnId:answer.turnId,messageId:answer.id,mode:'message',hidden:false});assert.equal(s.messages.length,2);assert.equal(s.hiddenCount,0);assert.equal(s.messages[1].callId,callId)
}));
