import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {setTimeout as wait} from 'node:timers/promises';
import {normalizeOllamaModel,normalizeImageModel,scanOllamaModels,createLocalModelRegistry,createLocalModelPull} from '../local-model-registry.mjs';
import {registerLocalModelResource,modelResource,generationLimits} from '../model-resource.mjs';

async function fixture(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-model-registry-'));
  const cleanup=await fs.realpath(root);
  t.after(async()=>{if(path.basename(cleanup).startsWith('studio-model-registry-')&&path.dirname(cleanup)===await fs.realpath(os.tmpdir()))await fs.rm(cleanup,{recursive:true,force:true});});
  await fs.mkdir(path.join(root,'data'));
  const base=path.join(root,'local-ai','models','ollama'),blobs=path.join(base,'blobs');
  await fs.mkdir(blobs,{recursive:true});
  const digest='sha256:'+'1'.repeat(64),bytes=Buffer.alloc(64);
  await fs.writeFile(path.join(blobs,digest.replace(':','-')),bytes);
  const object={digest,size:bytes.length};
  const dir=path.join(base,'manifests','registry.ollama.ai','vendor','sample');
  await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(path.join(dir,'q4_K_M'),JSON.stringify({config:object,layers:[object]}));
  const images=path.join(root,'local-ai','tools','ComfyUI_windows_portable','ComfyUI','models','checkpoints');
  await fs.mkdir(images,{recursive:true});await fs.writeFile(path.join(images,'Test Image.safetensors'),'synthetic');
  return {root,dir};
}
test('Ollama IDs and checkpoint names are bounded and path-safe',()=>{
  assert.equal(normalizeOllamaModel('llama3.2'),'llama3.2:latest');
  assert.equal(normalizeOllamaModel('library/a:q4_K_M'),'a:q4_K_M');
  assert.equal(normalizeOllamaModel('vendor/a:1b'),'vendor/a:1b');
  for(const name of ['../foo','https://server/x','a:cloud','foo-cloud:a','a;rm','a:b c','a/b/c','a:b..c','a\\b','a:b\ncmd'])assert.throws(()=>normalizeOllamaModel(name));
  assert.equal(normalizeImageModel('Test Image.safetensors'),'Test Image.safetensors');
  for(const name of ['../anything.safetensors','C:\\anything.safetensors','fake.ckpt','fake.pt','a/b.safetensors'])assert.throws(()=>normalizeImageModel(name));
});
test('discover complete disk weights only and preserve namespaced model tags',async t=>{
  const {root,dir}=await fixture(t);
  await fs.writeFile(path.join(dir,'partial'),JSON.stringify({config:{digest:'sha256:'+'2'.repeat(64),size:64},layers:[{digest:'sha256:'+'1'.repeat(64),size:64}]}));
  const rows=await scanOllamaModels(root);
  assert.deepEqual(rows.map(m=>m.name),['vendor/sample:q4_K_M']);
  assert.ok(rows[0].suggestedGiB>=2);
});
test('registry validates, persists, updates without duplicated entries and supports SD 1.5',async t=>{
  const {root}=await fixture(t);
  const registry=createLocalModelRegistry({root});await registry.load();
  const id='vendor/sample:q4_K_M';
  await assert.rejects(registry.save({kind:'chat',id,requiredGiB:2}),/минимум/);
  const entry=await registry.save({kind:'chat',id,requiredGiB:4,label:'Моя модель'});
  assert.equal(entry.id,id);assert.equal(entry.custom,true);
  await registry.save({kind:'chat',id,requiredGiB:5,label:'Обновление'});
  await assert.rejects(registry.save({kind:'chat',id:'unknown:1b',requiredGiB:4}),/не найдена/);
  await assert.rejects(registry.save({kind:'image',id:'Test Image.safetensors'}),/Подтвердите/);
  await registry.save({kind:'image',id:'Test Image.safetensors',sd15:true});
  const reopened=createLocalModelRegistry({root});
  const rows=await reopened.load();assert.equal(rows.length,2);
  assert.deepEqual(rows.map(r=>r.id),[id,'Test Image.safetensors']);assert.equal(rows[0].requiredGiB,5);assert.equal(rows[0].label,'Обновление');
});
test('built-in entries cannot be overridden, custom floor is enforced and never overrides a built-in',async t=>{
  const {root}=await fixture(t);const id='vendor/sample:q4_K_M';
  const registry=createLocalModelRegistry({root,builtins:[{id}]});
  await assert.rejects(registry.save({kind:'chat',id,requiredGiB:6}),/основной каталог/);
  assert.equal(registerLocalModelResource('qwen3.5:0.8b',6),false);
  assert.equal(registerLocalModelResource(id,6),true);
  assert.equal(modelResource(id,5.9).available,false);assert.equal(modelResource(id,6).available,true);
  assert.equal(generationLimits(id,6).num_ctx,2048);
  assert.equal(registerLocalModelResource(id,7),true);assert.equal(modelResource(id,6).available,false);
});
async function idle(pull){for(let i=0;i<100&&pull.busy;i++)await wait(10);assert.equal(pull.busy,false);}
test('pull requires explicit confirmation, idle runtime, and uses a local API with mock stream',async t=>{
  const {root}=await fixture(t);let active=true,started=0,released=0,requested;
  const pull=createLocalModelPull({root,isBusy:()=>active,ensure:async()=>{started++;},release:async()=>{released++;},fetcher:async(url,options)=>{
    requested={url,input:JSON.parse(options.body)};
    return new Response(JSON.stringify({status:'pulling',digest:'sha256:'+'a'.repeat(64),total:1024,completed:1024})+'\n'+JSON.stringify({status:'success'})+'\n');
  }});
  assert.throws(()=>pull.start({id:'llama3.2:1b'}),/Подтвердите/);
  assert.throws(()=>pull.start({id:'llama3.2:1b',confirm:true}),/Дождитесь/);
  active=false;assert.equal(pull.start({id:'llama3.2:1b',confirm:true}).busy,true);
  await idle(pull);assert.equal(pull.status().phase,'done');
  assert.deepEqual(requested,{url:'http://127.0.0.1:11434/api/pull',input:{model:'llama3.2:1b',stream:true}});assert.equal(started,1);assert.equal(released,1);
});
test('pull limit and cancellation release lifecycle without success receipt',async t=>{
  const {root}=await fixture(t);let released=0;
  const over=createLocalModelPull({root,maxBytes:100,ensure:async()=>{},release:async()=>{released++;},fetcher:async()=>new Response(JSON.stringify({digest:'sha256:'+'a'.repeat(64),total:101,completed:1})+'\n')});
  over.start({id:'a:1b',confirm:true});await idle(over);assert.equal(over.status().phase,'error');assert.equal(released,1);
  const cancel=createLocalModelPull({root,ensure:async signal=>wait(200,undefined,{signal}),release:async()=>{released++;},fetcher:async()=>{throw Error('should not fetch');}});
  cancel.start({id:'b:1b',confirm:true});cancel.cancel();await idle(cancel);assert.equal(cancel.status().phase,'cancelled');assert.equal(released,2);
});
