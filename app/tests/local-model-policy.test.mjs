import test from 'node:test';
import assert from 'node:assert/strict';
import {selectLocalModel,classifyLocalTask,comparableLatency} from '../local-model-policy.mjs';
import {chooseRoute,buildAssistantInput} from '../assistant-router.mjs';
const chat=(id,extra={})=>({id,kind:'chat',installed:true,resource:{available:true},capabilities:['completion'],...extra});
const media=(id,kind,extra={})=>({id,kind,installed:true,validation:{state:'passed'},...extra});
const fast=chat('qwen3.5:0.8b',{capabilities:['completion','vision','tools']}),balanced=chat('qwen3.5:4b',{capabilities:['completion','vision','tools']}),strong=chat('qwen3.5:9b',{capabilities:['completion','vision','tools']}),coder=chat('qwen2.5-coder:7b'),smallCoder=chat('qwen2.5-coder:1.5b'),xlCoder=chat('qwen2.5-coder:14b');
const dream=media('DreamShaper_8_pruned.safetensors','image'),real=media('Realistic_Vision_V6.0_NV_B1.safetensors','image'),onnx=media('sd15-onnx-dml','image'),video=media('animatediff','video');
const catalog=[fast,balanced,strong,coder,smallCoder,xlCoder,dream,real,onnx,video,media('whisper-small','transcription'),media('silero-ru','speech'),media('realesrgan-x4plus','upscale'),media('rife-v4','interpolate'),media('pp-ocrv5-mobile-ru','ocr')];
const run=(task,input={},freeGiB=10,inv=catalog,metrics=[])=>selectLocalModel({task,input,catalog:inv,freeGiB,metrics});
test('narrow standalone intent, not mere length',()=>{
 for(const prompt of ['Привет!','Спасибо.','Переведи на русский: Good morning','Correct spelling: helo'])assert.equal(run('chat',{prompt}).model.id,fast.id,prompt);
 for(const prompt of ['Реши x^2=4','Как подключить API?','Привет! Расскажи, как работает программа','Да','Проверь','Продолжай','Что мне делать с болью?'])assert.notEqual(run('chat',{prompt}).model.id,fast.id,prompt);
 assert.equal(classifyLocalTask('code',{prompt:'Напиши код на Python: hello world'}),'simple-code');assert.equal(run('code',{prompt:'Напиши код на Python: hello world'}).model.id,smallCoder.id);
});
test('quality and context gates preserve configured baseline, never tiny on complex',()=>{
 for(const extra of [{reasoning:true},{projectId:'id'},{selectedFiles:['file']},{messages:[{role:'user',content:'x'},{role:'assistant',content:'y'},{role:'user',content:'Привет'}]},{attachments:[{}]},{webSources:[{}]},{format:'json'},{quality:'quality'}])assert.notEqual(run('chat',{prompt:'Привет',...extra}).model.id,fast.id,JSON.stringify(extra));
 assert.equal(run('chat',{prompt:'Реши уравнение',defaultModel:coder.id}).model.id,coder.id);
 assert.equal(run('code',{prompt:'Исправь алгоритм сортировки'}).model.id,coder.id);
 assert.equal(run('code',{prompt:'Исправь алгоритм сортировки'},14).model.id,xlCoder.id);
 assert.throws(()=>run('code',{prompt:'Исправь алгоритм сортировки'},5),{status:503});
 assert.throws(()=>run('chat',{prompt:'Докажи'},3),{status:503});
});
test('explicit model authority is preserved or rejected, never silently replaced',()=>{
 assert.equal(run('chat',{prompt:'Привет',model:coder.id}).model.id,coder.id);
 assert.equal(run('chat',{prompt:'Реши уравнение',model:fast.id}).mode,'explicit');
 assert.throws(()=>run('chat',{model:coder.id},3),{status:503});
 assert.throws(()=>run('chat',{model:'unknown'}),{status:400});
 assert.throws(()=>run('chat',{model:real.id}),{status:503});
 assert.equal(run('chat',{prompt:'Привет',model:'auto'}).model.id,fast.id);
 assert.throws(()=>run('chat',{model:balanced.id},10,[{...balanced,installed:false}]),{status:503});
});
test('vision uses actual capability + vision RAM; never tiny for readings; tools gate',()=>{
 assert.equal(run('vision',{prompt:'Что написано на фото?',requireVision:true},6).model.id,balanced.id);
 assert.throws(()=>run('vision',{prompt:'Прочитай формулу',requireVision:true},3),{status:503});
 assert.throws(()=>run('vision',{model:coder.id},12),{status:503});
 assert.equal(run('vision',{prompt:'Какого цвета фон?',requireVision:true}).model.id,fast.id);
 assert.equal(run('agent',{prompt:'Привет'}).model.id,balanced.id);
 assert.throws(()=>run('agent',{model:coder.id}),{status:503});
});
test('all media operations choose compatible installed specialists, preserve requested settings',()=>{
 assert.equal(run('image',{prompt:'red flowers'}).model.id,onnx.id);
 assert.equal(run('image',{prompt:'Фотореалистичный портрет'}).model.id,real.id);
 assert.equal(run('image',{prompt:'red flowers',quality:'quality'}).model.id,dream.id);
 assert.equal(run('image',{prompt:'red flowers',width:768,height:512}).model.id,dream.id);
 assert.equal(run('image',{prompt:'red flowers'},10,[dream,{...onnx,validation:null}]).model.id,dream.id);
 assert.equal(run('edit',{file:'fixture.jpg'}).model.id,real.id);
 assert.throws(()=>run('edit',{model:onnx.id,file:'fixture.jpg'}),{status:503});
 assert.equal(run('video',{}).executionModel,dream.id);
 assert.equal(run('video',{model:real.id}).executionModel,real.id);
 assert.throws(()=>run('video',{},10,[video]),{status:503});
 for(const [kind,id] of Object.entries({transcription:'whisper-small',speech:'silero-ru',ocr:'pp-ocrv5-mobile-ru',upscale:'realesrgan-x4plus',interpolate:'rife-v4'}))assert.equal(run(kind).model.id,id);
 const input={task:'upscale',file:'fixture.png',scale:4,width:2048,height:2048};assert.deepEqual(buildAssistantInput(input,chooseRoute(input,catalog,10)),{...input,model:'realesrgan-x4plus',async:true});
});
test('latency only from enough comparable completed cold samples, no queue or partial rows',()=>{
 const row=(model,ms,inputTokens=64)=>({kind:'chat',model,state:'done',metrics:{queuedMs:99999,usage:{inputTokens,outputTokens:24,generationMs:ms,promptEvalMs:100,engineLoadMs:600,partial:false}}});
 const few=[row(fast.id,4000),row(balanced.id,1000)],rows=[...Array.from({length:3},()=>row(fast.id,4000)),...Array.from({length:3},()=>row(balanced.id,1000))];
 assert.equal(comparableLatency(fast.id,few),null);assert.equal(run('chat',{prompt:'Привет'},10,catalog,few).model.id,fast.id);
 const selected=run('chat',{prompt:'Привет'},10,catalog,rows);assert.equal(selected.model.id,balanced.id);assert.equal(selected.measured,true);
 assert.equal(comparableLatency(fast.id,rows.map(r=>({...r,metrics:{usage:{...r.metrics.usage,partial:true}}}))),null);
 assert.equal(comparableLatency(fast.id,Array.from({length:3},()=>row(fast.id,10,500))),null);
});
