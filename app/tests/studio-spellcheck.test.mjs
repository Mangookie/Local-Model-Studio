import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {collectSpellWords,createSpellcheck} from '../spellcheck.mjs';
test('mixed words, duplicates and exclusions',()=>{
 const text='Превет, дила? Helo ar you? Helo. https://exmple.org/wrnog a_b fooBar\nconst q = wrnog();\n`wrnog` $wrnog+x$ GPT CPU';
 const {tokens,positions}=collectSpellWords(text);
 const words=tokens.map(t=>t.word);
 assert.ok(words.includes('Превет')&&words.includes('дила')&&words.includes('Helo')&&words.includes('ar'));
 assert.ok(!words.includes('wrnog')&&!words.includes('GPT')&&!words.includes('CPU')&&!words.includes('exmple'));
 const id=tokens.find(x=>x.word==='Helo').id;assert.equal(positions.get(id).length,2);
});
test('bounded unique token count',()=>{
 const text=Array.from({length:300},(_,i)=>'word'+String.fromCharCode(97+Math.floor(i/26))+String.fromCharCode(97+i%26)).join(' ');
 const {tokens,limited}=collectSpellWords(text);assert.equal(tokens.length,220);assert.equal(limited,true);
});
test('real Windows local Russian and English spell checks',{skip:process.platform!=='win32'},async()=>{
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
 const service=createSpellcheck({root,idleMs:500});
 try {
  const text='Превет, как дила? Helo, how ar you?';
  const reply=await service.check({text});
  assert.ok(reply.languages.includes('ru')&&reply.languages.includes('en'));
  const byWord=Object.fromEntries(reply.errors.map(e=>[text.slice(e.start,e.start+e.length),e.suggestions]));
  assert.ok(byWord.Превет?.includes('Привет'));
  assert.ok(byWord.дила?.includes('дела'));
  assert.ok(byWord.Helo?.includes('Hello'));
  assert.ok(byWord.ar?.includes('are'));
  const valid=await service.check({text:'Привет, как дела? Hello, how are you?'});
  assert.equal(valid.errors.length,0);
  await assert.rejects(service.check({text:'x'.repeat(6001)}),{status:400});
  const abort=new AbortController(),abandoned=service.check({text:'Превет Helo'},{signal:abort.signal});abort.abort();await assert.rejects(abandoned,{status:503});
  let after;for(let i=0;i<50&&!after;i++){try{after=await service.check({text:'Превет Helo'})}catch(e){if(e.status!==429)throw e;await new Promise(r=>setTimeout(r,25))}}
  assert.ok(after&&after.errors.length===2,'Abandoned request drains; next request succeeds without worker restart');
 }finally{service.close()}
});
