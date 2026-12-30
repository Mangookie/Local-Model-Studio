
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createAgentDialogStore} from '../agent-dialog-store.mjs';

async function fixture(t){
 const base=await fs.mkdtemp(path.join(os.tmpdir(),'studio-agent-dialog-test-'));
 const real=await fs.realpath(base);
 t.after(async()=>{if(path.dirname(await fs.realpath(real))!==path.dirname(real)||!path.basename(real).startsWith('studio-agent-dialog-test-'))throw Error('unsafe fixture cleanup');await fs.rm(real,{recursive:true,force:true})});
 let now=1000;
 return {base:real,root:path.join(real,'agent-dialog'),make:()=>createAgentDialogStore({dataDirectory:real,now:()=>++now})};
}
const turn=(s,id,content='Проверочная реплика агента')=>({expectedRevision:s.revision,turnId:id,content,projectId:'test-project',projectName:'Synthetic project',model:'test-model',attachmentLabel:'screen.jpg'});
const jobId=id=>'job-'+id;
async function complete(store,s,id,content='fictional answer'){
 const begun=await store.beginTurn(turn(s,id,'test prompt '+id));
 const bound=await store.bindJob({turnId:id,jobId:jobId(id)});
 assert.equal(bound.pending.jobId,jobId(id));
 assert.equal(bound.revision,begun.revision+1);
 return store.finishTurn({turnId:id,jobId:jobId(id),content,model:'test-model',status:'done',files:[crypto.randomUUID()+'.png']});
}
test('settings, CAS, restart, exact idempotent turns, cancel and enqueue error',async t=>{
 const f=await fixture(t);let store=f.make(),s=await store.get();
 assert.deepEqual(s.settings,{model:'',reasoning:false,contextMessages:24,autoArchive:true,archiveAfter:60,voiceReply:false});
 assert.equal(s.revision,0);assert.equal(s.pending,null);
 s=await store.configure({expectedRevision:0,patch:{model:'test-model',reasoning:true,contextMessages:40,autoArchive:false,archiveAfter:80,voiceReply:true}});
 assert.equal(s.revision,1);assert.equal(s.settings.contextMessages,40);
 await assert.rejects(store.configure({expectedRevision:0,patch:{model:'other'}}),{status:409});
 await assert.rejects(store.configure({expectedRevision:1,patch:{contextMessages:61}}),{status:400});
 await assert.rejects(store.configure({expectedRevision:1,patch:{secret:'refused'}}),{status:400});
 store=f.make();assert.equal((await store.get()).settings.model,'test-model');
 const args=turn(s,'first');
 s=await store.beginTurn(args);assert.equal(s.messages.length,1);assert.equal(s.pending.jobId,'');assert.equal(s.projectId,'test-project');
 assert.equal((await store.beginTurn(args)).revision,s.revision);
 await assert.rejects(store.beginTurn({...args,content:'changed'}),{status:409});
 await assert.rejects(store.beginTurn(turn(s,'parallel')),{status:409});
 await assert.rejects(store.archive({expectedRevision:s.revision}),{status:409});
 await assert.rejects(store.finishTurn({turnId:'first',jobId:'wrong',content:'no',status:'done'}),{status:409});
 store=f.make();assert.equal((await store.get()).pending.turnId,'first');
 s=await store.bindJob({turnId:'first',jobId:'test-job'});assert.equal((await store.bindJob({turnId:'first',jobId:'test-job'})).revision,s.revision);
 await assert.rejects(store.bindJob({turnId:'first',jobId:'other-job'}),{status:409});
 s=await store.finishTurn({turnId:'first',jobId:'test-job',content:'SECRET fixture reply only',model:'other-model',status:'done'});
 assert.equal(s.pending,null);assert.equal(s.messages[1].model,'other-model');
 assert.equal((await store.finishTurn({turnId:'first',jobId:'test-job',status:'done',content:'ignored duplicate'})).revision,s.revision);
 assert.equal((await store.bindJob({turnId:'first',jobId:'test-job'})).revision,s.revision);
 assert.equal((await store.beginTurn(args)).revision,s.revision);
 s=await store.beginTurn(turn(s,'cancel'));
 s=await store.bindJob({turnId:'cancel',jobId:'cancel-job'});
 s=await store.finishTurn({turnId:'cancel',jobId:'cancel-job',status:'cancelled',content:'',error:'cancelled'});
 assert.equal(s.messages.at(-1).status,'cancelled');
 s=await store.beginTurn(turn(s,'enqueue-error'));
 s=await store.finishTurn({turnId:'enqueue-error',jobId:'',status:'error',content:'',error:'queue full'});
 assert.equal(s.messages.at(-1).error,'queue full');
 await assert.rejects(store.beginTurn({...turn(s,'bad-attachment'),attachmentLabel:'data:image/png;base64,abc'}),{status:400});
 const dir=await fs.readdir(f.root);
 assert.ok(dir.includes('dialog.enc')&&dir.includes('dialog.previous.enc')&&dir.includes('dialog.key'));
 for(const name of dir.filter(n=>n.endsWith('.enc'))){const val=(await fs.readFile(path.join(f.root,name),'utf8'));assert.ok(!val.includes('SECRET fixture')&&!val.includes('Проверочная')&&!val.includes('screen.jpg')&&!val.includes('test-project'))}
});
test('automatic archive retains recent context, manual archive resets scope, read-only archive access and restart',async t=>{
 const f=await fixture(t);let store=f.make(),s=await store.get();
 s=await store.configure({expectedRevision:s.revision,patch:{contextMessages:8,archiveAfter:24,autoArchive:true}});
 for(let i=0;i<13;i++)s=await complete(store,s,'turn-'+i,'answer '+i);
 assert.ok(s.messages.length>=8&&s.messages.length<=24);assert.equal(s.archives.length,1);
 const meta=s.archives[0];assert.equal(meta.count+s.messages.length,26);assert.equal(meta.count%2,0);
 assert.equal(meta.turnIds,undefined);assert.equal(s.messages.at(-1).content,'answer 12');
 let a=await store.readArchive(meta.id);
 assert.equal(a.messages.length,meta.count);assert.equal(a.messages[0].content,'test prompt turn-0');assert.equal(a.messages[1].content,'answer 0');
 assert.equal(a.first,a.messages[0].created);assert.equal(a.last,a.messages.at(-1).created);
 const retry={expectedRevision:0,turnId:'turn-0',content:'test prompt turn-0',projectId:'test-project',projectName:'Synthetic project',model:'test-model',attachmentLabel:'screen.jpg'};
 assert.equal((await store.beginTurn(retry)).revision,s.revision);
 assert.equal((await store.finishTurn({turnId:'turn-0',jobId:'job-turn-0',content:'answer 0',status:'done'})).revision,s.revision);
 s=await store.archive({expectedRevision:s.revision});assert.equal(s.messages.length,0);assert.equal(s.projectId,'');assert.equal(s.projectName,'');
 assert.equal(s.archives.length,2);assert.equal(s.archives.reduce((n,x)=>n+x.count,0),26);
 store=f.make();s=await store.get();assert.equal(s.archives.length,2);assert.equal(s.settings.contextMessages,8);
 a=await store.readArchive(s.archives[1].id);assert.equal(a.messages.at(-1).content,'answer 12');
 assert.equal((await store.archive({expectedRevision:s.revision})).revision,s.revision);
 await assert.rejects(store.readArchive('../dialog.enc'),{status:400});
 await assert.rejects(store.readArchive('0'.repeat(64)),{status:404});
 for(const name of await fs.readdir(path.join(f.root,'Archive'))){const bytes=await fs.readFile(path.join(f.root,'Archive',name),'utf8');assert.ok(!bytes.includes('answer')&&!bytes.includes('test prompt'))}
});
test('auto archive disabled, CAS concurrent callers, archive and corrupt state fail closed',async t=>{
 const f=await fixture(t);const a=f.make(),b=f.make();let s=await a.configure({expectedRevision:0,patch:{autoArchive:false,archiveAfter:24,contextMessages:8}});
 const settled=await Promise.allSettled([a.beginTurn(turn(s,'race-1')),b.beginTurn(turn(s,'race-2'))]);
 assert.equal(settled.filter(x=>x.status==='fulfilled').length,1);assert.equal(settled.find(x=>x.status==='rejected').reason.status,409);
 s=await a.get();s=await a.finishTurn({turnId:s.pending.turnId,jobId:'',status:'error',error:'fixture'});
 for(let i=0;i<12;i++)s=await complete(a,s,'keep-'+i);
 assert.equal(s.messages.length,26);assert.equal(s.archives.length,0);
 s=await a.archive({expectedRevision:s.revision});assert.equal(s.archives.length,1);
 const file=path.join(f.root,'dialog.enc'),raw=await fs.readFile(file);const altered=Buffer.from(raw);altered[10]^=1;await fs.writeFile(file,altered);
 await assert.rejects(a.get(),{status:500});await assert.rejects(a.configure({expectedRevision:s.revision,patch:{reasoning:true}}),{status:500});assert.deepEqual(await fs.readFile(file),altered);
 await fs.writeFile(file,raw);assert.equal((await a.get()).revision,s.revision);
 const archiveFile=path.join(f.root,'Archive',s.archives[0].id+'.enc'),original=await fs.readFile(archiveFile);const changed=Buffer.from(original);changed[30]^=1;await fs.writeFile(archiveFile,changed);
 await assert.rejects(a.readArchive(s.archives[0].id),{status:500});assert.deepEqual(await fs.readFile(archiveFile),changed);
 await fs.writeFile(archiveFile,original);assert.equal((await a.readArchive(s.archives[0].id)).count,26);
 await fs.rename(archiveFile,archiveFile+'.missing');await assert.rejects(a.get(),{status:500});await fs.rename(archiveFile+'.missing',archiveFile);
 await fs.rename(file,file+'.missing');await assert.rejects(a.get(),{status:500});await fs.rename(file+'.missing',file);
 assert.equal((await a.get()).revision,s.revision);
});
test('hard-linked state and archive are rejected; symbolic redirects refused when supported',async t=>{
 const f=await fixture(t),store=f.make();let s=await complete(store,await store.get(),'links');
 s=await store.archive({expectedRevision:s.revision});
 const state=path.join(f.root,'dialog.enc'),stateLink=path.join(f.base,'state-link');
 await fs.link(state,stateLink);await assert.rejects(store.get(),{status:500});await fs.unlink(stateLink);
 const arc=path.join(f.root,'Archive',s.archives[0].id+'.enc'),arcLink=path.join(f.base,'arc-link');
 await fs.link(arc,arcLink);await assert.rejects(store.readArchive(s.archives[0].id),{status:500});await fs.unlink(arcLink);
 const moved=path.join(f.root,'Archive-saved'),dir=path.join(f.root,'Archive');
 await fs.rename(dir,moved);
 try{await fs.symlink(moved,dir,'junction')}catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;await fs.rename(moved,dir);t.diagnostic('directory symlink unavailable');return}
 await assert.rejects(store.get(),{status:500});await fs.unlink(dir);await fs.rename(moved,dir);assert.equal((await store.get()).revision,s.revision);
});
