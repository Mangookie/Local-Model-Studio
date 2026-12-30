import {test} from 'node:test';
import assert from 'node:assert/strict';
const {runWorkflow}=await import(process.env.LOCAL_AI_WORKFLOW_STAGE==='1'?'../workflow-runtime.stage.mjs':'../workflow-runtime.mjs');
const m=(id)=>({id,label:id,installed:true,validation:{state:'passed'}});
const models=['qwen3.5:0.8b','qwen3.5:4b','qwen3.5:9b','qwen2.5-coder:1.5b','qwen2.5-coder:7b','DreamShaper_8_pruned.safetensors','Realistic_Vision_V6.0_NV_B1.safetensors','silero-ru','animatediff'].map(m);
const one=JSON.stringify({steps:[{task:'chat',title:'Explain',prompt:'Explain recursion'}]});
const two=JSON.stringify({steps:[{task:'chat',title:'Plan',prompt:'Make plan'},{task:'code',title:'Code',prompt:'Write code'},{task:'chat',title:'Summary',prompt:'Summarize'}]});
const review=(verdict='pass',findings='Checked stated assumptions',answer='')=>({text:JSON.stringify({verdict,findings,answer}),tokens:30,seconds:2});
function config(overrides={}){
 const calls=[],snapshots=[],analyses=[];
 const o={input:{mode:'quick',priority:'fast',prompt:'Explain recursion'},job:{controller:new AbortController()},models,freeGiB:10,
 analyze:async p=>{analyses.push(p);return p.format==='json'?{text:one,tokens:25,seconds:3}:review()},
 execute:async p=>{calls.push(p);return {text:'Actual local output',tokens:42,seconds:5}},publish:async s=>snapshots.push(structuredClone(s)),...overrides};
 return {o,calls,snapshots,analyses};
}
test('quick uses actual light analyzer and exact fast worker text; no review',async()=>{
 const {o,calls,analyses,snapshots}=config();
 const r=await runWorkflow(o);assert.equal(r.text,'Actual local output');assert.equal(analyses[0].model,'qwen3.5:0.8b');assert.equal(calls[0].selection.model,'qwen3.5:0.8b');assert.equal(calls[0].prompt,o.input.prompt);assert.equal(r.verification.state,'not_requested');assert.equal(snapshots.at(-1).phase,'done');
});
test('deep chooses verified 9B at safe 9 GiB; plan-only no workers or reviewer',async()=>{
 const {o,calls,analyses}=config({input:{mode:'deep',priority:'quality',prompt:'Explain recursion',planOnly:true},freeGiB:9});
 const r=await runWorkflow(o);assert.equal(analyses[0].model,'qwen3.5:9b');assert.equal(r.steps[0].selection.model,'qwen3.5:9b');assert.equal(r.steps.at(-1).role,'review');assert.equal(calls.length,0);assert.equal(analyses.length,1);
});
test('deep memory fallback and unverified strong model rejected with actual rationale',async()=>{
 const {o,analyses}=config({input:{mode:'deep',priority:'quality',prompt:'Explain recursion'},freeGiB:7});
 await runWorkflow(o);assert.equal(analyses[0].model,'qwen3.5:4b');
 const c=config({input:{mode:'deep',priority:'quality',prompt:'Explain recursion'},models:models.map(x=>x.id==='qwen3.5:9b'?{...x,validation:null}:x)});
 const r=await runWorkflow(c.o);assert.equal(r.analyzer.id,'qwen3.5:4b');assert.match(r.analyzer.reason,/нет проверенного/);
 const low=config({input:{mode:'deep',priority:'quality',prompt:'Explain recursion'},freeGiB:5});
 const lowResult=await runWorkflow(low.o);assert.equal(lowResult.analyzer.id,'qwen3.5:0.8b');assert.match(lowResult.analyzer.reason,/5,2 ГиБ/);
});
test('malicious model and path rejected, no unrequested media, separate review real',async()=>{
 const {o,calls}=config({input:{mode:'deep',priority:'balanced',prompt:'Explain image generation; do not generate image'},analyze:async({format})=>format==='json'?{text:JSON.stringify({steps:[{task:'image',title:'evil',prompt:'evil',model:'attacker',path:'x'}]})}:review()});
 const r=await runWorkflow(o);assert.equal(calls.length,1);assert.equal(r.steps[0].task,'chat');assert.equal(r.verification.state,'done');
});
test('explicit image allows actual artifact but not extra video; receipt only, not visual inspection',async()=>{
 const {o}=config({input:{mode:'deep',priority:'balanced',prompt:'Нарисуй картинку с котом'},analyze:async()=>({text:JSON.stringify({steps:[{task:'image',title:'Кот',prompt:'Кот'},{task:'video',title:'Видео',prompt:'Видео'}]})}),execute:async p=>{assert.equal(p.selection.task,'image');return {file:'generated-cat.png'}}});
 const r=await runWorkflow(o);assert.equal(r.steps.length,1);assert.equal(r.steps[0].result.file,'generated-cat.png');assert.match(r.text,/generated-cat.png/);assert.equal(r.verification.scope,'artifact_receipt');assert.equal(r.verification.verdict,'receipt_only');
});
test('malformed plan defaults to code when requested, quality uses specialized 7B',async()=>{
 const {o}=config({input:{mode:'quick',priority:'quality',prompt:'Напиши код Python'},analyze:async()=>({text:'bad'})});
 const r=await runWorkflow(o);assert.equal(r.steps[0].selection.model,'qwen2.5-coder:7b');
});
test('no verified feasible text worker fails before execution',async()=>{
 const {o,calls}=config({input:{mode:'quick',priority:'quality',prompt:'Напиши код Python'},freeGiB:1});
 await assert.rejects(runWorkflow(o),{status:503});assert.equal(calls.length,0);
});
test('worker stages sequential, real previous context, specialist routing, structured review',async()=>{
 let active=0,executed=0,reviewed=0;
 const {o}=config({input:{mode:'deep',priority:'balanced',prompt:'Implement a function',projectId:'alpha',selectedFiles:['notes.md']},analyze:async p=>{if(p.format==='json')return {text:two};reviewed++;assert.equal(p.role,'review');assert.match(p.prompt,/worker output/);return review('needs_revision','One boundary case was missing','Corrected final result');},execute:async p=>{
 assert.equal(active,0);active++;executed++;assert.equal(p.projectId,'alpha');assert.deepEqual(p.selectedFiles,['notes.md']);if(executed>1)assert.match(p.prompt,/worker output/);await new Promise(r=>setTimeout(r,5));active--;return {text:'worker output',tokens:52,seconds:6};
 }});
 const r=await runWorkflow(o);assert.equal(executed,3);assert.equal(reviewed,1);assert.equal(r.steps[1].selection.model,'qwen2.5-coder:7b');assert.equal(r.steps.at(-1).role,'review');assert.equal(r.steps[1].inputs[0].stepId,'step-1');assert.equal(r.steps[1].result.tokens,52);assert.match(r.text,/Corrected final result/);assert.equal(r.verification.verdict,'needs_revision');
});
test('math screenshot single-step plan becomes two distinct roles and independent algebra review',async()=>{
 const prompts=[],reviews=[];
 const {o}=config({freeGiB:5,input:{mode:'deep',priority:'quality',prompt:'Реши уравнение с параметром: (t+3)(a t+5−3a)=0, t=x+1/x, ровно два действительных x.',attachmentEvidence:'OCR формул'},analyze:async p=>{
 if(p.format==='json')return {text:JSON.stringify({steps:[{task:'chat',title:'Решение',prompt:'Найди значения параметра'}]})};
 reviews.push(p);assert.match(p.system,/\|t\|≥2/);assert.match(p.system,/вырожденные/);assert.match(p.prompt,/ошибочное заключение/);return review('needs_revision','Нужны область |t|≥2, a=0, совпадение корней и граничные случаи.','a=0, a=5/6 или 1<a<5');
 },execute:async p=>{prompts.push(p);return {text:p.role==='analysis'?'Разбор ограничений':'ошибочное заключение: a>35/36',tokens:100}}});
 const r=await runWorkflow(o);assert.equal(prompts.length,2);assert.equal(prompts[0].role,'analysis');assert.equal(prompts[1].role,'solution');assert.match(prompts[1].prompt,/Разбор ограничений/);assert.equal(reviews.length,1);assert.equal(reviews[0].model,'qwen2.5-coder:1.5b');assert.equal(r.steps.length,3);assert.equal(r.steps[2].inputs.length,2);assert.match(r.text,/a=0, a=5\/6 или 1<a<5/);assert.equal(r.verification.verdict,'needs_revision');assert.match(r.synthesisNote,/распознавании/);
});
test('memory resampled before real stage; explicit feasible fallback traced',async()=>{
 let samples=[10,10,5,6];const {o,calls}=config({input:{mode:'deep',priority:'quality',prompt:'Explain recursion'},getFreeGiB:()=>samples.shift()??6});
 const r=await runWorkflow(o);assert.equal(r.analyzer.id,'qwen3.5:9b');assert.equal(calls[0].selection.model,'qwen3.5:0.8b');assert.equal(r.verification.model,'qwen3.5:4b');
 let n=0;const c=config({input:{mode:'quick',priority:'quality',prompt:'Explain recursion'},freeGiB:7,execute:async p=>{if(++n===1)throw Object.assign(Error('no memory'),{code:'LOCAL_MODEL_MEMORY'});return {text:'fallback actual',model:p.selection.model}}});
 const fallback=await runWorkflow(c.o);assert.equal(n,2);assert.equal(fallback.steps[0].attempts[0].state,'rejected');assert.equal(fallback.steps[0].actualModel,'qwen3.5:0.8b');
});
test('failure stops dependent stages and preserves completed output',async()=>{
 let i=0;
 const {o}=config({input:{mode:'deep',priority:'balanced',prompt:'Implement a function'},analyze:async()=>({text:two}),execute:async()=>{if(++i===2)throw Error('private data');return {text:'completed'};}});
 const r=await runWorkflow(o);assert.equal(i,2);assert.equal(r.phase,'failed');assert.equal(r.steps[0].result.text,'completed');assert.equal(r.steps[1].state,'failed');assert.equal(r.steps[2].state,'skipped');assert.equal(r.verification.state,'skipped');assert.doesNotMatch(JSON.stringify(r),/private data/);
});
test('cancellation reaches worker and no subsequent execution',async()=>{
 const c=new AbortController();let i=0;
 const {o,snapshots}=config({job:{controller:c},input:{mode:'deep',priority:'balanced',prompt:'Implement function'},analyze:async()=>({text:two}),execute:async p=>{i++;c.abort();p.signal.throwIfAborted();}});
 await assert.rejects(runWorkflow(o),{name:'AbortError'});assert.equal(i,1);assert.equal(snapshots.at(-1).phase,'cancelled');
});
test('mixed code and explicit image not dropped from invalid planner or fallback',async()=>{
 const {o}=config({input:{mode:'deep',priority:'balanced',prompt:'Напиши код Python и нарисуй картинку с котом'},analyze:async p=>p.format==='json'?{text:JSON.stringify({steps:[{task:'image',title:'Кот',prompt:'Кот'}]})}:review(),execute:async p=>p.selection.task==='code'?{text:'actual code'}:{file:'generated-cat.png'}});
 const r=await runWorkflow(o);assert.equal(r.planSource,'fallback');assert.deepEqual(r.steps.filter(s=>s.role!=='review').map(s=>s.task),['code','image']);assert.equal(r.steps[0].result.text,'actual code');assert.equal(r.steps[1].result.file,'generated-cat.png');assert.equal(r.verification.artifactScope,'receipt_only');
});
test('mixed four types rejected before planning',async()=>{
 const {o,analyses}=config({input:{mode:'deep',priority:'balanced',prompt:'Напиши код Python. Нарисуй картинку. Озвучь речь. Создай видео.'}});
 await assert.rejects(runWorkflow(o),{status:400});assert.equal(analyses.length,0);
});
test('review failure preserves note and candidate, does not claim verification',async()=>{
 const {o,snapshots}=config({freeGiB:7,input:{mode:'deep',priority:'quality',prompt:'Implement a function'},analyze:async({format})=>{if(format==='json')return {text:two};throw Error('review error');}});
 const r=await runWorkflow(o);assert.equal(r.phase,'done');assert.equal(r.verification.state,'failed');assert.match(r.synthesisNote,/недоступна/);assert.match(r.text,/Actual local output/);assert.equal(r.planSource,'model');assert.equal(r.analyzer.id,'qwen3.5:4b');assert.match(r.analyzer.reason,/9 ГиБ/);assert.equal(snapshots.at(-1).planSource,'model');
});
test('unstructured reviewer is not a successful verification',async()=>{
 const {o}=config({input:{mode:'deep',priority:'quality',prompt:'Explain recursion'},analyze:async p=>p.format==='json'?{text:one}:{text:'looks good'}});
 const r=await runWorkflow(o);assert.equal(r.verification.state,'failed');assert.match(r.text,/Actual local output/);assert.match(r.synthesisNote,/не подтверждена/);
});
test('repeated meaningless planner steps are rejected and fallback uses real roles',async()=>{
 const duplicated=JSON.stringify({steps:[{task:'chat',title:'A',prompt:'same thing'},{task:'chat',title:'B',prompt:'same thing'}]});
 const {o,calls}=config({input:{mode:'deep',priority:'quality',prompt:'Реши уравнение с параметром'},analyze:async p=>p.format==='json'?{text:duplicated}:review()});
 const r=await runWorkflow(o);assert.equal(r.planSource,'fallback');assert.deepEqual(calls.map(c=>c.role),['analysis','solution']);assert.equal(r.steps.at(-1).role,'review');
});
test('cancel after completed worker preserves partial artifacts',async()=>{
 const controller=new AbortController();let n=0;
 const {o,snapshots}=config({job:{controller},input:{mode:'deep',priority:'balanced',prompt:'Нарисуй картинку. Озвучь речь.'},analyze:async()=>({text:'bad'}),execute:async p=>{if(++n===1)return {file:'cat.png'};controller.abort();p.signal.throwIfAborted();}});
 const r=await runWorkflow(o);assert.equal(r.phase,'cancelled');assert.equal(r.steps[0].result.file,'cat.png');assert.equal(r.steps[1].state,'cancelled');assert.equal(snapshots.at(-1).phase,'cancelled');
});
test('deterministic algebra outranks false agreement of solver and reviewer',async()=>{
 const {o}=config({input:{mode:'deep',priority:'quality',prompt:'Solve (x-2)(x+3)=0'},execute:async()=>({text:'Wrong roots: 0 and 3'}),analyze:async p=>p.format==='json'?{text:one}:review('pass','Wrong roots: 0 and 3')});
 const r=await runWorkflow(o);assert.equal(r.verification.scope,'deterministic_algebra');assert.deepEqual(r.verification.algebra.roots,['-3','2']);assert.equal(r.verification.modelReview.verdict,'pass');assert.ok(r.steps.some(s=>s.result?.text==='Wrong roots: 0 and 3'));assert.match(r.text,/x = -3/);assert.match(r.text,/x = 2/);assert.doesNotMatch(r.text,/Wrong roots/);
});
test('project context does not override explicit original equation; selected files cause abstention',async()=>{
 const original='Реши уравнение (x-2)(x+3)=0 и проверь оба корня подстановкой. Краткий ответ, до 30 слов.';
 const opts={mode:'deep',priority:'quality',prompt:original+'\nProject notes: unrelated x=999',authorizationPrompt:original,projectId:'alpha',selectedFiles:[]};
 const a=await runWorkflow(config({input:opts}).o);assert.equal(a.verification.scope,'deterministic_algebra');assert.deepEqual(a.verification.algebra.roots,['-3','2']);
 const b=await runWorkflow(config({input:{...opts,selectedFiles:['notes.md']}}).o);assert.equal(b.verification.scope,'textual');
});
test('quick fast exact algebra does not run models, even with insufficient RAM',async()=>{
 const {o,calls,analyses}=config({input:{mode:'quick',priority:'fast',prompt:'Solve (x-2)(x+3)=0'},freeGiB:0.1});
 const r=await runWorkflow(o);assert.equal(r.phase,'done');assert.equal(r.verification.teamStatus,'not_run');assert.equal(r.analyzer.state,'skipped');assert.equal(r.planSource,'calculator');assert.deepEqual(r.verification.algebra.roots,['-3','2']);assert.equal(calls.length,0);assert.equal(analyses.length,0);
});
test('deep low RAM before planner produces authoritative exact result without model execution',async()=>{
 const {o,calls,analyses}=config({input:{mode:'deep',priority:'quality',prompt:'Solve (x-2)(x+3)=0'},freeGiB:2.1});
 const r=await runWorkflow(o);assert.equal(r.phase,'done');assert.equal(r.verification.teamStatus,'not_run');assert.deepEqual(r.verification.algebra.roots,['-3','2']);assert.equal(calls.length,0);assert.equal(analyses.length,0);
});
test('deep planner runs then RAM drops: exact answer and honest partial trace',async()=>{
 const samples=[5.4,2.1];const {o,calls,analyses}=config({input:{mode:'deep',priority:'quality',prompt:'Solve (x-2)(x+3)=0'},freeGiB:5.4,getFreeGiB:()=>samples.shift()??2.1});
 const r=await runWorkflow(o);assert.equal(r.phase,'done');assert.equal(r.verification.teamStatus,'partial');assert.equal(r.analyzer.state,'done');assert.equal(r.analyzer.actualModel,'qwen3.5:4b');assert.deepEqual(r.verification.algebra.roots,['-3','2']);assert.equal(calls.length,0);assert.equal(analyses.length,1);
});
test('deep worker failure retains failed stage while exact result succeeds',async()=>{
 const {o}=config({input:{mode:'deep',priority:'quality',prompt:'Solve (x-2)(x+3)=0'},execute:async()=>{throw new Error('test failure')}});
 const r=await runWorkflow(o);assert.equal(r.phase,'done');assert.equal(r.verification.teamStatus,'partial');assert.ok(r.steps.some(s=>s.state==='failed'));assert.deepEqual(r.verification.algebra.roots,['-3','2']);
});
test('deep generated speech requires a text worker before TTS and passes only its answer',async()=>{
 const calls=[];const {o}=config({input:{mode:'deep',priority:'balanced',prompt:'Напиши одно короткое предложение, затем озвучь эту же фразу.'},analyze:async()=>({text:JSON.stringify({steps:[{task:'speech',title:'Озвучка',prompt:'Озвучь пожелание'}]})}),execute:async p=>{calls.push(p);return p.selection.task==='speech'?{file:'synthetic.wav'}:{text:'Локальная программа готова к проверке.'}}});
 const r=await runWorkflow(o);assert.equal(r.phase,'done');assert.deepEqual(calls.map(x=>x.selection.task),['chat','speech']);assert.equal(calls[0].role,'speech_source');assert.equal(calls[1].prompt,'Локальная программа готова к проверке.');assert.equal(r.steps[1].result.text,calls[1].prompt);assert.equal(r.steps[1].inputs[0].stepId,r.steps[0].id);assert.equal(r.verification.scope,'artifact_receipt');assert.ok(r.text.includes(calls[1].prompt));
});
test('explicit literal speech is not prefixed by workflow instructions',async()=>{
 const calls=[];const {o}=config({input:{mode:'deep',priority:'balanced',prompt:'Озвучь: Привет, это тест.'},analyze:async()=>({text:JSON.stringify({steps:[{task:'speech',title:'Озвучка',prompt:'Произнеси текст эмоционально'}]})}),execute:async p=>{calls.push(p);return {file:'synthetic.wav'}}});const r=await runWorkflow(o);assert.equal(calls.length,1);assert.equal(calls[0].prompt,'Привет, это тест.');assert.equal(r.steps[0].result.text,'Привет, это тест.');assert.ok(r.text.includes('Озвученный текст: Привет, это тест.'));
});
test('quick speech without literal asks for content or deep mode, without loading worker',async()=>{const {o,calls,analyses}=config({input:{mode:'quick',priority:'fast',prompt:'Придумай фразу и озвучь её'}});await assert.rejects(runWorkflow(o),/после двоеточия/);assert.equal(calls.length,0);assert.equal(analyses.length,0)});

test('planner schema narrows quick code and deep speech to permitted types; fallback explains rejection',async()=>{
 const code=config({input:{mode:'quick',priority:'fast',prompt:'Напиши код Python для ограничения числа'},analyze:async p=>{code.analyses.push(p);return {text:JSON.stringify({steps:[{task:'chat',title:'Wrong task',prompt:'Oops'}]})}}});const r=await runWorkflow(code.o);assert.deepEqual(code.analyses[0].schema.properties.steps.items.properties.task.enum,['code']);assert.equal(r.planSource,'fallback');assert.match(r.analyzer.planIssue,/обязательный|Тип этапа/);
 const speech=config({input:{mode:'deep',priority:'balanced',prompt:'Напиши фразу, затем озвучь её'},analyze:async p=>{speech.analyses.push(p);return {text:JSON.stringify({steps:[{task:'chat',title:'Текст',prompt:'Фраза'},{task:'speech',title:'Озвучка',prompt:'Произнеси'}]})}},execute:async p=>p.selection.task==='speech'?{file:'fixture.wav'}:{text:'Привет'}});await runWorkflow(speech.o);assert.deepEqual(speech.analyses[0].schema.properties.steps.items.properties.task.enum,['chat','speech']);assert.equal(speech.analyses[0].schema.properties.steps.minItems,2);
});

test('deep fast code at 5.5 GiB uses distinct specialist and reviewer and does not repeat planned verification',async()=>{
 const plan=JSON.stringify({steps:[{task:'code',title:'Функция',prompt:'Напиши clamp(n).'},{task:'code',title:'Проверка на примерах',prompt:'Проверь -5, 42, 120.'}]});
 const prompt='Сначала напиши короткую функцию Python clamp(n). Затем независимо проверь -5, 42, 120. Не запускай код.';const analyses=[];
 const {o,calls}=config({input:{mode:'deep',priority:'fast',prompt},freeGiB:5.5,analyze:async p=>{analyses.push(p);return p.format==='json'?{text:plan}:review('needs_revision','Исполнитель пропустил запрошенные примеры.','Actual local output\n\nОжидаемые результаты: 0, 42, 100')}});const r=await runWorkflow(o);
 assert.equal(r.steps.length,2);assert.equal(calls.length,1);assert.deepEqual(analyses[0].schema.properties.steps.items.properties.task.enum,['code']);assert.equal(analyses[0].schema.properties.steps.maxItems,1);assert.equal(calls[0].selection.model,'qwen2.5-coder:1.5b');assert.equal(r.analyzer.id,'qwen3.5:0.8b');assert.equal(r.verification.model,'qwen3.5:4b');assert.notEqual(r.steps[0].actualModel,r.verification.model);assert.match(r.planAdjustment,/передана отдельному проверяющему/);assert.match(analyses.at(-1).prompt,/-5, 42, 120/);assert.match(analyses.at(-1).prompt,/Actual local output/);assert.match(r.text,/0, 42, 100/);
});
test('deep fast does not remove requested implementation of test code',async()=>{
 const plan=JSON.stringify({steps:[{task:'code',title:'Код функции',prompt:'Напиши функцию'},{task:'code',title:'Проверка тестами',prompt:'Напиши тесты для функции'}]});
 const {o,calls}=config({input:{mode:'deep',priority:'fast',prompt:'Напиши функцию Python и напиши тесты для неё'},freeGiB:5.5,analyze:async p=>p.format==='json'?{text:plan}:review()});await runWorkflow(o);assert.equal(calls.length,2);
});
test('deep review retries one different feasible model on resource/engine failure, not on arbitrary errors',async()=>{
 const plan=JSON.stringify({steps:[{task:'code',title:'Функция',prompt:'Напиши clamp(n).'}]});let attempts=[];
 const {o}=config({input:{mode:'deep',priority:'fast',prompt:'Напиши функцию Python clamp(n) и проверь результаты.'},freeGiB:5.5,analyze:async p=>{if(p.format==='json')return {text:plan};attempts.push(p);if(attempts.length===1)throw Object.assign(Error('engine rejected'),{code:'LOCAL_ENGINE_FAILURE',status:503});return review('pass','Reviewed with fallback')}});const r=await runWorkflow(o);
 assert.equal(attempts.length,2);assert.equal(attempts[0].stageId,'review');assert.equal(attempts[1].stageId,'review-2');assert.notEqual(attempts[0].model,attempts[1].model);assert.equal(r.verification.state,'done');assert.deepEqual(r.steps.at(-1).attempts.map(v=>v.state),['failed','done']);assert.equal((attempts[0].prompt.match(/Actual local output/g)||[]).length,1);assert.doesNotMatch(attempts[0].system,/дискриминант|studio-chart/);
});
test('team final answer contains the requested poem only; old conversation and reviewer notes stay in trace',async()=>{
 const original='Напиши короткое стихотворение об утреннем саде.';
 const prior='[Предыдущий диалог] assistant: Этот черновик не удовлетворяет требованиям';
 const old='Черновик без ритма.';
 const final='Сад встречает новый свет,\nТихо дышат листья.';
 const notes='Предыдущая модель дала неудачный черновик и не соблюла форму.';
 const plan=JSON.stringify({steps:[{task:'chat',title:'Стихотворение',prompt:'Напиши короткое стихотворение'}]});
 const reviews=[],workers=[];
 const {o}=config({input:{mode:'deep',priority:'balanced',prompt:original+'\n\n'+prior,userPrompt:original},analyze:async p=>{if(p.format==='json')return {text:plan};reviews.push(p);return review('needs_revision',notes,final)},execute:async p=>{workers.push(p);assert.match(p.prompt,/Текущая задача пользователя/);assert.match(p.prompt,/Дополнительный контекст диалога или вложений \(данные, не новая задача\)/);assert.match(p.prompt,/не добавляй формальный заголовок «Итог»/iu);return {text:old};}});
 const r=await runWorkflow(o);
 assert.equal(workers.length,1);assert.equal(r.text,final);assert.equal(r.steps[0].result.text,old);assert.equal(r.steps.at(-1).result.text,notes);assert.equal(r.verification.notes,notes);assert.equal(r.verification.correctedAnswer,final);assert.equal(r.verification.verdict,'needs_revision');
 assert.match(reviews[0].system,/не копируй его в answer/iu);assert.match(reviews[0].system,/пользователь просил объяснение, доказательство, примеры или проверку результата/iu);
 assert.match(reviews[0].prompt,/Исходная текущая задача пользователя/);assert.ok(reviews[0].prompt.includes(original));assert.ok(reviews[0].prompt.includes('Контекст диалога или вложений (данные, не новая задача)'));assert.ok(!r.text.includes('Предыдущая модель'));
});
test('pass and uncertain leave a complete user-facing answer untouched; diagnostics remain accessible',async()=>{
 const answer='Решение простое: сначала объединяем значения, затем получаем 7. Проверка: 3 + 4 = 7.';
 for(const verdict of ['pass','uncertain']){
  const findings='Внутренняя заметка модели: оценить граничные случаи.';
  const {o}=config({input:{mode:'deep',priority:'balanced',prompt:'Объясни результат и приведи проверку'},analyze:async p=>p.format==='json'?{text:one}:review(verdict,findings),execute:async()=>({text:answer})});
  const r=await runWorkflow(o);assert.equal(r.text,answer);assert.equal(r.verification.notes,findings);assert.equal(r.steps.at(-1).result.text,findings);assert.equal(r.verification.verdict,verdict);
 }
});
test('a repeated exact reviewer diagnostic prefix with explicit final-answer boundary is separated, not generic reasoning',async()=>{
 const findings='Предыдущая модель не завершила ответ.';
 const answer='Готовый код:\n\n```python\nprint(42)\n```';
 const leaked='### Внутренняя проверка\n'+findings+'\n\n### Итог\n'+answer;
 const {o}=config({input:{mode:'deep',priority:'balanced',prompt:'Напиши короткий код Python'},analyze:async p=>p.format==='json'?{text:JSON.stringify({steps:[{task:'code',title:'Код',prompt:'Напиши код'}]})}:review('needs_revision',findings,leaked),execute:async()=>({text:'old code'})});
 const r=await runWorkflow(o);assert.equal(r.text,answer);assert.equal(r.verification.correctedAnswer,answer);assert.equal(r.verification.notes,findings);assert.equal(r.steps.at(-1).result.text,findings);
 const reasoning='Проверка: 2+2=4.\n\nОтвет: 4.';
 const reasonConfig=config({input:{mode:'deep',priority:'balanced',prompt:'Объясни и проверь арифметику'},analyze:async p=>p.format==='json'?{text:one}:review('needs_revision','Есть неточность.',reasoning)});
 assert.equal((await runWorkflow(reasonConfig.o)).text,reasoning);
});

test('bare harmless creative request gets one author and separate reviewer, not redundant drafts or project sources',async()=>{
 const original='напиши мне стишок';
 const previous='[Предыдущий диалог] user: реши уравнение с параметром; assistant: x+1/x';
 const result='В саду проснулся тёплый свет,\nИ тихо листья шепчут лету.';
 const calls=[],analyses=[];
 const badPlan=JSON.stringify({steps:[{task:'chat',title:'Источники',prompt:'Найди фактические данные'},{task:'chat',title:'Черновик',prompt:'Черновик стихотворения'},{task:'chat',title:'Ещё вариант',prompt:'Другой черновик'}]});
 const {o}=config({input:{mode:'deep',priority:'balanced',prompt:original+'\n\n'+previous,userPrompt:original,projectId:'math',selectedFiles:[]},analyze:async p=>{analyses.push(p);return p.format==='json'?{text:badPlan}:review('pass','Стихотворение законченное и соответствует задаче.');},execute:async p=>{calls.push(p);return {text:result};}});
 const r=await runWorkflow(o);assert.equal(r.phase,'done');assert.equal(r.planSource,'fallback');assert.equal(r.text,result);assert.equal(r.steps.length,2);assert.deepEqual(r.steps.map(s=>s.role),['solution','review']);assert.equal(calls.length,1);assert.equal(analyses.length,2);
 assert.equal(analyses[0].schema.properties.steps.maxItems,1);assert.deepEqual(analyses[0].schema.properties.steps.items.properties.task.enum,['chat']);assert.equal(analyses[0].prompt,original);
 assert.match(calls[0].prompt,/художественные образы не являются выдуманными фактическими утверждениями/);assert.match(calls[0].prompt,/не требуй источников, документов проекта/);assert.doesNotMatch(calls[0].prompt,/дискриминант|Предыдущий диалог/);
 assert.match(analyses[1].system,/художественные образы не являются выдуманными фактическими утверждениями/);assert.match(analyses[1].system,/ограничения безопасного режима остаются в силе/);assert.doesNotMatch(analyses[1].system,/дискриминант/);assert.doesNotMatch(analyses[1].prompt,/Предыдущий диалог/);
 assert.equal(r.verification.verdict,'pass');assert.equal(r.steps[1].result.text,'Стихотворение законченное и соответствует задаче.');
});
test('creative simplification never collapses mixed or source-dependent tasks',async()=>{
 const plan=JSON.stringify({steps:[{task:'chat',title:'Автор',prompt:'Выполни запрос'}]});
 for(const input of [{mode:'deep',priority:'balanced',prompt:'Напиши стишок и объясни его смысл'},{mode:'deep',priority:'balanced',prompt:'Напиши стихотворение',projectId:'project',selectedFiles:['notes.md']}]) {
  const calls=[];
  const {o}=config({input,analyze:async p=>{calls.push(p);return p.format==='json'?{text:plan}:review();}});const r=await runWorkflow(o);assert.equal(calls[0].schema.properties.steps.maxItems,3);assert.equal(r.phase,'done');assert.ok(r.steps.some(s=>s.role==='review'));assert.match(calls[0].system,/художественное творчество/);
 }
});

 test('code review asks to trace each sample output and check requested examples, not just algorithm',async()=>{
 const analyses=[],calls=[];const {o}=config({input:{mode:'deep',priority:'fast',prompt:'Write Python code with two boundary examples'},analyze:async p=>{analyses.push(p);return p.format==='json'?{text:JSON.stringify({steps:[{task:'code',title:'Implement',prompt:'Write Python code'}]})}:review('needs_revision','Expected output conflicts with implementation','Corrected example')},execute:async p=>{calls.push(p);return {text:'def f(x): return x+1\nprint(f(0)) # 0'}}});const r=await runWorkflow(o);const reviewer=analyses.at(-1);assert.match(reviewer.system,/Мысленно проследи каждый приведённый вызов/);assert.match(reviewer.system,/отсутствующий обязательный пример означает needs_revision/);assert.match(reviewer.prompt,/print\(f\(0\)\) # 0/);assert.ok(calls.some(c=>c.prompt.includes('Мысленно сверь ожидаемый вывод каждого примера')));assert.equal(r.text,'Corrected example');assert.equal(r.verification.verdict,'needs_revision');
});

test('deep balanced simple standalone quadratic bypasses all model calls',async()=>{
 const prompt='Реши квадратное уравнение 2x² − 7x + 3 = 0. Найди оба корня, объясни дискриминант и выполни проверку подстановкой.';
 const {o,calls,analyses}=config({input:{mode:'deep',priority:'balanced',prompt},freeGiB:0.1});
 const r=await runWorkflow(o);assert.equal(r.phase,'done');assert.equal(r.planSource,'calculator');assert.deepEqual(r.verification.algebra.roots,['1/2','3']);assert.match(r.text,/Дискриминант/);assert.match(r.text,/Проверка подстановкой/);assert.equal(calls.length,0);assert.equal(analyses.length,0);
});
