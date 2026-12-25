import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeChatImage,prepareChatAttachments} from '../chat-attachments.mjs';
import {runWorkflow} from '../workflow-runtime.mjs';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uUAAAAASUVORK5CYII=';
const user=(content='Read this')=>({role:'user',content,images:[png]});
test('native vision receives exact image bytes plus OCR facts and latest actual question',async()=>{
 const source=[user('Read this math formula')];
 const r=await prepareChatAttachments(source,{supportsVision:true,ocr:async({bytes,extension})=>{assert.equal(extension,'png');assert.equal(bytes.toString('base64'),png);return 'x=123';}});
 assert.deepEqual(r.messages[0].images,[png]);assert.match(r.messages[0].content,/Read this math formula/);assert.match(r.messages[0].content,/x=123/);assert.deepEqual(r.receipts,[{messageIndex:0,index:1,visual:true,ocr:'read',truncated:false}]);assert.equal(source[0].content,'Read this math formula');
});
test('nonvision receives actual OCR only, never raw image or silent drop',async()=>{
 const r=await prepareChatAttachments([user()],{supportsVision:false,ocr:async()=> 'TEXT-123'});assert.equal(r.messages[0].images,undefined);assert.match(r.messages[0].content,/TEXT-123/);assert.equal(r.receipts[0].visual,false);
 await assert.rejects(prepareChatAttachments([user()],{supportsVision:false,ocr:async()=>''}),{status:422});
 await assert.rejects(prepareChatAttachments([user()],{supportsVision:false,ocr:async()=>{throw Error('private path')}}),{status:422});
});
test('vision can directly inspect non-text image even if OCR yields nothing',async()=>{
 const r=await prepareChatAttachments([user()],{supportsVision:true,ocr:async()=>''});assert.equal(r.receipts[0].ocr,'no-text');assert.deepEqual(r.messages[0].images,[png]);
});
test('reject malformed image and assistant injection',async()=>{
 assert.throws(()=>decodeChatImage('garbage!'),{status:400});assert.throws(()=>decodeChatImage(Buffer.from('not an image at all').toString('base64')),{status:415});
 await assert.rejects(prepareChatAttachments([{role:'assistant',content:'x',images:[png]}],{supportsVision:true}),{status:400});
});
test('bounded historical image window retains newest images and explicitly marks omissions',async()=>{
 const r=await prepareChatAttachments(Array.from({length:6},(_,i)=>user('Question '+i)),{supportsVision:true,ocr:async()=>''});assert.equal(r.receipts.length,4);assert.equal(r.omitted,2);assert.equal(r.messages[0].images,undefined);assert.match(r.messages[0].content,/не вошли/);assert.deepEqual(r.messages.at(-1).images,[png]);
});
test('image workflow preserves actual worker result instead of blind synthesis',async()=>{
 const models=['qwen3.5:0.8b','qwen3.5:4b'].map(id=>({id,label:id,installed:true,validation:{state:'passed'}}));
 let blindSynthesis=0,reviewed=0,executed=0;
 const r=await runWorkflow({input:{mode:'deep',priority:'balanced',prompt:'Solve formula x=123 from image. OCR x=123',authorizationPrompt:'Solve formula from attachment',attachmentEvidence:'OCR x=123'},job:{controller:new AbortController()},models,freeGiB:6.5,
  analyze:async({format,role,prompt})=>{
   if(role==='review'){reviewed++;assert.ok(format.properties.verdict);assert.match(prompt,/x=123/);assert.match(prompt,/Worker verified x=123/);return {text:JSON.stringify({verdict:'pass',findings:'Checked recognized formula x=123',answer:''})}}
   if(format!=='json'){blindSynthesis++;return {text:'I cannot see image'}}
   return {text:JSON.stringify({steps:[{task:'chat',title:'Read',prompt:'Read the formula'},{task:'chat',title:'Solve',prompt:'Solve the formula'}]})}
  },execute:async p=>{executed++;assert.match(p.prompt,/x=123/);return {text:'Worker verified x=123'}},publish:async()=>{}});
 assert.equal(executed,2);assert.equal(reviewed,1);assert.equal(blindSynthesis,0);assert.equal(r.verification.verdict,'pass');assert.match(r.text,/Worker verified x=123/);assert.match(r.steps.find(s=>s.role==='review').result.text,/Checked recognized formula x=123/);assert.doesNotMatch(r.text,/Checked recognized formula x=123/);assert.doesNotMatch(r.text,/cannot see image/);
});


test('unreadable older picture does not block a new text-only request to a nonvision model',async()=>{
 const source=[user('Earlier photograph'),{role:'assistant',content:'Previous answer'},{role:'user',content:'A new text-only question'}];
 const r=await prepareChatAttachments(source,{supportsVision:false,ocr:async()=>''});
 assert.equal(r.omitted,1);assert.equal(r.receipts[0].visual,false);assert.equal(r.receipts[0].ocr,'no-text');assert.match(r.messages[0].content,/не вошло/);assert.equal(r.messages.at(-1).content,'A new text-only question');
});
test('long workflow preserves complete separately bounded image evidence for planner, worker and reviewer',async()=>{
 const models=['qwen3.5:0.8b','qwen3.5:4b'].map(id=>({id,label:id,installed:true,validation:{state:'passed'}}));
 const original='Solve the equation from the image. '+('request '.repeat(280)).slice(0,2250)+' End of request.';
 const evidence='OCR_START: x^2=123. '+('observation '.repeat(64)).slice(0,700)+' OCR_MIDDLE: y=456. '+('label '.repeat(60)).slice(0,350)+' OCR_END: z=789.';
 const seen=[];
 const assertEvidence=prompt=>{for(const token of ['OCR_START','OCR_MIDDLE','OCR_END','РАСПОЗНАННОЕ УСЛОВИЕ'])assert.ok(prompt.includes(token),token);assert.ok(prompt.includes(original.slice(0,30)));};
 const r=await runWorkflow({input:{mode:'deep',priority:'balanced',prompt:original+'\n'+evidence,authorizationPrompt:original,attachmentEvidence:evidence},job:{controller:new AbortController()},models,freeGiB:6.5,
  analyze:async({format,role,prompt})=>{assertEvidence(prompt);seen.push(role);if(role==='review')return {text:JSON.stringify({verdict:'pass',findings:'Checked evidence',answer:''})};assert.equal(format,'json');return {text:JSON.stringify({steps:[{task:'chat',title:'Solve',prompt:'Solve equation'}]})}},
  execute:async({prompt})=>{assertEvidence(prompt);seen.push('worker');return {text:'Independent result'}},publish:async()=>{}});
 assert.equal(r.phase,'done');assert.ok(seen.includes('planner'));assert.ok(seen.includes('worker'));assert.ok(seen.includes('review'));
});

