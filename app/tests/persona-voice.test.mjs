import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createPersonas} from '../agent-personas.mjs';
import {DEFAULT_PERSONA_VOICE,normalizePersonaVoice,checkPersonaVoiceCatalog,inspectPersonaVoiceWav,personaVoiceOptions,winrtVoices,synthesizePersonaFastVoice,createPersonaVoicePreview} from '../persona-voice.mjs';
const catalog={fast:[{id:'winrt_a206e3cbb182c3af',label:'Fixture female',language:'ru'},{id:'winrt_fed0a46982e5f0bd',label:'Fixture male',language:'ru'}],natural:[{id:'aidar',label:'Fixture natural',language:'ru'},{id:'en_0',label:'Fixture English',language:'en'}],naturalBlocked:true};
const male={speechEngine:'fast',voice:catalog.fast[1].id,language:'ru'};
const regular={speechEngine:'natural',voice:'en_0',language:'en'};
const open=root=>createPersonas({dataDirectory:root,json:(_,status,value)=>({status,value}),body:req=>req.input,voiceCatalog:()=>catalog});
const request=(b,method,route,input)=>b.handle({method,input},{},new URL('http://localhost/v1'+route));
test('Voice choices are isolated, encrypted, retained after restart, available from catalog and CAS validated',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-persona-voice-unit-'));
 try{
  let b=open(root),r=await request(b,'GET','/personas');assert.deepEqual(r.value.profiles[0].voice,DEFAULT_PERSONA_VOICE);
  r=await request(b,'GET','/personas/voices?locale=en');assert.deepEqual(r.value,catalog);
  r=await request(b,'POST','/personas/change',{op:'create',revision:0,name:'Second',builtin:'pixelFox'});const second=r.value.activeId;
  r=await request(b,'POST','/personas/change',{op:'update',revision:1,profile:second,changes:{voice:male}});assert.equal(r.status,200);assert.deepEqual(r.value.profiles[0].voice,DEFAULT_PERSONA_VOICE);assert.deepEqual(r.value.profiles[1].voice,male);
  r=await request(b,'POST','/personas/change',{op:'update',revision:2,profile:'default',changes:{voice:regular}});assert.equal(r.status,200);
  assert.equal((await request(b,'POST','/personas/change',{op:'update',revision:2,profile:second,changes:{voice:male}})).status,409);
  for(const voice of [{...male,voice:'winrt_1234567890abcdef'},{...male,language:'en'},{...regular,voice:'en_999'},{...regular,voice:'../../bad'},{...male,spoof:'yes'},{...male,speechEngine:'regular'}]){
   assert.equal((await request(b,'POST','/personas/change',{op:'update',revision:3,profile:second,changes:{voice}})).status,400);
  }
  b=open(root);r=await request(b,'GET','/personas');assert.equal(r.value.revision,3);assert.deepEqual(r.value.profiles.map(p=>p.voice),[regular,male]);
  r=await request(b,'POST','/personas/change',{op:'update',revision:3,profile:second,changes:{name:'Renamed'}});assert.deepEqual(r.value.profiles[1].voice,male);
  const bytes=await fs.readFile(path.join(root,'agent-personas','profiles.enc'));assert.equal(bytes.includes(Buffer.from(male.voice)),false);
 }finally{const actual=await fs.realpath(root);assert.equal(path.dirname(actual),await fs.realpath(os.tmpdir()));assert.ok(path.basename(actual).startsWith('studio-persona-voice-unit-'));await fs.rm(actual,{recursive:true,force:true})}
});
test('voice validation rejects wrong language, invalid engine and untrusted IDs',()=>{
 assert.deepEqual(normalizePersonaVoice(DEFAULT_PERSONA_VOICE),DEFAULT_PERSONA_VOICE);
 assert.deepEqual(checkPersonaVoiceCatalog(male,catalog),male);
 assert.throws(()=>checkPersonaVoiceCatalog({...male,language:'en'},catalog));
 assert.throws(()=>normalizePersonaVoice({...male,voice:'(voice: x)'}));
 assert.throws(()=>normalizePersonaVoice({speechEngine:'natural',voice:'aidar'}));
 assert.throws(()=>inspectPersonaVoiceWav(Buffer.alloc(46)));
 const bytes=Buffer.alloc(48);bytes.write('RIFF');bytes.writeUInt32LE(40,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(16000,24);bytes.writeUInt32LE(32000,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(4,40);bytes.writeInt16LE(10,44);
 assert.equal(inspectPersonaVoiceWav(bytes).durationSeconds,2/16000);
 bytes[44]=0;assert.throws(()=>inspectPersonaVoiceWav(bytes));
});
test('Fixed previews reject arbitrary text, wrong voice-language or policy-blocked natural voice before renderer',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-persona-voice-preview-'));
 const calls=[],b=createPersonas({dataDirectory:root,json:(_,status,value)=>({status,value}),body:req=>req.input,voiceCatalog:()=>catalog,voicePreview:async q=>{calls.push(q);return {voice:q.voice,language:q.language,phrase:q.phrase,mime:'audio/wav',audio:'fixture'}}});
 try{
  const requestGood={engine:'fast',voice:male.voice,language:'ru',phrase:0};
  assert.equal((await request(b,'POST','/personas/voice-preview',requestGood)).status,200);
  for(const q of [{...requestGood,phrase:2},{...requestGood,language:'en'},{...requestGood,text:'arbitrary'},{...requestGood,engine:'__proto__'}])assert.equal((await request(b,'POST','/personas/voice-preview',q)).status,400);
  assert.equal((await request(b,'POST','/personas/voice-preview',{engine:'natural',voice:'en_0',language:'en',phrase:0})).status,503);assert.equal(calls.length,1);
 }finally{await fs.rmdir(root)}
});
test('Installed Windows voice synthesis preserves exact voice and provider',async t=>{
 if(process.platform!=='win32')return t.skip('Windows only');
 const rows=await winrtVoices();const z=rows.find(v=>v.provider==='sapi'&&v.language==='en');if(!z)return t.skip('No installed SAPI English voice');
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-persona-sapi-'));const target=path.join(tmp,'sample.wav');
 try{const r=await synthesizePersonaFastVoice({voice:z.id,language:'en',text:'Hello! I am your assistant. How can I help?',target});assert.equal(r.speech.engine,'windows-sapi');assert.equal(r.speech.voiceId,z.id);assert.equal(r.speech.voice,z.name);assert.equal(r.fallbackReason,undefined);assert.ok(inspectPersonaVoiceWav(await fs.readFile(target)).durationSeconds>1);const p=createPersonaVoicePreview();const a=await p({engine:'fast',voice:z.id,language:'en',phrase:1}),b=await p({engine:'fast',voice:z.id,language:'en',phrase:1});assert.equal(a.audio,b.audio);assert.equal(b.cached,true)}finally{await fs.unlink(target).catch(()=>{});await fs.rmdir(tmp)}
});
