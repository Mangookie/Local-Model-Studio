import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createPersonas,inspectPersonaAsset,PERSONA_BUILTINS} from '../agent-personas.mjs';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZrsgAAAAASUVORK5CYII=';
const gif='R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
function fixture(root){
 const backend=createPersonas({dataDirectory:root,json:(_,status,value)=>({status,value}),body:req=>req.input});
 return async(method,route,input)=>{
  const response={writeHead(status,headers){this.status=status;this.headers=headers},end(bytes){return {status:this.status,headers:this.headers,bytes}}};
  return backend.handle({method,input},response,new URL('http://127.0.0.1/v1'+route))
 }
}
test('image assets: accept structurally bounded PNG and GIF; reject SVG, invalid base64, giant dimensions and oversized animation',()=>{
 assert.equal(inspectPersonaAsset(png).mime,'image/png');
 assert.equal(inspectPersonaAsset(gif).mime,'image/gif');
 assert.throws(()=>inspectPersonaAsset(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64')));
 assert.throws(()=>inspectPersonaAsset('!!!!'));
 const tooLarge=Buffer.from(png,'base64');tooLarge.writeUInt32BE(20000,16);assert.throws(()=>inspectPersonaAsset(tooLarge.toString('base64')));
 const tooMany=Buffer.from(gif,'base64'),firstImage=tooMany.indexOf(0x2c),imageBlock=tooMany.subarray(firstImage,tooMany.length-1);
 const many=Buffer.concat([tooMany.subarray(0,firstImage),...Array(121).fill(imageBlock),Buffer.from([0x3b])]);assert.throws(()=>inspectPersonaAsset(many.toString('base64')));
});
test('encrypted personas CRUD and bounded asset route, revision conflict, deletion confirmation, no writing before mutation',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-personas-unit-'));
 try{
  let req=fixture(root),res=await req('GET','/personas');assert.equal(res.status,200);assert.equal(res.value.profiles[0].name,'Исполнитель');assert.equal(res.value.revision,0);
  await assert.rejects(fs.stat(path.join(root,'agent-personas')),{code:'ENOENT'});
  res=await req('POST','/personas/change',{op:'create',revision:0,name:'Тестовый спутник',builtin:'lumen'});assert.equal(res.status,200);const id=res.value.activeId;assert.notEqual(id,'default');assert.equal(res.value.profiles.length,2);
  assert.equal((await req('POST','/personas/change',{op:'update',revision:0,profile:id,changes:{name:'Конфликт'}})).status,409);
  res=await req('POST','/personas/change',{op:'update',revision:1,profile:id,changes:{name:'Новый спутник',position:'custom',x:.3,y:.7,size:88,visible:false}});assert.equal(res.status,200);
  assert.equal(res.value.profiles.find(p=>p.id===id).visible,false);
  res=await req('POST','/personas/change',{op:'asset',revision:2,profile:id,action:'working',data:png});assert.equal(res.status,200);let a=res.value.profiles.find(p=>p.id===id).assets.working;assert.ok(a.id);assert.equal(a.data,undefined);
  const bytes=await req('GET','/personas/asset?profile='+id+'&action=working&id='+a.id);assert.equal(bytes.headers['Content-Type'],'image/png');assert.equal(bytes.headers['Cache-Control'],'no-store');assert.deepEqual(bytes.bytes,Buffer.from(png,'base64'));
  assert.equal((await req('GET','/personas/asset?profile=..%2f&action=working&id='+a.id)).status,400);
  assert.equal((await req('GET','/personas/asset?profile='+id+'&action=working&id='+'0'.repeat(64))).status,404);
  const store=path.join(root,'agent-personas','profiles.enc');const encrypted=await fs.readFile(store);assert.equal(encrypted.includes(Buffer.from('Новый спутник')),false);assert.equal(encrypted.includes(Buffer.from(png)),false);
  req=fixture(root);res=await req('GET','/personas');assert.equal(res.value.revision,3);assert.equal(res.value.activeId,id);assert.equal(res.value.profiles.find(p=>p.id===id).x,.3);
  assert.equal((await req('POST','/personas/change',{op:'delete',revision:3,profile:id})).status,400);
  res=await req('POST','/personas/change',{op:'clearAsset',revision:3,profile:id,action:'working',confirm:true});assert.equal(res.status,200);assert.deepEqual(res.value.profiles.find(p=>p.id===id).assets,{});
  res=await req('POST','/personas/change',{op:'delete',revision:4,profile:id,confirm:true});assert.equal(res.status,200);assert.equal(res.value.activeId,'default');
  assert.equal((await req('POST','/personas/change',{op:'delete',revision:5,profile:'default',confirm:true})).status,400);
  const damaged=await fs.readFile(store);damaged[damaged.length-1]^=1;await fs.writeFile(store,damaged);
  const corrupt=await req('GET','/personas');assert.equal(corrupt.status,500);
  assert.equal((await req('POST','/personas/change',{op:'create',revision:5,name:'Не заменять'})).status,500);
  assert.deepEqual(await fs.readFile(store),damaged);
 }finally{const actual=await fs.realpath(root);assert.equal(path.dirname(actual),await fs.realpath(os.tmpdir()));assert.ok(path.basename(actual).startsWith('studio-personas-unit-'));await fs.rm(actual,{recursive:true,force:true})}
});

test('new pixel characters preserve encrypted profile settings and reject unknown builtins',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-personas-unit-'));
 try{
  const req=fixture(root);
  for(const [i,builtin] of PERSONA_BUILTINS.filter(x=>x.startsWith('pixel')).entries()){
   const res=await req('POST','/personas/change',{op:'create',revision:i,name:'Пиксельный '+i,builtin});assert.equal(res.status,200);assert.equal(res.value.profiles.at(-1).builtin,builtin);
  }
  const fresh=await fixture(root)('GET','/personas');assert.equal(fresh.status,200);assert.equal(fresh.value.profiles.length,6);
  assert.equal((await req('POST','/personas/change',{op:'create',revision:5,name:'Bad',builtin:'https://example.invalid/sprite'})).status,400);
  assert.equal((await req('GET','/personas')).value.revision,5);
 }finally{const actual=await fs.realpath(root);assert.equal(path.dirname(actual),await fs.realpath(os.tmpdir()));assert.ok(path.basename(actual).startsWith('studio-personas-unit-'));await fs.rm(actual,{recursive:true,force:true})}
});

test('six-state persona package import is atomic, bounded, authenticated by route and survives restart',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-personas-unit-'));
 try{
  const req=fixture(root),assets=Object.fromEntries(['idle','thinking','working','success','error','recording'].map(k=>[k,png]));
  const good={op:'createImported',revision:0,name:'Package test',size:80,assets};
  assert.equal((await req('POST','/personas/change',good)).status,400);
  assert.equal((await req('POST','/personas/import',{...good,assets:{...assets,extra:png}})).status,400);
  assert.equal((await req('POST','/personas/import',{...good,assets:{...assets,error:'!!!!'}})).status,400);
  assert.equal((await req('POST','/personas/import',{...good,assets:{...assets,recording:Buffer.from('<svg></svg>').toString('base64')}})).status,400);
  assert.equal((await req('POST','/personas/import',{...good,size:200})).status,400);
  assert.equal((await req('GET','/personas')).value.revision,0);await assert.rejects(fs.stat(path.join(root,'agent-personas')),{code:'ENOENT'});
  const saved=await req('POST','/personas/import',good);assert.equal(saved.status,200);assert.equal(saved.value.revision,1);const id=saved.value.activeId,p=saved.value.profiles.find(x=>x.id===id);
  assert.notEqual(id,'default');assert.equal(p.name,'Package test');assert.equal(p.size,80);assert.equal(p.builtin,'pixelBot');assert.deepEqual(Object.keys(p.assets).sort(),Object.keys(assets).sort());assert.ok(Object.values(p.assets).every(x=>x.id&&x.data===undefined));
  assert.equal((await req('POST','/personas/import',good)).status,409);assert.equal((await req('GET','/personas')).value.profiles.length,2);
  const fresh=fixture(root),again=await fresh('GET','/personas');assert.equal(again.value.activeId,id);assert.equal(again.value.revision,1);const data=await fresh('GET','/personas/asset?profile='+id+'&action=recording&id='+p.assets.recording.id);assert.deepEqual(data.bytes,Buffer.from(png,'base64'));
  assert.equal((await req('POST','/personas/import',{op:'delete',revision:1,profile:id,confirm:true})).status,400);assert.equal((await req('GET','/personas')).value.profiles.length,2);
 }finally{const actual=await fs.realpath(root);assert.equal(path.dirname(actual),await fs.realpath(os.tmpdir()));assert.ok(path.basename(actual).startsWith('studio-personas-unit-'));await fs.rm(actual,{recursive:true,force:true})}
});
test('rules follow the current profile name, stay isolated and encrypted',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-personas-unit-'));
 try{
  const req=fixture(root);let r=await req('GET','/personas');assert.match(r.value.profiles[0].baseRules,/Исполнитель/);
  r=await req('POST','/personas/change',{op:'create',revision:0,name:'Лиса',builtin:'pixelFox'});const id=r.value.activeId;
  r=await req('POST','/personas/change',{op:'update',revision:1,profile:id,changes:{rules:'Говори спокойно',name:'Фокс'}});assert.equal(r.status,200);assert.match(r.value.profiles.find(p=>p.id===id).baseRules,/Фокс/);assert.doesNotMatch(r.value.profiles.find(p=>p.id===id).baseRules,/Лиса/);assert.equal(r.value.profiles.find(p=>p.id==='default').rules,'');
  const backend=createPersonas({dataDirectory:root,json:(_,status,value)=>({status,value}),body:req=>req.input});assert.match(await backend.activeRules(),/Фокс.*[\s\S]*Говори спокойно/);assert.doesNotMatch(await backend.activeRules({includeCustom:false}),/Говори спокойно/);assert.ok(!(await fs.readFile(path.join(root,'agent-personas','profiles.enc'))).includes(Buffer.from('Говори спокойно')));
  assert.equal((await req('POST','/personas/change',{op:'update',revision:2,profile:id,changes:{rules:'x'.repeat(801)}})).status,400);
  await req('POST','/personas/change',{op:'select',revision:2,profile:'default'});assert.match(await backend.activeRules(),/Исполнитель/);assert.doesNotMatch(await backend.activeRules(),/Говори спокойно/);
 }finally{const actual=await fs.realpath(root);assert.equal(path.dirname(actual),await fs.realpath(os.tmpdir()));assert.ok(path.basename(actual).startsWith('studio-personas-unit-'));await fs.rm(actual,{recursive:true,force:true})}
});
