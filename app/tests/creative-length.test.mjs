import {test} from 'node:test';
import assert from 'node:assert/strict';
import {creativeLengthConstraint as limit,guideCreativeLength as guide,creativeLengthReceipt as receipt} from '../creative-length.mjs';
const request='Напиши небольшую оригинальную историю из трёх абзацев (100–130 слов) о роботе-садовнике, который впервые увидел снег. Придумай заголовок; без списков.';
test('explicit Russian range establishes word and paragraph targets without changing user input',()=>{
 const c=limit(request);assert.deepEqual(c,{min:100,max:130,target:110,paragraphs:3,excludeTitle:true,language:'ru'});
 const messages=[{role:'system',content:'Сохраняй правила безопасности.'},{role:'user',content:request}];
 const out=guide(messages,request);assert.equal(out[1],messages[1]);assert.match(out[0].content,/100–130 слов.*110 слов/u);assert.match(out[0].content,/37 слов в каждом/u);assert.match(out[0].content,/Сохраняй правила безопасности/u);assert.equal(messages[0].content,'Сохраняй правила безопасности.');
});
test('single count, numeric ranges and English requests',()=>{
 assert.deepEqual(limit('Write an essay in three paragraphs, 100-130 words.'),{min:100,max:130,target:110,paragraphs:3,excludeTitle:false,language:'en'});
 assert.equal(limit('Напиши рассказ ровно 60 слов.').target,60);
 assert.deepEqual([limit('Сочини сказку до 30 слов.').min,limit('Сочини сказку до 30 слов.').max],[0,30]);
 assert.equal(limit('Write an essay of at least 100 words.').max,null);
 assert.deepEqual([limit('Напиши текст примерно 100 слов.').min,limit('Напиши текст примерно 100 слов.').max],[90,110]);
});
test('noncreative or ambiguous prompts do not affect model requests',()=>{
 for(const p of ['Реши квадратное уравнение и объясни до 30 слов','Напиши функцию Python: обработай 100 слов','Посчитай 100 слов в тексте','Напиши рассказ 50 слов, затем эссе 100 слов','Объясни, почему запрос «Напиши рассказ 100 слов» плох','Напиши рассказ 200–100 слов']){assert.equal(limit(p),null,p);const m=[{role:'user',content:p}];assert.equal(guide(m,p),m);}
});
test('count is measured honestly; no output is cut or falsely accepted',()=>{
 const p='Напиши рассказ ровно 5 слов, добавь заголовок.';
 assert.deepEqual(receipt('# Зимний сад\n\nРобот-садовник впервые увидел белый снег.',p),{words:5,min:5,max:5,withinBounds:true,excludedTitle:true});
 assert.equal(receipt('Робот увидел снег.',p).withinBounds,false);
 assert.equal(receipt('Однажды робот увидел много белого снега.',p).withinBounds,false);
});
