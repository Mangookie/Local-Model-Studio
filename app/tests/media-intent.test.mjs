import test from 'node:test';
import assert from 'node:assert/strict';
import {explicitMediaIntent,directMediaIntent,latestMediaPrompt,validateWorkflowMediaInput,workflowMediaSource,mediaCompound,directMediaPayload} from '../media-intent.mjs';
import {chooseRoute,directMediaKind} from '../assistant-router.mjs';
import {runWorkflow} from '../workflow-runtime.mjs';
import {explicitSpeechText} from '../speech-text.mjs';

const exact='я хочу, чтобы ты создал мне картинку, где лежат яблоки на столе';
const ref=(kind,name)=>({storage:'library',category:'Tests',name,original:name,kind,size:6});
const promptInput=(prompt,more={})=>({mode:'deep',priority:'balanced',prompt,userPrompt:prompt,...more});
const models=['qwen3.5:0.8b','qwen3.5:4b','qwen3.5:9b','DreamShaper_8_pruned.safetensors','Realistic_Vision_V6.0_NV_B1.safetensors','silero-ru','animatediff','pp-ocrv5-mobile-ru','realesrgan-x4plus','whisper-small','rife-v4'].map(id=>({id,label:id,installed:true,validation:{state:'passed'}}));
test('exact observed Russian request routes to actual image specialist in both modes',()=>{
 for(const mode of ['quick','deep']){const input={mode,prompt:exact};assert.equal(directMediaKind(input),'image');assert.equal(chooseRoute(input,models,6).task,'image');assert.match(chooseRoute({...input,task:directMediaKind(input)},models,6).model,/DreamShaper|Realistic/);}
 assert.equal(directMediaIntent({...promptInput(exact),planOnly:true}),null);
 assert.equal(directMediaIntent({...promptInput(exact),planOnly:true},{allowPlanOnly:true}),'image');
});
test('polite creation and direct literal TTS; no linguistic planner for a standalone operation',()=>{
 for(const [prompt,task] of [['Хочу, чтобы ты мне нарисовал картинку с яблоками','image'],['можешь сгенерировать видео с яблоками','video'],['Could you generate a photo of apples?','image'],['Я хочу, чтобы ты озвучил: Привет!','speech'],['Озвучь: Сначала привет, затем до свидания.','speech'],['Нарисуй кота','image']]){
  assert.equal(directMediaIntent(promptInput(prompt)),task,prompt);
 }
 assert.equal(explicitSpeechText('Я хочу, чтобы ты озвучил: Привет!'),'Привет!');
 assert.equal(directMediaIntent(promptInput('Озвучь «Привет!», затем создай видео')),null);
 assert.equal(directMediaIntent(promptInput('Придумай фразу и озвучь её')),null);
});
test('text-only instructions and old conversation do not authorize a media worker',()=>{
 for(const prompt of ['Как создать картинку?','Объясни, как рисовать изображение','Не создавай картинку','Создай промпт для картинки','Напиши описание к фотографии','Нарисуй график y=x^2','Создай код для генерации изображения','Я хочу узнать, как создать картинку','Расскажи о картинках','Напиши строку «создай картинку»']){
  assert.equal(directMediaIntent(promptInput(prompt)),null,prompt);assert.equal(explicitMediaIntent(prompt),null,prompt);
 }
 const input={mode:'deep',prompt:'Объясни это\n\n[Предыдущий диалог] user: '+exact};
 assert.equal(latestMediaPrompt(input),'Объясни это');assert.equal(directMediaKind(input),null);
 assert.throws(()=>validateWorkflowMediaInput({...input,userPrompt:exact}),{status:400});
});
test('explicit multi-operation prompts remain in real workflow, not image-only',async()=>{
 const prompt='Напиши текст, затем создай картинку с яблоками';assert.equal(directMediaKind(promptInput(prompt)),null);
 for(const p of ['Создай изображение и объясни решение','Создай изображение. Затем объясни.','Создай изображение, затем объясни решение'])assert.ok(mediaCompound(p));
 const calls=[];
 const r=await runWorkflow({input:promptInput(exact),models,freeGiB:10,job:{controller:new AbortController()},analyze:async p=>{calls.push(p.schema?.properties?.steps?.items?.properties?.task?.enum);return {text:JSON.stringify({steps:[{task:'chat',title:'False refusal',prompt:'Text only'}]})}},execute:async p=>{assert.equal(p.selection.task,'image');return {file:'fake-receipt.png'}},publish:async()=>{}});
 assert.ok(calls[0].includes('image'));assert.equal(r.planSource,'fallback');assert.equal(r.steps[0].result.file,'fake-receipt.png');
 const blocked=await runWorkflow({input:promptInput('Создай промпт для картинки'),models,freeGiB:10,job:{controller:new AbortController()},analyze:async p=>p.format==='json'?{text:JSON.stringify({steps:[{task:'image',title:'Unrequested',prompt:'Apples'}]})}:{text:JSON.stringify({verdict:'pass',findings:'Text prompt only',answer:''})},execute:async p=>{assert.equal(p.selection.task,'chat');return {text:'English prompt only'}},publish:async()=>{}});
 assert.equal(blocked.planSource,'fallback');assert.ok(blocked.steps.every(x=>x.task==='chat'));
});
test('file operations use the exact current original, not an old image or unrelated attachment',()=>{
 for(const [prompt,kind,name,task,model] of [
  ['Улучши качество фотографии','image','sample.jpg','upscale','realesrgan-x4plus'],
  ['Сделай фото чётче','image','sample.png','upscale','realesrgan-x4plus'],
  ['Убери пятно с фотографии','image','sample.png','edit','Realistic_Vision_V6.0_NV_B1.safetensors'],
  ['Прочитай текст с картинки','image','sample.webp','ocr','pp-ocrv5-mobile-ru'],
  ['Расшифруй аудио','audio','sample.aac','transcription','whisper-small'],
  ['Расшифруй речь в видео','video','sample.mp4','transcription','whisper-small'],
  ['Сделай видео плавнее','video','sample.mp4','interpolate','rife-v4']
 ]){const input=promptInput(prompt,{mediaAttachment:ref(kind,name),mediaAttachmentCount:1});validateWorkflowMediaInput(input);assert.equal(directMediaKind(input),task,prompt);assert.equal(workflowMediaSource(input,task).ref.name,name);assert.equal(chooseRoute({...input,task},models,6).model,model);}
 assert.throws(()=>workflowMediaSource(promptInput('Улучши качество фото',{image:'oldImage'}),'upscale'),{status:400});
 assert.throws(()=>workflowMediaSource(promptInput('Улучши качество фото',{mediaAttachment:ref('audio','sound.wav')}),'upscale'),{status:400});
 assert.throws(()=>workflowMediaSource(promptInput('Улучши качество фото',{mediaAttachmentCount:2}),'upscale'),{status:400});
 const image=promptInput('Сделай из этого фото видео',{mediaAttachment:ref('image','my-photo.jpg')});assert.equal(directMediaKind(image),'video');assert.throws(()=>workflowMediaSource(image,'video'),{status:400});
 const generated=promptInput(exact,{image:'oldImage'});assert.equal(directMediaKind(generated),'image');assert.equal(workflowMediaSource(generated,'image'),null);
});
test('attachment admission rejects traversal, extension spoofing, ambiguous and foreign-project input',()=>{
 for(const r of [{...ref('image','../escape.png')},{...ref('image','code.exe')},{...ref('audio','picture.png')},{...ref('image','sample.png'),category:'..'},{storage:'project',projectId:'other',path:'Attachments/sample.png',name:'sample.png',kind:'image',size:10}]){
  assert.throws(()=>validateWorkflowMediaInput(promptInput('Улучши фото',{mediaAttachment:r})),{status:400});
 }
 const r={storage:'project',projectId:'test-project',path:'Attachments/sample.jpeg',name:'sample.jpeg',kind:'image',size:10};const input=promptInput('Улучши фото',{projectId:'test-project',mediaAttachment:r,mediaAttachmentCount:1});validateWorkflowMediaInput(input);assert.equal(workflowMediaSource(input,'upscale').extension,'jpg');
 assert.throws(()=>validateWorkflowMediaInput({...input,mediaAttachmentCount:2}),{status:400});
});

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {readLibraryMediaAttachment} from '../file-exchange.mjs';
test('selected library media read uses exact original bytes and refuses stale size or path',{timeout:30000},async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-media-ref-')),library=path.join(temp,'Files To(or)Frow Local Model'),dir=path.join(library,'Files'),category=path.join(dir,'Tests'),name='fixture.png',file=path.join(category,name);
 const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uUAAAAASUVORK5CYII=','base64');
 try{
  await fs.mkdir(category,{recursive:true});await fs.writeFile(file,bytes);
  const attachment={...ref('image',name),size:bytes.length};
  assert.deepEqual(await readLibraryMediaAttachment(temp,attachment,new AbortController().signal),bytes);
  await assert.rejects(readLibraryMediaAttachment(temp,{...attachment,size:1}),{status:409});
  await assert.rejects(readLibraryMediaAttachment(temp,{...attachment,name:'../fixture.png'}),{status:400});
 }finally{await fs.unlink(file).catch(()=>{});for(const d of [category,dir,library,temp])await fs.rmdir(d).catch(()=>{});}
});

// Composer prefixes are ordinary user text, and must behave identically for quick/deep.
test('composer media markers retain explicit parameters and never confuse graph text with media intent',()=>{
 const input=(mode,prompt,extra={})=>({mode,priority:'balanced',prompt,userPrompt:prompt,...extra});
 for(const mode of ['quick','deep']){
  const speech=input(mode,'Озвучь: (голос: Бая) Построй график и объясни его.');
  assert.equal(directMediaIntent(speech),'speech');
  assert.equal(directMediaPayload(speech,'speech').prompt,'(голос: Бая) Построй график и объясни его.');
  const image=input(mode,'Создай изображение: кот с книгой. Стиль: акварель');
  assert.equal(directMediaIntent(image),'image');
  assert.equal(directMediaPayload(image,'image').prompt,'кот с книгой. Стиль: акварель');
  const imageChart=input(mode,'Создай изображение: плакат с графиком y=x^2');
  assert.equal(directMediaIntent(imageChart),'image');
  const video=input(mode,'Создай видео: птицы на озере');
  assert.equal(directMediaIntent(video),'video');
  assert.equal(directMediaPayload(video,'video').prompt,'птицы на озере');
  const upscale=input(mode,'Улучши фото (2×)',{mediaAttachment:ref('image','sample.png'),mediaAttachmentCount:1});
  assert.equal(directMediaIntent(upscale),'upscale');
  assert.equal(directMediaPayload(upscale,'upscale').scale,2);
  assert.equal(workflowMediaSource(upscale,'upscale').ref.name,'sample.png');
  const ocr=input(mode,'Распознай текст на фото',{mediaAttachment:ref('image','sample.jpg'),mediaAttachmentCount:1});
  assert.equal(directMediaIntent(ocr),'ocr');
  assert.equal(workflowMediaSource(ocr,'ocr').ref.name,'sample.jpg');
  const asr=input(mode,'Распознай речь (язык: en)',{mediaAttachment:ref('audio','sample.wav'),mediaAttachmentCount:1});
  assert.equal(directMediaIntent(asr),'transcription');
  assert.equal(directMediaPayload(asr,'transcription').language,'en');
  assert.equal(workflowMediaSource(asr,'transcription').ref.name,'sample.wav');
  const motion=input(mode,'Сделай видео плавнее',{mediaAttachment:ref('video','sample.mp4'),mediaAttachmentCount:1});
  assert.equal(directMediaIntent(motion),'interpolate');
  assert.equal(workflowMediaSource(motion,'interpolate').ref.name,'sample.mp4');
  assert.equal(directMediaIntent(input(mode,'Построй график y=x^2')),null);
  assert.throws(()=>directMediaPayload(input(mode,'Распознай речь (язык: xx)'),'transcription'),{status:400});
  assert.throws(()=>workflowMediaSource(input(mode,'Улучши фото (4×)'),'upscale'),{status:400});
  const contextual={...input(mode,'Улучши фото (4×)'),prompt:'Улучши фото (4×)\n\n[Предыдущий диалог] Улучши фото (2×)'};
  assert.equal(directMediaPayload(contextual,'upscale').scale,4);
 }
});
