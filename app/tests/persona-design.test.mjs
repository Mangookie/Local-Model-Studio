import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {DESIGN_ACTIONS,DESIGN_MOTIONS,validateDesignPlan,normalizeGeneratedDesign} from '../persona-design.mjs';
import {createPersonas} from '../agent-personas.mjs';
const plan={grid:['................','..00........00..','..010......010..','..0110....0110..','..011100001110..','..011111111110..','..011111111110..','..015111115110..','..015111115110..','..011122111110..','..011111111110..','...0113333110...','....00000000....','.....00..00.....','................','................'],motions:Object.fromEntries(DESIGN_ACTIONS.map((a,i)=>[a,{kind:DESIGN_MOTIONS[a][0],ms:800+i*120,power:1+i%3}]))};
const design={...plan,base:'#89a8dd',accent:'#f2b77f',style:'pixel',source:{kind:'local',model:'fixture-model'}};
test('AI design: inert exact dimensions, six bounded motions, user palette',()=>{
 assert.deepEqual(validateDesignPlan(plan),plan);assert.deepEqual(normalizeGeneratedDesign(design),design);
 for(const invalid of [{...plan,grid:plan.grid.slice(0,15)},{...plan,grid:[...plan.grid.slice(0,15),'<svg onload=x>']},{...plan,motions:{...plan.motions,idle:{kind:'script',ms:1000,power:1}}},{...plan,motions:{...plan.motions,idle:{kind:'bob',ms:100000,power:1}}},{...plan,motions:{...plan.motions,idle:{kind:'bob',ms:1000,power:99}}},{...plan,grid:Array(16).fill('................')}])assert.throws(()=>validateDesignPlan(invalid));
 assert.throws(()=>normalizeGeneratedDesign({...design,base:'url(https://evil.invalid)'}));assert.throws(()=>normalizeGeneratedDesign({...design,source:{kind:'online',model:'bad\nkey'}}));
});
test('atomic save, reload, revision conflicts, deletion and prior profile preserved',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-persona-generator-test-'));
 try{
  const request=(backend,method,route,input)=>backend.handle({method,input},{},new URL('http://127.0.0.1/v1'+route));
  const make=()=>createPersonas({dataDirectory:root,json:(_,status,value)=>({status,value}),body:req=>req.input});
  let b=make();const r=await request(b,'POST','/personas/change',{op:'createGenerated',revision:0,name:'Pixel AI',size:84,design});
  assert.equal(r.status,200);assert.equal(r.value.profiles.length,2);const p=r.value.profiles.at(-1),id=p.id;assert.equal(p.size,84);assert.deepEqual(p.design,design);
  const bad=await request(b,'POST','/personas/change',{op:'createGenerated',revision:1,name:'Bad',size:500,design});assert.equal(bad.status,400);
  const conflict=await request(b,'POST','/personas/change',{op:'createGenerated',revision:0,name:'Conflict',size:76,design});assert.equal(conflict.status,409);
  b=make();let fresh=await request(b,'GET','/personas');assert.equal(fresh.value.revision,1);assert.deepEqual(fresh.value.profiles.at(-1).design,design);assert.equal(fresh.value.profiles[0].id,'default');
  const enc=await fs.readFile(path.join(root,'agent-personas','profiles.enc'));assert.ok(!enc.includes(Buffer.from('Pixel AI'))&&!enc.includes(Buffer.from(design.grid[1])));
  fresh=await request(b,'POST','/personas/change',{op:'clearDesign',revision:1,profile:id,confirm:true});assert.equal(fresh.status,200);assert.equal(fresh.value.profiles.at(-1).design,undefined);
 }finally{const actual=await fs.realpath(root);assert.equal(path.dirname(actual),await fs.realpath(os.tmpdir()));assert.ok(path.basename(actual).startsWith('studio-persona-generator-test-'));await fs.rm(actual,{recursive:true,force:true})}
});

test('form guards shape even if weak model fills rectangle; all eight silhouettes differ and free shape is rejected',()=>{
 const raw={...plan,shape:'cat',grid:['................','.23451111111111.',...Array(13).fill('.11111111111111.'),'................']};
 const names=['cat','fox','rabbit','robot','slime','ghost','bird','dragon'];const grids=names.map(shape=>validateDesignPlan(raw,shape));
 assert.equal(new Set(grids.map(p=>p.grid.join(''))).size,8);
 for(const p of grids){assert.equal(p.grid.length,16);assert.ok(p.grid.every(r=>r.length===16));assert.ok(p.grid.join('').includes('5'));assert.ok(p.grid.join('').replace(/\./g,'').length<160);assert.deepEqual(validateDesignPlan(p),p)}
 assert.throws(()=>validateDesignPlan({...raw,shape:'custom'},'custom'));
});
