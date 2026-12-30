import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {localModelPath,comfyModelPath,comfyModelDirectories,modelCategories,modelLocation,MODEL_CATEGORIES} from '../model-layout.mjs';
import {scanImageModels} from '../local-model-registry.mjs';
test('canonical folder, legacy fallback, 11 private categories and deduplicated scanner',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-layout-test-'));t.after(async()=>{const p=await fs.realpath(root);assert.equal(path.dirname(p),await fs.realpath(os.tmpdir()));assert.ok(path.basename(p).startsWith('studio-layout-test-'));await fs.rm(p,{recursive:true,force:true})});
 const base=path.join(root,'local-ai','models'),legacy=path.join(base,'whisper-small'),canonical=path.join(base,'speech-recognition','whisper-small');
 await fs.mkdir(legacy,{recursive:true});assert.equal(localModelPath(root,'whisper-small'),legacy);await fs.mkdir(canonical,{recursive:true});assert.equal(localModelPath(root,'whisper-small'),canonical);
 const [main,old]=comfyModelDirectories(root,'checkpoints');await fs.mkdir(main,{recursive:true});await fs.mkdir(old,{recursive:true});await fs.writeFile(path.join(main,'model.safetensors'),'new');await fs.writeFile(path.join(old,'model.safetensors'),'legacy');await fs.writeFile(path.join(old,'other.safetensors'),'model');
 assert.equal(comfyModelPath(root,'checkpoints','model.safetensors'),path.join(main,'model.safetensors'));assert.equal(comfyModelPath(root,'checkpoints','other.safetensors'),path.join(old,'other.safetensors'));const found=await scanImageModels(root);assert.equal(found.length,2);assert.equal(found.find(x=>x.name==='model.safetensors').bytes,3);
 assert.throws(()=>localModelPath(root,'../secret'));assert.throws(()=>comfyModelPath(root,'checkpoints','../secret'));assert.throws(()=>comfyModelDirectories(root,'..'));
 assert.equal(Object.keys(MODEL_CATEGORIES).length,11);assert.deepEqual(modelCategories({kind:'chat',id:'qwen2.5-coder:7b'}),['code']);assert.deepEqual(modelCategories({kind:'chat',id:'qwen3.5:4b',capabilities:['vision']}),['language','vision']);assert.deepEqual(modelCategories({kind:'transcription',id:'whisper-base'}),['speech-recognition']);assert.equal(modelLocation({kind:'chat',id:'qwen3.5:4b'}).storage,'ollama-shared');
});
