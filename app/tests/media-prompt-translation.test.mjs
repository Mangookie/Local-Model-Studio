import test from 'node:test';
import assert from 'node:assert/strict';
import {needsEnglish,translateMediaPrompts,TRANSLATOR_MODEL,TRANSLATION_SYSTEM} from '../media-prompt-translation.mjs';
const model='DreamShaper_8_pruned.safetensors';
test('English media prompts bypass the translator and normal multilingual requests stay original',async()=>{
 let calls=0;const translate=async()=>{calls++;throw Error('must not run')};
 assert.equal(needsEnglish(model,'A basket of apples'),false);assert.equal(needsEnglish(model,'A sign reading «Привет»'),false);assert.equal(needsEnglish('qwen3.5:0.8b','Напиши ответ'),false);
 assert.deepEqual(await translateMediaPrompts({model,prompt:'A basket of apples',negative:'blur',translate}),{prompt:'A basket of apples',negative:'blur'});assert.equal(calls,0);assert.equal(TRANSLATOR_MODEL,'qwen3.5:0.8b');
});
test('Russian descriptions and negative prompts translate once, preserving visible quoted text and original inputs',async()=>{
 const calls=[],translate=async s=>{calls.push(s);return JSON.stringify({translation:s.includes('надпись')?'A red sign reading «Привет»':'blurred background'})};const source={model,prompt:'Красная надпись «Привет»',negative:'размытый фон',translate};const out=await translateMediaPrompts(source);assert.deepEqual(out,{prompt:'A red sign reading «Привет»',negative:'blurred background'});assert.equal(source.prompt,'Красная надпись «Привет»');assert.deepEqual(calls,['Красная надпись «Привет»','размытый фон']);assert.equal(needsEnglish(model,'«яблоки»'),true);
});
test('invalid translations fail openly instead of silently passing Russian to English checkpoint',async()=>{
 await assert.rejects(translateMediaPrompts({model,prompt:'яблоки',translate:async()=>JSON.stringify({translation:'яблоки'})}),{status:502});await assert.rejects(translateMediaPrompts({model,prompt:'яблоки',translate:async()=>''}),{status:502});
});
test('image/video translation contract removes request wrappers and explicitly preserves scene fidelity',async()=>{
 for(const cue of ['only a concise English scene description','without request wrappers','identities and age','counts and plurals','spatial placement','actions and who does what','relationships','samovar is not a kettle','ambiguous misspelling','quoted visible lettering verbatim','add or omit elements'])assert.ok(TRANSLATION_SYSTEM.includes(cue),cue);
 let calls=0;const prompt='Создай картинку: яблоки на столе, пожилая женщина позади стола пьёт компот из самовара';
 const scene='Apples on a table; behind the table, an elderly woman drinking compote from a samovar.';
 const translated=await translateMediaPrompts({model,prompt,negative:undefined,translate:async source=>{calls++;assert.equal(source,prompt);return JSON.stringify({translation:scene});}});
 assert.equal(calls,1);assert.equal(translated.prompt,scene);
});
