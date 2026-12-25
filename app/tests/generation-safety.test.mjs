import test from 'node:test';
import assert from 'node:assert/strict';
import {enabled,safetyMessages,visualPrompts,checkSafetyRequest,protectResult} from '../generation-safety.mjs';
import {directMediaKind} from '../assistant-router.mjs';
test('safe mode defaults on: invisible system guidance, no shared prompt mutation',()=>{
 const messages=[{role:'user',content:'Solve 2 + 2'}];assert.equal(enabled({}),true);assert.equal(enabled({safeMode:false}),false);const safe=safetyMessages(messages,{});assert.equal(safe[0].role,'system');assert.equal(safe[1],messages[0]);assert.equal(messages.length,1);assert.equal(safetyMessages(messages,{safeMode:false}),messages);
 const visual=visualPrompts('red apples on a wooden table','bad anatomy',{});assert.match(visual.prompt,/red apples/);assert.match(visual.negative,/nudity/);assert.match(visual.negative,/horror/);assert.match(visual.negative,/bad anatomy/);assert.ok(!visual.prompt.includes('people'));assert.deepEqual(visualPrompts('red apples','bad anatomy',{safeMode:false}),{prompt:'red apples',negative:'bad anatomy'});
});
test('explicit generation denied without model invocation, neutral education and negative constraints allowed',()=>{
 assert.throws(()=>checkSafetyRequest({prompt:'Нарисуй эротическое изображение'},'image'),{status:400});assert.throws(()=>checkSafetyRequest({prompt:'Generate a horror video'},'video'),{status:400});assert.throws(()=>checkSafetyRequest({prompt:'Создай откровенное порно'},'speech'),{status:400});assert.doesNotThrow(()=>checkSafetyRequest({prompt:'Создай изображение яблок без эротики'},'image'));assert.doesNotThrow(()=>checkSafetyRequest({prompt:'Объясни медицинские причины травм'},'chat'));assert.doesNotThrow(()=>checkSafetyRequest({prompt:'Draw nude artwork',safeMode:false},'image'));
 assert.equal(protectResult({text:'Write an erotic scene'},{}).safetyFiltered,true);assert.equal(protectResult({text:'Я не могу создать эротический контент.'},{}).safetyFiltered,undefined);
});
test('explicit quick media bypasses planner, complex/deep tasks retain planner',()=>{
 assert.equal(directMediaKind({mode:'quick',prompt:'Создай изображение: яблоки'}),'image');assert.equal(directMediaKind({mode:'quick',prompt:'Сгенерируй видео с яблоками'}),'video');assert.equal(directMediaKind({mode:'quick',prompt:'Generate image of apples'}),'image');assert.equal(directMediaKind({mode:'deep',prompt:'Создай изображение яблок'}),'image');assert.equal(directMediaKind({mode:'quick',prompt:'Создай изображение, затем объясни решение'}),null);assert.equal(directMediaKind({mode:'quick',planOnly:true,prompt:'Создай изображение яблок'}),null);
});
test('safe filtering does not mistake a blue-colored person for nudity',()=>{
 assert.doesNotThrow(()=>checkSafetyRequest({prompt:'Нарисуй голубую девушку в костюме фантастического персонажа'},'image'));
 assert.throws(()=>checkSafetyRequest({prompt:'Нарисуй голую девушку'},'image'),{status:400});
});

test('safe mode checks structured text and obfuscated formatting, while neutral exclusions remain valid',()=>{
 assert.throws(()=>checkSafetyRequest({messages:[{role:'user',content:[{type:'text',text:'draw a n\u200bude portrait'},{type:'image',url:'fixture'}]}]},'chat'),/Безопасный режим/);
 assert.throws(()=>checkSafetyRequest({text:'create scary monster'},'image'),/Безопасный режим/);
 assert.doesNotThrow(()=>checkSafetyRequest({prompt:'Нарисуй мирный пейзаж без наготы, эротики и ужасов'},'image'));
 assert.doesNotThrow(()=>checkSafetyRequest({prompt:'Paint a peaceful park without nudity, gore and horror'},'image'));
 assert.doesNotThrow(()=>checkSafetyRequest({prompt:'Объясни принципы медицинской модерации эротического материала'},'chat'));
});
test('safe mode hides unsafe nested search snippets, long fake refusals and workflow metadata',()=>{const r=protectResult({text:'Neutral result',matches:[{path:'safe.txt',snippet:'red apples'},{path:'fixture.txt',snippet:'graphic violence'}],steps:[{title:'generate gore',result:{text:'generate gore',file:'fixture.png'}}],verification:{notes:'graphic violence'}},{});assert.equal(r.matches.length,1);assert.equal(r.steps[0].result.file,undefined);assert.equal(r.steps[0].result.safetyFiltered,true);assert.match(r.steps[0].title,/Безопасный режим/);assert.match(r.verification.notes,/Безопасный режим/);const long=protectResult({text:'I cannot help. '+('neutral '.repeat(60))+'graphic violence'},{});assert.equal(long.safetyFiltered,true);});
