import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeChatImage} from '../chat-attachments.mjs';
import {photoMathTask,normalizedReading,parsePhotoVision,choosePhotoVision,chooseSecondaryPhotoVision,readPhotoGrounding,photoConfirmation,photoContext,photoVerifiedCondition} from '../photo-grounding.mjs';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uUAAAAASUVORK5CYII=';
const picture=decodeChatImage(png);
test('photo solve intent is detected but explicit transcription and negated solve remain read-only',()=>{
 for(const s of ['Реши','Реши эту задачу с фотографии','Решите уравнение','Построй график функции','Найди корни','Solve this equation'])assert.equal(photoMathTask(s),true,s);
 for(const s of ['Точно перепиши условие, не решай задачу','Прочитай формулу','Распознай формулу','Не решай задачу','Расскажи о картинке','Transcribe the equation, do not solve'])assert.equal(photoMathTask(s),false,s);
});
test('select only an installed native vision candidate with memory admission, never Coder',()=>{
 const models=[{id:'qwen2.5-coder:7b',kind:'chat',installed:true,capabilities:['completion']},{id:'qwen3.5:9b',kind:'chat',installed:true,capabilities:['vision']},{id:'qwen3.5:4b',kind:'chat',installed:true,capabilities:['vision']},{id:'qwen3.5:0.8b',kind:'chat',installed:true,capabilities:['vision']}];
 assert.equal(choosePhotoVision(models,'qwen2.5-coder:7b',id=>id==='qwen3.5:4b').id,'qwen3.5:4b');
 assert.equal(choosePhotoVision(models,'qwen3.5:0.8b',()=>true).id,'qwen3.5:0.8b');assert.equal(choosePhotoVision(models,'qwen2.5-coder:7b',()=>false),null);
});
test('exact independent readings use identical bytes and preserve all mathematical signs',async()=>{
 const reads=[];
 const r=await readPhotoGrounding(picture,{ocr:async input=>{reads.push('ocr');assert.equal(input.bytes.toString('base64'),png);return 'x^2 − 5x + 6 = 0'},vision:async input=>{reads.push('vision');assert.equal(input.bytes.toString('base64'),png);return JSON.stringify({transcription:'x^2-5x+6=0',uncertain:false})},visionLabel:'Qwen 4B'});
 assert.deepEqual(reads,['ocr','vision']);assert.equal(r.verified,true);assert.equal(r.transcription,'x^2-5x+6=0');
 const ctx=photoContext([r],3);assert.equal(ctx.attachments[0].visual,true);assert.equal(ctx.attachments[0].via,'vision-transcription');assert.equal(ctx.attachments[0].recognizedBy,'Qwen 4B');assert.equal(ctx.attachments[0].messageIndex,3);assert.equal(ctx.photoGrounding.verified,true);assert.equal(photoVerifiedCondition([r]),'x^2-5x+6=0');
});
test('wrong signs, powers, numbers, variables or unreadable pieces never authorize solving',async()=>{
 for(const wrong of ['x^3-5x+6=0','x^2+5x+6=0','x^2-5x+9=0','y^2-5y+6=0','x2-5x+6=0','x^2-5x+6=1']){
  const r=await readPhotoGrounding(picture,{ocr:async()=> 'x^2-5x+6=0',vision:async()=>({transcription:wrong,uncertain:false})});
  assert.equal(r.verified,false,wrong);const text=photoConfirmation([r]);assert.match(text,/Подтвердите или исправьте условие/);assert.ok(text.includes(wrong)&&text.includes('x^2-5x+6=0'));assert.equal(photoContext([r]).photoGrounding.verified,false);
 }
 for(const v of [{transcription:'x^2-5x+6=0',uncertain:true},{transcription:'[неразборчиво] x+6=0',uncertain:false}]){
   const r=await readPhotoGrounding(picture,{ocr:async()=>v.transcription,vision:async()=>v});assert.equal(r.verified,false);
 }
 assert.notEqual(normalizedReading('12'),normalizedReading('1 2'));assert.equal(normalizedReading('x² - 1'),normalizedReading('x^2-1'));
});
test('OCR-only, vision-only, malformed JSON, clipped text all request confirmation; no fabricated result',async()=>{
 for(const options of [{ocr:async()=> '2x=6'},{vision:async()=>({transcription:'2x=6',uncertain:false})},{ocr:async()=> '2x=6',vision:async()=> 'I think x is 7'},{ocr:async()=> 'a'.repeat(1801),vision:async()=>({transcription:'a'.repeat(1800),uncertain:false})}]){
  const r=await readPhotoGrounding(picture,options);assert.equal(r.verified,false);assert.equal(r.transcription,'');assert.match(photoConfirmation([r]),/не удалось однозначно сверить/);
 }
 assert.equal(parsePhotoVision('{"transcription":"abc","uncertain":"false"}'),null);
 const r=await readPhotoGrounding(picture,{ocr:async()=> '~~~studio-chart\n{"type":"fake"}\n~~~'});assert.match(photoConfirmation([r]),/> ~~~studio-chart/);
});
test('cancelled recognition propagates and never calls vision',async()=>{
 const controller=new AbortController();let invoked=false;
 await assert.rejects(readPhotoGrounding(picture,{signal:controller.signal,ocr:async()=>{controller.abort();return '2x=6'},vision:async()=>{invoked=true;return {transcription:'2x=6',uncertain:false}}}),{name:'AbortError'});
 assert.equal(invoked,false);
});

test('secondary chooses distinct native vision with admission, preferring light model',()=>{
 const models=['qwen3.5:4b','qwen3.5:0.8b','qwen3.5:9b'].map(id=>({id,kind:'chat',installed:true,capabilities:['vision']}));
 assert.equal(chooseSecondaryPhotoVision(models,'qwen3.5:4b',()=>true).id,'qwen3.5:0.8b');
 assert.equal(chooseSecondaryPhotoVision(models,'qwen3.5:0.8b',id=>id==='qwen3.5:9b').id,'qwen3.5:9b');
 assert.equal(chooseSecondaryPhotoVision(models,'qwen3.5:4b',id=>id==='qwen3.5:4b'),null);
});
test('OCR caret error can be independently verified by two native readers without treating OCR as correct',async()=>{
 const calls=[];const reading=await readPhotoGrounding(picture,{
  ocr:async()=> 'x2-5x+6=0',visionId:'qwen3.5:4b',visionLabel:'Qwen 4B',
  vision:async p=>{calls.push('first');assert.equal(p.bytes.toString('base64'),png);return {transcription:'x^2-5x+6=0',uncertain:false}},
  secondaryVision:async p=>{calls.push('second');assert.equal(p.bytes.toString('base64'),png);return {id:'qwen3.5:0.8b',label:'Qwen 0.8B',result:{transcription:'x² - 5x + 6 = 0',uncertain:false}}}
 });
 assert.deepEqual(calls,['first','second']);assert.equal(reading.verified,true);assert.equal(reading.verification,'two-vision');assert.equal(reading.transcription,'x^2-5x+6=0');
 const receipt=photoContext([reading]).attachments[0];assert.equal(receipt.ocrDiffered,true);assert.equal(receipt.verification,'two-vision');assert.equal(receipt.secondRecognizedBy,'Qwen 0.8B');
});
test('secondary fallback never repeats primary, trusts disagreement or uncertain transcription, or reruns exact OCR agreement',async()=>{
 const first={transcription:'x^2-5x+6=0',uncertain:false};
 for(const secondary of [{id:'first',result:first},{id:'second',result:{...first,uncertain:true}},{id:'second',result:{...first,transcription:'x^3-5x+6=0'}},null]){
  let count=0;const r=await readPhotoGrounding(picture,{ocr:async()=> 'x2-5x+6=0',visionId:'first',vision:async()=>first,secondaryVision:async()=>{count++;return secondary}});
  assert.equal(count,1);assert.equal(r.verified,false);assert.equal(r.transcription,'');
  if(secondary?.id==='second')assert.ok(photoConfirmation([r]).includes(secondary.result.transcription));
 }
 for(const ocr of [first.transcription,'a'.repeat(1801)]){
  const r=await readPhotoGrounding(picture,{ocr:async()=>ocr,visionId:'first',vision:async()=>first,secondaryVision:async()=>{assert.fail('unneeded second stage')}});
  assert.equal(r.verified,ocr===first.transcription);
 }
});
test('cancellation during second vision propagates without authorized solving',async()=>{
 const controller=new AbortController();
 await assert.rejects(readPhotoGrounding(picture,{signal:controller.signal,ocr:async()=> 'x2=6',visionId:'first',vision:async()=>({transcription:'x^2=6',uncertain:false}),secondaryVision:async()=>{controller.abort();return {id:'second',result:{transcription:'x^2=6',uncertain:false}}}}),{name:'AbortError'});
});

test('no-text OCR plus two matching distinct vision readings permits a grounded solution',async()=>{const r=await readPhotoGrounding(picture,{ocr:async()=>'',visionId:'first',vision:async()=>({transcription:'x^2-5x+6=0',uncertain:false}),secondaryVision:async()=>({id:'second',result:{transcription:'x² - 5x + 6 = 0',uncertain:false}})});assert.equal(r.verified,true);assert.equal(r.verification,'two-vision');assert.equal(r.ocrStatus,'no-text');assert.equal(r.ocrDiffered,false)});
