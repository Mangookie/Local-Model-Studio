import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createCustomVoices,selectReference} from '../custom-voices.mjs';
import {normalizePersonaVoice,checkPersonaVoiceCatalog} from '../persona-voice.mjs';

function pcm(seconds=8){const b=Buffer.alloc(seconds*48000);for(let n=0;n<b.length/2;n++)b.writeInt16LE(Math.round(6000*Math.sin(n/12)),n*2);return b}
test('reference selection limits, silence rejection and bounded PCM WAV',()=>{
 assert.throws(()=>selectReference(Buffer.alloc(8*48000)),{status:400});
 assert.throws(()=>selectReference(pcm(2)),{status:400});
 assert.throws(()=>selectReference(pcm(181)),{status:400});
 const reference=selectReference(pcm(129));
 assert.equal(reference.durationSeconds,129);assert.equal(reference.referenceSeconds,12);assert.equal(reference.wav.toString('ascii',0,4),'RIFF');
});
test('custom voice store requires consent, validates audio, encrypts source/reference and preserves exact ID',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-custom-voice-test-'));let workerCalls=0;
 const custom=createCustomVoices({dataDirectory:root,workerStatus:async()=>({available:true}),decode:async()=>pcm(),worker:async(args)=>{workerCalls++;assert.equal(args.language,'en');assert.equal(args.text,'Hello!');assert.ok(args.reference.startsWith('UklGR'));await fs.writeFile(args.target,selectReference(pcm()).wav,{flag:'wx'});return {durationSeconds:8,elapsedMs:1}}});
 try{
  const input={name:'Test voice',gender:'',extension:'ogg',consent:true,audio:Buffer.from('private-audio-fixture').toString('base64')};
  assert.deepEqual((await custom.list()).custom,[]);
  await assert.rejects(custom.importVoice({...input,consent:false}),{status:400});
  await assert.rejects(custom.importVoice({...input,audio:'not-base64'}),{status:400});
  await assert.rejects(custom.importVoice({...input,extension:'exe'}),{status:400});
  const v=await custom.importVoice(input);assert.ok(v.id.startsWith('clone_'));assert.equal(v.available,true);assert.equal(v.reference,undefined);assert.equal(v.audio,undefined);
  await assert.rejects(custom.importVoice(input),{status:409});
  const dir=path.join(root,'custom-voices',v.id);assert.equal((await fs.readFile(path.join(dir,'source.enc'))).includes(Buffer.from('private-audio-fixture')),false);assert.equal((await fs.readFile(path.join(dir,'profile.enc'))).includes(Buffer.from('Test voice')),false);
  const c=await custom.list();assert.equal(c.custom.length,1);assert.equal(c.custom[0].name,input.name);assert.equal(normalizePersonaVoice({speechEngine:'custom',voice:v.id,language:'ru'}).voice,v.id);
  assert.equal(checkPersonaVoiceCatalog({speechEngine:'custom',voice:v.id,language:'en'},c).voice,v.id);
  assert.throws(()=>normalizePersonaVoice({speechEngine:'custom',voice:'',language:'auto'}),{status:400});
  const target=path.join(root,'sample.wav');const r=await custom.synthesize({voice:v.id,language:'en',text:'Hello!',target});assert.equal(r.speech.engine,'chatterbox-onnx');assert.equal(r.speech.voiceId,v.id);assert.equal(workerCalls,1);
  await assert.rejects(custom.synthesize({voice:v.id,language:'en',text:'Hello!',target}),{status:409});assert.equal(workerCalls,1);
  await assert.rejects(custom.remove(v.id,false),{status:400});
  assert.equal((await custom.remove(v.id,true)).deleted,true);assert.equal((await custom.list()).custom.length,0);
  await assert.rejects(custom.synthesize({voice:v.id,language:'en',text:'Hello!',target:path.join(root,'another.wav')}),{status:404});
 }finally{await fs.rm(root,{recursive:true,force:true})}
});
