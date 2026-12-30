import test from 'node:test';
import assert from 'node:assert/strict';
import {callVisionIntent,isLiteralCallRead,chooseCallVision,preserveAsrForCallVision,CALL_VISION_INSTRUCTION} from '../call-vision.mjs';

const m=(id,changes={})=>({id,kind:'chat',installed:true,capabilities:['completion','vision'],visionResource:{available:true},validation:{state:'passed'},...changes});
const light=m('qwen3.5:0.8b'),normal=m('qwen3.5:4b');
const req={callTurn:true,hasImage:true,source:'camera',prompt:'Что ты видишь перед собой?',models:[normal,light],freeGiB:8};
test('only explicit simple captured-camera object questions receive bounded fast vision',()=>{
 for(const prompt of ['Что ты видишь?','Что у меня в руке?','Что это за предмет?','Какого цвета эта вещь?', 'Опиши предмет.', 'What am I holding?', 'What color is this?'])assert.equal(callVisionIntent(prompt,{source:'camera'}),'fast',prompt);
 assert.equal(callVisionIntent('Какого цвета фон на экране?',{source:'screen'}),'fast');
 assert.equal(callVisionIntent('What shape is on the screen?',{source:'screen'}),'fast');
 let plan=chooseCallVision(req);assert.equal(plan.model.id,light.id);assert.equal(plan.profile.requestedTokens,192);assert.ok(plan.profile.maxMessages<24&&plan.profile.maxChars<3500&&plan.profile.resolution===4096);assert.equal(plan.profile.reasoning,false);assert.equal(plan.profile.skipContinuation,true);assert.match(CALL_VISION_INSTRUCTION,/Не угадывай/);
 for(const change of [{callTurn:false},{callTurn:undefined},{hasImage:false},{source:'unknown'},{reasoning:true},{prompt:'Что ты видишь на мониторе?'},{prompt:'Что ты видишь? Прочитай текст.',source:'camera'},{prompt:'Что ты видишь? А потом реши задачу.'},{prompt:'Чем занимаюсь?'},{prompt:'Что ты видишь? '+('а'.repeat(200))}])assert.equal(chooseCallVision({...req,...change}),null,JSON.stringify(change));
});
test('text math UI numbers reading and ambiguous screenshots remain baseline quality profile',()=>{
 for(const prompt of ['Что написано на фото?', 'Прочитай текст', 'Что ты видишь в уравнении?', 'Что ты видишь? Сколько монет?', 'Что ты видишь? Объясни подробно.', 'Что это за предмет? Проверь, что написано.', 'Что это за кнопка?', 'Какие цвета у таблицы?', 'Опиши этот код', 'Read this screen', 'What do you see? Explain the error', 'Что на экране?', 'Реши пример', 'Какой номер на этикетке?']){
  assert.equal(callVisionIntent(prompt,{source:'camera'}),'quality',prompt);
  assert.equal(callVisionIntent(prompt,{source:'screen'}),'quality',prompt);
 }
});
test('native vision capability, installed status and actual resource admission required; fallback stays narrow',()=>{
 assert.equal(chooseCallVision({...req,freeGiB:3}).model.id,light.id);
 assert.equal(chooseCallVision({...req,prompt:'Какого цвета эта вещь?'}).model.id,normal.id);
 assert.equal(chooseCallVision({...req,source:'screen',prompt:'Какого цвета фон на экране?',freeGiB:4}),null);
 assert.equal(chooseCallVision({...req,source:'screen',prompt:'Какого цвета фон на экране?'}).model.id,normal.id);
 assert.equal(chooseCallVision({...req,freeGiB:2.6}),null);
 for(const unavailable of [{installed:false},{kind:'embedding'},{capabilities:['completion']},{visionResource:{available:false}},{visionResource:undefined},{validation:{state:'failed'}}])assert.equal(chooseCallVision({...req,models:[m(light.id,unavailable),normal]}).model.id,normal.id);
 assert.equal(chooseCallVision({...req,models:[m('mystery-model'),m('qwen3.5:9b')]}),null);
 assert.equal(chooseCallVision({...req,models:[normal],freeGiB:6}).model.id,normal.id);
});
test('resident ASR guard counts vision RAM and margin; quality can never use it',()=>{
 assert.equal(preserveAsrForCallVision({profile:'fast',modelId:light.id,freeGiB:4.2}),true);
 assert.equal(preserveAsrForCallVision({profile:'fast',modelId:light.id,freeGiB:4.19}),false);
 assert.equal(preserveAsrForCallVision({profile:'fast',modelId:normal.id,freeGiB:7.3}),true);
 assert.equal(preserveAsrForCallVision({profile:'fast',modelId:normal.id,freeGiB:7.29}),false);
 assert.equal(preserveAsrForCallVision({profile:'quality',modelId:light.id,freeGiB:20}),false);
 assert.equal(preserveAsrForCallVision({profile:'fast',modelId:'anything',freeGiB:20}),false);
});

test('literal OCR only for exact, complete screenshot-reading requests with attached call capture',()=>{
 const scope={callTurn:true,hasImage:true,source:'screen'};
 for(const q of ['Прочитай что написано','Прочитай, что написано на экране.','Пожалуйста, прочти текст на снимке','Прочитай мне текст вслух','Что тут написано?','Скажи, что написано на мониторе?','Перепиши надпись','Распознай текст','Read the text on the screen.','Read what is written','Please read the text aloud','What is written here?']){
  assert.equal(isLiteralCallRead(q,scope),true,q);
  assert.equal(isLiteralCallRead(q,{...scope,source:'camera'}),true,q);
 }
 for(const q of ['Что на экране?', 'Что ты видишь?', 'Прочитай текст и объясни', 'Прочитай уравнение и реши', 'Прочитай формулу', 'Реши задачу на экране', 'Прочитай код B7K-42', 'Прочитай номер телефона', 'Перепиши текст и сохрани', 'Что написано? Проверь ошибки', 'Нужно прочитать текст и открыть сайт', 'Read the text and translate it', 'Read the equation', 'Read the serial number', 'What is written? Summarize it', 'Прочитай текст с экрана, затем ответь', 'Прочитай '+('а'.repeat(220))])assert.equal(isLiteralCallRead(q,scope),false,q);
 for(const change of [{callTurn:false},{callTurn:undefined},{hasImage:false},{source:'unknown'},{source:'file'}])assert.equal(isLiteralCallRead('Прочитай текст', {...scope,...change}),false);
});
