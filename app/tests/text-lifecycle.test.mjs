import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {textWorkerEnvironment} from '../text-lifecycle.mjs';
test('CPU-only text worker bypasses GPU discovery while keeping local isolation',()=>{
 const root=path.resolve('fixture');const input={LOCAL_AI_CPU_ONLY:'1',OLLAMA_VULKAN:'true',OLLAMA_LLM_LIBRARY:'vulkan',OLLAMA_HOST:'0.0.0.0:11434',OLLAMA_NO_CLOUD:'0'};
 const env=textWorkerEnvironment(root,input);assert.equal(env.OLLAMA_LLM_LIBRARY,'cpu');assert.equal(env.OLLAMA_VULKAN,'false');assert.equal(env.GGML_VK_VISIBLE_DEVICES,'-1');assert.equal(env.CUDA_VISIBLE_DEVICES,'-1');assert.equal(env.OLLAMA_HOST,'127.0.0.1:11434');assert.equal(env.OLLAMA_NO_CLOUD,'1');assert.equal(env.OLLAMA_MODELS,path.join(root,'local-ai','models','ollama'));assert.equal(input.OLLAMA_VULKAN,'true');
});
test('explicit non-CPU mode retains configured Vulkan selection',()=>{
 const env=textWorkerEnvironment('fixture',{LOCAL_AI_CPU_ONLY:'0',OLLAMA_VULKAN:'true',OLLAMA_LLM_LIBRARY:'vulkan'});assert.equal(env.OLLAMA_VULKAN,'true');assert.equal(env.OLLAMA_LLM_LIBRARY,'vulkan');assert.equal(env.GGML_VK_VISIBLE_DEVICES,undefined);
});
