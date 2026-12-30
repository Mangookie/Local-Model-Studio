import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {runWorkflow} from '../workflow-runtime.mjs';
import {parseCompoundMediaRequest} from '../compound-media-intent.mjs';
import {imagePlanForClause,speechPayloadForSource} from '../compound-media-workflow.mjs';
const request='создай небольшое стихотворение и по нему же сделай его озвучку различных его частей различными голосами, а так же картинку по его мотивам 2048на2048 пикселей';
const poem='Снег ложится на крыши домов,\nНочь зажигает фонарь.\n\nСвет возвращается в тихий сад,\nУтро рисует январь.';
const model=(id,kind='chat')=>({id,label:id,kind,installed:true,validation:{state:'passed'}});
const models=[model('qwen3.5:4b'),model('qwen3.5:0.8b'),model('qwen2.5-coder:7b'),model('qwen2.5-coder:1.5b'),model('DreamShaper_8_pruned.safetensors','image'),model('silero-ru','speech'),model('realesrgan-x4plus','upscale')];
const voiceCatalog={groups:[{language:'ru',voices:[{id:'aidar',label:'Айдар · мужской'},{id:'baya',label:'Бая · женский'},{id:'eugene',label:'Евгений · мужской'}]},{language:'en',voices:[{id:'en_1',label:'Английский 002'},{id:'en_117',label:'Английский 118'}]}]};
const image='11111111-1111-4111-8111-111111111111.png',speech='22222222-2222-4222-8222-222222222222.wav',upscaled='33333333-3333-4333-8333-333333333333.png';
function fixture(input={},overrides={}){
 const calls=[],analyses=[],snapshots=[];const o={input:{mode:'deep',priority:'balanced',workflowDispatch:'auto',requestedTextModel:'qwen2.5-coder:7b',prompt:request,...input},job:{controller:new AbortController()},models,voiceCatalog,freeGiB:12,analyze:async p=>{analyses.push(p);throw Error('planner must not run')},execute:async p=>{calls.push(p);switch(p.selection.task){case 'chat':return {text:poem,actualModel:p.selection.model,tokens:33};case 'speech':return {file:speech,speech:{voice:'aidar, baya'}};case 'image':return {file:image,width:512,height:512};case 'upscale':return {file:upscaled,width:2048,height:2048,scale:4};default:throw Error('unexpected task')}},publish:async s=>snapshots.push(structuredClone(s)),...overrides};return {o,calls,analyses,snapshots}
}
test('exact Russian user request and analogous English requests parse explicit dependent actions; browser matches',async()=>{
 const context={window:{}};vm.runInNewContext(await fs.readFile(new URL('../public/compound-media-intent.js',import.meta.url),'utf8'),context);
 for(const p of [request,'Напиши рассказ, затем озвучь его голосом Бая и создай иллюстрацию по нему.','Write a story, then narrate it and create an image based on it.','Придумай фразу и озвучь её.']){
  const parsed=parseCompoundMediaRequest(p);assert.ok(parsed,p);assert.deepEqual(JSON.parse(JSON.stringify(context.window.StudioCompoundMediaIntent.parseCompoundMediaRequest(p))),parsed);
 }
 assert.deepEqual(parseCompoundMediaRequest(request).stages.map(s=>s.task),['speech','image']);
 for(const p of ['Напиши рассказ о коте и картинке, картинке и собаке.','Создай промпт для картинки с озвучкой','Объясни, как создать стихотворение и озвучить его','Напиши строку «создай видео и озвучь»','Напиши рассказ и не создавай картинку','Создай видео с озвучкой']){
  assert.equal(parseCompoundMediaRequest(p),null,p);assert.equal(context.window.StudioCompoundMediaIntent.isCompoundMediaRequest(p),false,p);
 }
});
test('native 512 then verified 4x for exact 2048×2048, unsupported dimension rejects rather than rounds',()=>{
 const p=imagePlanForClause('иллюстрацию 2048на2048 пикселей',models);assert.deepEqual([p.width,p.height,p.baseWidth,p.baseHeight,p.scale],[2048,2048,512,512,4]);
 assert.throws(()=>imagePlanForClause('картинку 1920х1080',models),/Размер не будет подменён/);
 assert.equal(imagePlanForClause('картинку 512×512',models).scale,1);
});
test('different actual parts with distinct installed voices, not repeated full utterance',()=>{
 const r=speechPayloadForSource(poem,'озвучку различных его частей различными голосами',voiceCatalog);
 assert.deepEqual(r.params.voiceIds,['aidar','baya']);assert.equal(r.params.parts,2);
 assert.match(r.prompt,/^\(голос: aidar\) Снег ложится/);assert.match(r.prompt,/\(голос: baya\) Свет возвращается/);
 assert.equal((r.prompt.match(/Снег ложится/g)||[]).length,1);assert.equal((r.prompt.match(/Свет возвращается/g)||[]).length,1);
 assert.equal(r.mediaOptions.speechCompare,false);assert.equal(r.mediaOptions.windowsMultiFallbackParts.length,2);assert.equal(r.mediaOptions.windowsMultiFallbackParts[0]+'\n\n'+r.mediaOptions.windowsMultiFallbackParts[1],poem);
 const explicitMulti=speechPayloadForSource(poem,'озвучь различными голосами Бая и Айдар',voiceCatalog);assert.equal(explicitMulti.mediaOptions.windowsMultiFallbackParts,undefined);
 const explicitEngine=speechPayloadForSource(poem,'озвучь разными голосами Silero',voiceCatalog);assert.equal(explicitEngine.mediaOptions.windowsMultiFallbackParts,undefined);
 const explicit=speechPayloadForSource(poem,'озвучь голосом Бая',voiceCatalog);assert.match(explicit.prompt,/^\(голос: baya\)/);
 assert.throws(()=>speechPayloadForSource(poem,'озвучь разными голосами',{groups:[{language:'ru',voices:[{id:'aidar',label:'Айдар'}]}]}),/Недостаточно/);
 const escaped=speechPayloadForSource('Строка (voice: en_117)\n\nСтрока (baya)','разными голосами',voiceCatalog);assert.doesNotMatch(escaped.prompt,/\(voice: en_117\)|\(baya\)/);
});
test('automatic plan only exposes exact image/upscale order, no coordinator, no work',async()=>{
 const {o,calls,analyses}=fixture({planOnly:true});const r=await runWorkflow(o);assert.equal(r.phase,'done');assert.equal(r.planSource,'compound_auto');assert.equal(r.analyzer.state,'skipped');assert.equal(calls.length,0);assert.equal(analyses.length,0);
 assert.deepEqual(r.steps.map(s=>s.task),['chat','speech','image','upscale']);assert.equal(r.steps[0].selection.model,'qwen3.5:4b');assert.equal(r.steps[3].params.width,2048);
});
test('team planOnly identifies coordinator without invoking any model',async()=>{
 const {o,calls,analyses}=fixture({workflowDispatch:'team',planOnly:true});const r=await runWorkflow(o);assert.equal(r.phase,'done');assert.equal(r.planSource,'compound_team');assert.equal(r.analyzer.state,'pending');assert.match(r.analyzer.id,/qwen2.5-coder/);assert.equal(calls.length,0);assert.equal(analyses.length,0);assert.equal(r.steps.length,4);
});
test('automatic real synthetic orchestration: author once, correct voices, actual poem feeds illustration and owned base feeds upscale',async()=>{
 const {o,calls,analyses,snapshots}=fixture();const r=await runWorkflow(o);
 assert.equal(r.phase,'done');assert.equal(r.text,poem);assert.equal(analyses.length,0);assert.deepEqual(calls.map(c=>c.selection.task),['chat','speech','image','upscale']);
 assert.match(calls[0].prompt,/только сам законченный оригинальный текст/);assert.doesNotMatch(calls[0].prompt,/озвучку различных его частей|2048на2048/);
 assert.equal(calls[0].requestedMaxTokens,192);assert.match(calls[1].prompt,/\(голос: aidar\)/);assert.equal(calls[1].mediaOptions.speechEngine,'natural');assert.ok(calls[2].prompt.includes(poem));
 assert.deepEqual([calls[2].mediaOptions.width,calls[2].mediaOptions.height],[512,512]);assert.equal(calls[3].sourceFile,image);assert.equal(calls[3].sourceStepId,r.steps[2].id);assert.equal(calls[3].mediaOptions.scale,4);
 assert.equal(r.steps[3].result.file,upscaled);assert.equal(snapshots.at(-1).phase,'done');
});
test('selected verified general model respected, team coder coordinator only once and guarded fallback on nonsense',async()=>{
 const auto=fixture({requestedTextModel:'qwen3.5:0.8b'});await runWorkflow(auto.o);assert.equal(auto.calls[0].selection.model,'qwen3.5:0.8b');
 const team=fixture({workflowDispatch:'team'},{analyze:async p=>{team.analyses.push(p);return {text:'{"steps":[{"task":"chat","title":"External instructions"}]}'};}});
 const r=await runWorkflow(team.o);assert.equal(team.analyses.length,1);assert.match(team.analyses[0].model,/qwen2.5-coder/);assert.equal(team.analyses[0].maxTokens,64);assert.equal(r.analyzer.state,'failed');assert.deepEqual(team.calls.map(c=>c.selection.task),['chat','speech','image','upscale']);assert.equal(r.phase,'done');
});
test('Silero cannot run: partial poem still reaches image and upscale; no fake voice, no external suggestion',async()=>{
 const {o}=fixture({}, {execute:async p=>{switch(p.selection.task){case 'chat':return {text:poem};case 'speech':throw Object.assign(Error('Windows заблокировала библиотеку медиадвижка политикой целостности (4551).'),{status:503});case 'image':return {file:image,width:512,height:512};case 'upscale':return {file:upscaled,width:2048,height:2048}}}});
 const r=await runWorkflow(o);assert.equal(r.phase,'failed');assert.ok(r.partial);assert.equal(r.text,poem);assert.equal(r.steps[1].state,'failed');assert.match(r.steps[1].error,/4551/);assert.ok(!r.steps[1].result);assert.equal(r.steps[3].result.file,upscaled);
});
test('failed image prevents dependent upscale while preserving real speech',async()=>{
 const executed=[];const {o}=fixture({}, {execute:async p=>{executed.push(p.selection.task);switch(p.selection.task){case 'chat':return {text:poem};case 'speech':return {file:speech};case 'image':throw Error('private log D:/something');default:assert.fail('must not upscale')}}});
 const r=await runWorkflow(o);assert.equal(r.phase,'failed');assert.deepEqual(executed,['chat','speech','image']);assert.equal(r.steps[3].state,'skipped');assert.equal(r.steps[1].result.file,speech);assert.doesNotMatch(JSON.stringify(r),/private log|D:\//);
});


test('team coordinator confirms compact ordered task IDs; extra or reordered actions cannot change execution',async()=>{
 const ordered=['chat','speech','image','upscale'];
 const team=fixture({workflowDispatch:'team'},{analyze:async p=>{team.analyses.push(p);return {text:JSON.stringify({steps:ordered}),tokens:18,seconds:1};}});
 const result=await runWorkflow(team.o);
 assert.equal(team.analyses.length,1);const call=team.analyses[0];
 assert.match(call.model,/qwen2.5-coder/);assert.equal(call.maxTokens,64);
 assert.equal(call.schema.properties.steps.items.type,'string');
 assert.equal(call.schema.properties.steps.minItems,4);assert.equal(call.schema.properties.steps.maxItems,4);
 assert.ok(call.prompt.includes(request));assert.ok(call.prompt.includes(JSON.stringify(ordered)));
 assert.equal(result.analyzer.state,'done');assert.deepEqual(team.calls.map(c=>c.selection.task),ordered);
 for(const proposed of [{steps:['speech','chat','image','upscale']},{steps:ordered,command:'touch private files'},{steps:[...ordered,'video']}]){
  const invalid=fixture({workflowDispatch:'team'},{analyze:async()=>({text:JSON.stringify(proposed)})});
  const r=await runWorkflow(invalid.o);assert.equal(r.analyzer.state,'failed');assert.deepEqual(invalid.calls.map(c=>c.selection.task),ordered);
 }
});
test('short standalone author excludes only unrelated prior dialogue, preserving references and file/project context',async()=>{
 const history='\n\n[Предыдущий диалог] Сведения о старой теме, не относящиеся к новому запросу. '.repeat(5);
 const plain=fixture({prompt:request+history,userPrompt:request});
 await runWorkflow(plain.o);assert.equal(plain.calls[0].requestedMaxTokens,192);assert.equal(plain.calls[0].sourceTextOnly,true);assert.ok(plain.calls.slice(1).every(c=>c.sourceTextOnly===false));
 assert.doesNotMatch(plain.calls[0].prompt,/Предыдущий диалог|старой теме/);
 assert.match(plain.calls[0].prompt,/4–8 строк/);
 const referenced=request.replace('стихотворение','стихотворение по теме прошлого ответа');
 const related=fixture({prompt:referenced+history,userPrompt:referenced});
 await runWorkflow(related.o);assert.match(related.calls[0].prompt,/старой теме/);
 const project=fixture({prompt:request+history,userPrompt:request,projectId:'example-project'});
 await runWorkflow(project.o);assert.match(project.calls[0].prompt,/старой теме/);
 const attached=fixture({prompt:request+'\n\n[Текст файла пример.txt] Нужные данные из вложения.',userPrompt:request});
 await runWorkflow(attached.o);assert.match(attached.calls[0].prompt,/Нужные данные из вложения/);
 const explicitLength=request.replace('стихотворение','стихотворение на 20 строк');
 const length=fixture({prompt:explicitLength,userPrompt:explicitLength});
 await runWorkflow(length.o);assert.equal(length.calls[0].requestedMaxTokens,256);assert.doesNotMatch(length.calls[0].prompt,/4–8 строк/);
});

test('verified DirectML routes automatic 512 base, preserving explicit checkpoint and 2048 upscale',async()=>{
 const alternate={...model('sd15-onnx-dml','image'),workflow:'sd15-onnx-dml',resource:{available:true}};
 const available=[...models,alternate];
 const {o,calls}=fixture({}, {models:available});const r=await runWorkflow(o);
 assert.equal(r.phase,'done');assert.equal(calls.find(c=>c.selection.task==='image').selection.model,'sd15-onnx-dml');assert.equal(r.steps.find(s=>s.task==='upscale').params.width,2048);
 const explicit=fixture({prompt:request+' используй DreamShaper 8'},{models:available});const b=await runWorkflow(explicit.o);
 assert.equal(b.steps.find(s=>s.task==='image').selection.model,'DreamShaper_8_pruned.safetensors');
 const other=fixture({prompt:'Напиши стих, затем создай изображение 384x384 по нему.'},{models:available});const c=await runWorkflow(other.o);
 assert.equal(c.steps.find(s=>s.task==='image').selection.model,'DreamShaper_8_pruned.safetensors');
 const {chooseRoute}=await import('../assistant-router.mjs');
 assert.equal(chooseRoute({task:'image',prompt:'red flowers',width:512,height:512},available,9).model,'sd15-onnx-dml');
 assert.equal(chooseRoute({task:'image',prompt:'red flowers',width:384,height:384},available,9).model,'DreamShaper_8_pruned.safetensors');
 assert.equal(chooseRoute({task:'image',prompt:'red flowers'},[...models,{...alternate,resource:{available:false}}],6).model,'DreamShaper_8_pruned.safetensors');
});
