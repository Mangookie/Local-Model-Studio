import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {speechVoiceOptions} from '../speech-voice-catalog.mjs';

test('voice API catalog exposes only complete packs and does not expose local paths or hashes',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-voice-catalog-test-'));
 try{
  await fs.mkdir(path.join(root,'app'));await fs.mkdir(path.join(root,'local-ai','models'),{recursive:true});
  const manifest=JSON.parse(await fs.readFile(new URL('../speech-voices.json',import.meta.url),'utf8'));
  for(const p of manifest.packages)p.size=3;
  await fs.writeFile(path.join(root,'app','speech-voices.json'),JSON.stringify(manifest));
  for(const p of manifest.packages)await fs.writeFile(path.join(root,'local-ai','models',p.file),'abc');
  const result=await speechVoiceOptions(root);
  const category=path.join(root,'local-ai','models','speech-synthesis');await fs.mkdir(category);for(const p of manifest.packages)await fs.rename(path.join(root,'local-ai','models',p.file),path.join(category,p.file));assert.equal((await speechVoiceOptions(root)).total,152,'new grouped layout retains all voices');
  const en=await speechVoiceOptions(root,"en");assert.equal(en.total,152);assert.equal(en.groups[2].voices[117].label,"English 118 · female");assert.equal(en.groups[2].voices[1].label,"English 002 · male");assert.deepEqual(en.groups.flatMap(g=>g.voices.map(v=>v.id)),result.groups.flatMap(g=>g.voices.map(v=>v.id)));
  assert.equal(result.total,152);assert.deepEqual(result.groups.map(g=>g.voices.length),[5,29,118]);
  assert.equal(result.groups[2].voices[117].id,'en_117');
  assert.equal(result.groups[2].voices[117].label,'Английский 118 · женский');
  assert.equal(result.groups[2].voices[1].label,'Английский 002 · мужской');
  assert.ok(result.groups.flatMap(g=>g.voices).every(v=>/ · (женский|мужской)$/.test(v.label)));
  assert.equal(result.groups[1].voices.find(v=>v.id==='ru_kejilgan').label,'Кежилган · мужской');
  assert.equal(result.groups[2].voices.filter(v=>v.label.endsWith('женский')).length,68);
  assert.equal(result.groups[2].voices.filter(v=>v.label.endsWith('мужской')).length,50);
  assert.deepEqual(result.groups[0].voices.filter(v=>['xenia','kseniya'].includes(v.id)).map(v=>v.label),['Ксения 1 · женский','Ксения 2 · женский']);
  assert.equal(result.groups[1].voices.find(v=>v.id==='ru_alexandr').label,'Александр · мужской');
  assert.ok(!JSON.stringify(result).includes('.pt'));assert.ok(!JSON.stringify(result).includes('sha256'));
  await fs.writeFile(path.join(category,manifest.packages[2].file),'invalid length');
  assert.equal((await speechVoiceOptions(root)).total,34);
 }finally{const actual=await fs.realpath(root);if(path.dirname(actual)===await fs.realpath(os.tmpdir())&&path.basename(actual).startsWith('studio-voice-catalog-test-'))await fs.rm(actual,{recursive:true,force:true})}
});

test('browser markers lazily load available voices and preserve old and new IDs',async()=>{
 const groups=[{engine:'silero-v5-ru',language:'ru',label:'Official',voices:[{id:'aidar',label:'Айдар',language:'ru',engine:'silero-v5-ru'}]},{engine:'silero-v5-cis',language:'ru',label:'CIS',voices:[{id:'ru_alexandr',label:'Александр',language:'ru',engine:'silero-v5-cis'}]},{engine:'silero-v3-en',language:'en',label:'English',voices:[{id:'en_117',label:'English 118',language:'en',engine:'silero-v3-en'}]}];
 let calls=0;const context={window:{},api:async(route)=>{calls++;assert.equal(route,'/speech/voices');return {groups,total:3}}};
 vm.runInNewContext(await fs.readFile(new URL('../public/media-markers.js',import.meta.url),'utf8'),context);
 const m=context.window.StudioMediaMarkers;
 assert.equal(calls,0);assert.equal(m.voiceLabel('ru_alexandr'),null);
 assert.equal(await m.loadVoiceOptions(),true);assert.equal(await m.loadVoiceOptions(),false);assert.equal(calls,1);
 assert.equal(m.voiceLabel('ru_alexandr'),'Александр');assert.equal(m.voiceLabel('en_117'),'English 118');assert.equal(m.voiceLabel('missing'),null);
 assert.equal(m.makePrompt('speech','speech','en_117','(голос: en_0) Hello'),'(голос: en_117) Hello');
 assert.equal(m.makePrompt('chat','speech','ru_alexandr','Озвучь: (голос: ru_karina) Привет'),'Озвучь: (голос: ru_alexandr) Привет');
 context.window.StudioChatIntent={speechLiteral:()=> 'Привет, подружка!',mediaCompound:()=>false};
 assert.equal(m.makePrompt('chat','speech','baya','Смотри, я хочу, чтобы ты сделал мне звучку вот этой фразы различными голосами.\nПривет, подружка!'),'Озвучь: (голос: baya) Привет, подружка!');
 assert.match(m.makePrompt('speech','speech','en_117','Hello world',0,5),/\(голос: en_117\).*Hello.*\(голос: en_0\).*world/);
});
