import test from 'node:test';
import assert from 'node:assert/strict';
import {QWEN_IMAGE21_ID,QWEN_IMAGE21_FILES,qwenImage21Installed,qwenImage21Resource,assertQwenImage21Resources,qwenImage21Workflow} from '../qwen-image21.mjs';
test('Qwen Image requires all three complete files',async()=>{
 const files=new Map(QWEN_IMAGE21_FILES.map(([dir,name,size])=>[dir+'/'+name,size]));
 const stat=async(dir,name)=>({isFile:()=>files.has(dir+'/'+name),size:files.get(dir+'/'+name)});
 assert.equal(await qwenImage21Installed(stat),true);
 files.delete(QWEN_IMAGE21_FILES[2].slice(0,2).join('/'));
 assert.equal(await qwenImage21Installed(stat),false);
});
test('Qwen Image refuses insufficient memory and unsupported modes',()=>{
 assert.equal(qwenImage21Resource(9).available,false);
 assert.throws(()=>assertQwenImage21Resources(9),e=>e.code==='LOCAL_MODEL_MEMORY');
 assert.throws(()=>assertQwenImage21Resources(32,{video:true}),e=>e.status===400);
 assert.throws(()=>assertQwenImage21Resources(32,{edit:true}),e=>e.status===400);
 assert.equal(assertQwenImage21Resources(32).available,true);
});
test('Qwen native Turbo workflow has three separate weights, eight steps and valid connections',()=>{
 const g=qwenImage21Workflow({prompt:'blue circle',negative:'',width:512,height:384,seed:42,filenamePrefix:'test'});
 assert.equal(g['1'].inputs.unet_name,QWEN_IMAGE21_ID);
 assert.equal(g['2'].inputs.type,'qwen_image');
 assert.equal(g['5'].inputs.width,512);
 assert.equal(g['8'].inputs.noise_seed,42);
 assert.equal(g['13'].inputs.sigmas.split(',').length,9);
 assert.equal(g['7'].class_type,'SaveImage');
 for(const n of Object.values(g))for(const v of Object.values(n.inputs))if(Array.isArray(v))assert.ok(g[v[0]]);
});