
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createChatHistory} from '../chat-history.mjs';
test('opt-in history is encrypted, bounded, and protected against stale device writes',async()=>{
  const base=os.tmpdir(),dir=await fs.mkdtemp(path.join(base,'local-ai-history-test-'));
  assert.equal(path.dirname(dir),base);
  const marker='synthetic-private-note';
  const chat={id:'chat-1',title:'Test',model:'test-model',reasoning:false,updated:Date.now(),jobId:'do-not-save',
    messages:[{role:'user',content:marker,model:'',origin:'Fixture laptop',hadImage:true,images:['do-not-save']},{role:'assistant',content:'synthetic truncated',outputTruncated:true,stats:{tokens:8,seconds:1.25,totalSeconds:9.1,loadSeconds:3.5,promptSeconds:2.9,queueSeconds:0,cleanupSeconds:.3}},{role:'assistant',content:'synthetic interrupted',outputInterrupted:'cancelled'}]};
  try{
    const store=createChatHistory(dir);
    assert.deepEqual(await store.get(),{revision:0,chats:[]});
    assert.deepEqual(await fs.readdir(dir),[]);
    const one=await store.put({revision:0,chats:[chat]});
    assert.equal(one.revision,1);
    assert.equal(one.chats[0].jobId,undefined);
    assert.equal(one.chats[0].messages[0].images,undefined);
    assert.equal(one.chats[0].messages[0].content,marker);
    assert.equal(one.chats[0].messages[0].origin,'Fixture laptop');
    assert.equal(one.chats[0].messages[1].outputTruncated,true);
    assert.deepEqual(one.chats[0].messages[1].stats,{tokens:8,seconds:1.25,totalSeconds:9.1,loadSeconds:3.5,promptSeconds:2.9,queueSeconds:0,cleanupSeconds:.3});
    assert.equal(one.chats[0].messages[2].outputInterrupted,'cancelled');
    assert.deepEqual(await createChatHistory(dir).get(),one);
    const disk=await fs.readFile(path.join(dir,'chat-history.enc'),'utf8');
    assert.equal(disk.includes(marker),false);
    assert.equal((await fs.stat(path.join(dir,'chat-history.key'))).size,32);
    await assert.rejects(store.put({revision:0,chats:[]}),{status:409});
    await assert.rejects(store.put({revision:1,chats:[chat,chat]}),{status:400});
    await assert.rejects(store.put({revision:1,chats:[{...chat,messages:[{role:'system',content:'x'}]}]}),{status:400});
    await assert.rejects(store.put({revision:1,chats:[{...chat,messages:[{role:'user',content:'x'.repeat(100001)}]}]}),{status:400});
    const results=await Promise.allSettled([store.put({revision:1,chats:[chat]}),store.put({revision:1,chats:[]})]);
    assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
    assert.equal(results.filter(x=>x.status==='rejected'&&x.reason.status===409).length,1);
    const current=await store.get();
    assert.equal(current.revision,2);
    const empty=await store.put({revision:2,chats:[]});
    assert.deepEqual(empty,{revision:3,chats:[]});
    assert.deepEqual(await store.ensureBackup(),{revision:2,chats:current.chats.length});
    const previousBytes=await fs.readFile(path.join(dir,'chat-history.previous.enc'));
    await fs.rename(path.join(dir,'chat-history.enc'),path.join(dir,'chat-history.missing-test.enc'));
    await assert.rejects(store.get(),{status:500});
    await assert.rejects(store.put({revision:0,chats:[]}),{status:500});
    assert.deepEqual(await fs.readFile(path.join(dir,'chat-history.previous.enc')),previousBytes);
    await fs.rename(path.join(dir,'chat-history.missing-test.enc'),path.join(dir,'chat-history.enc'));
    await fs.writeFile(path.join(dir,'chat-history.enc'),'corrupt');
    await assert.rejects(store.get(),{status:500});
    await assert.rejects(store.put({revision:3,chats:[]}),{status:500});
    assert.deepEqual(await fs.readFile(path.join(dir,'chat-history.previous.enc')),previousBytes);
  }finally{
    for(const name of ['chat-history.enc','chat-history.key','chat-history.previous.enc'])await fs.unlink(path.join(dir,name)).catch(e=>{if(e.code!=='ENOENT')throw e});
    await fs.rmdir(dir);
  }
});

test('pinned/archive, manual title and project move survive encrypted revision sync; stale deletion is rejected',async()=>{
  const base=os.tmpdir(),dir=await fs.mkdtemp(path.join(base,'local-ai-history-flags-'));
  assert.equal(path.dirname(dir),base);
  const marker='encrypted-only-pin-marker';
  const chat={id:'chat-1',title:marker,updated:123,projectId:'old-project',projectName:'Old name',selectedFiles:['notes.md'],messages:[]};
  const store=createChatHistory(dir);
  try{
    const old=await store.put({revision:0,chats:[chat]});
    assert.equal(Object.hasOwn(old.chats[0],'pinned'),false);
    assert.equal(Object.hasOwn(old.chats[0],'archived'),false);
    assert.deepEqual(await createChatHistory(dir).get(),old);
    const pinned=await store.put({revision:1,chats:[{...old.chats[0],pinned:true,archived:false,titleManual:true}]});
    assert.equal(pinned.chats[0].pinned,true);assert.equal(pinned.chats[0].titleManual,true);
    assert.equal(pinned.chats[0].archived,false);
    const archived=await store.put({revision:2,chats:[{...pinned.chats[0],pinned:true,archived:true,projectId:'new-project',projectName:'New name',selectedFiles:['new-note.md']}]});
    assert.deepEqual(await createChatHistory(dir).get(),archived);
    assert.equal(archived.chats[0].projectId,'new-project');
    assert.deepEqual(archived.chats[0].selectedFiles,['new-note.md']);
    assert.equal(archived.chats[0].archived,true);
    await assert.rejects(store.put({revision:2,chats:[]}),{status:409});
    assert.deepEqual(await store.get(),archived);
    for(const flag of ['pinned','archived','titleManual'])for(const val of ['true',0,1,null,{},undefined]){
      await assert.rejects(store.put({revision:3,chats:[{...archived.chats[0],[flag]:val}]}),{status:400});
    }
    const restored=await store.put({revision:3,chats:[{...archived.chats[0],archived:false,pinned:false,projectId:''}]});
    assert.equal(restored.chats[0].pinned,false);
    assert.equal(restored.chats[0].archived,false);
    assert.equal(Object.hasOwn(restored.chats[0],'projectId'),false);
    assert.equal(Object.hasOwn(restored.chats[0],'projectName'),false);
    assert.equal(Object.hasOwn(restored.chats[0],'selectedFiles'),false);
    assert.deepEqual(await createChatHistory(dir).get(),restored);
    const disk=await fs.readFile(path.join(dir,'chat-history.enc'),'utf8');
    assert.equal(disk.includes(marker),false);
    assert.equal(disk.includes('pinned'),false);
    assert.equal(disk.includes('new-project'),false);
  }finally{
    for(const name of ['chat-history.enc','chat-history.key','chat-history.previous.enc'])await fs.unlink(path.join(dir,name)).catch(e=>{if(e.code!=='ENOENT')throw e});
    await fs.rmdir(dir);
  }
});

test('attachment references survive sync without bytes and reject traversal',async()=>{
 const base=os.tmpdir(),dir=await fs.mkdtemp(path.join(base,'studio-attachment-history-'));
 assert.equal(path.dirname(dir),base);
 try{
 const history=createChatHistory(dir),ref={storage:'project',projectId:'test-project',path:'Attachments/AI-example.png',name:'AI-example.png',original:'screen.png',kind:'image',size:21};
 const lib={storage:'library',category:'Видео',name:'AI-test.mp4',original:'clip.mp4',kind:'video',size:300};
 const chat={id:'attachment-chat',title:'Test',updated:Date.now(),messages:[{role:'user',content:'synthetic',hadImage:true,attachmentRefs:[ref,lib],images:['not-saved']}]};
 const saved=await history.put({revision:0,chats:[chat]});assert.deepEqual(saved.chats[0].messages[0].attachmentRefs,[ref,lib]);assert.equal(saved.chats[0].messages[0].images,undefined);
 assert.deepEqual((await createChatHistory(dir).get()).chats[0].messages[0].attachmentRefs,[ref,lib]);
 for(const bad of [{...ref,path:'../private.png'},{...ref,name:'../x'},{...lib,category:'../secret'},{...lib,size:1e10}])await assert.rejects(history.put({revision:1,chats:[{...chat,messages:[{role:'user',content:'synthetic',attachmentRefs:[bad]}]}]}),{status:400});
 }finally{for(const n of ['chat-history.enc','chat-history.key','chat-history.previous.enc'])await fs.unlink(path.join(dir,n)).catch(e=>{if(e.code!=='ENOENT')throw e});await fs.rmdir(dir)}
});
