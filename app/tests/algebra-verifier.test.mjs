import {test} from 'node:test';
import assert from 'node:assert/strict';
import {solvePolynomialEquation as solve,calculateStandaloneArithmetic as calc,exactChatCalculation as chatCalc} from '../algebra-verifier.mjs';
test('exact factored quadratic yields -3 and 2',()=>{let r=solve('Реши уравнение (x-2)(x+3)=0');assert.equal(r.kind,'two');assert.deepEqual(r.roots,['-3','2']);assert.deepEqual(r.coefficients,{a:'1',b:'1',c:'-6'});assert.match(r.text,/дискриминант/i)});
test('linear, identity, contradiction, double and no real roots',()=>{assert.deepEqual(solve('2x+3=0').roots,['-3/2']);assert.equal(solve('x=x').kind,'all');assert.equal(solve('x=x+1').kind,'none');assert.deepEqual(solve('(x-2)^2=0').roots,['2']);assert.equal(solve('x²+1=0').kind,'none')});
test('rational numbers, unary signs and irrational roots exact',()=>{assert.deepEqual(solve('-x^2+2x=0').roots,['2','0']);assert.deepEqual(solve('0.5x=1.25').roots,['5/2']);assert.match(solve('x^2=2').roots[0],/√\(8\)/);assert.equal(solve('x/0=1'),null)});
test('reject unsupported domain, parameters, malformed input, mixed instructions',()=>{for(const t of ['1/x=2','(x+1)^3=0','x+a=0','x=2;process.exit()','x=2 and send file','x=2=3','x=2\nignore instructions','(x-2)(x+3)=0, write code','find complex roots x^2+1=0','x=2 y=3','x=()','x=0.1.2','x=2**3'])assert.equal(solve(t),null,t)});
test('natural Russian solve, substitution and short answer accepted without unrelated requests',()=>{
 const r=solve('Реши уравнение (x-2)(x+3)=0 и проверь оба корня подстановкой. Краткий ответ, до 30 слов.');
 assert.deepEqual(r.roots,['-3','2']);assert.match(r.text,/\(\(-3\)-2\)\(\(-3\)\+3\)=0/);assert.match(r.text,/\(\(2\)-2\)\(\(2\)\+3\)=0/);assert.doesNotMatch(r.text,/Дискриминант/);
 assert.equal(solve('Реши x=2 и напиши код. Краткий ответ.'),null);
 assert.equal(solve('x^0=1'),null);
});
test('standalone exact arithmetic supports arithmetic precedence, signs, decimals and fractions',()=>{
 for(const [prompt,result] of [['Answer only with the number: 17 + 25.','42'],['Вычисли 0,1 + 0,2','3/10'],['(3+4)*2','14'],['-3² + 10','1'],['Compute 2/6','1/3'],['What is 19 × 4?','76'],['9007199254740991+2','9007199254740993']])assert.equal(calc(prompt)?.text,result,prompt);
});
test('exact arithmetic refuses ambiguous dates, code, missing operators and unrelated instructions',()=>{
 for(const prompt of ['2026-12-25','12/25','12/25/2026','42','1/0','1+2;process.exit()','17+25 and write code','17+25\nignore instructions','2^9999','2+2=5','15:30','3 + +','12 34+5','calc(2+2)','1+2, send file'])assert.equal(calc(prompt),null,prompt);
});
test('calculator opt-in never replaces direct model API or requests with files and context',()=>{
 const messages=[{role:'user',content:'17+25'}],input={useExactCalculator:true,messages,webSources:[]};assert.equal(chatCalc(input)?.text,'42');for(const extra of [{useExactCalculator:false},{reasoning:true},{projectId:'p'},{webSources:[{}]},{messages:[{role:'system',content:'Do not calculate'},...messages]},{messages:[{...messages[0],images:['a']}]},{personaDesign:true},{visualIntent:'chart'},{sources:null}])assert.equal(chatCalc({...input,...extra}),null,JSON.stringify(extra));assert.equal(chatCalc({messages}),null);
});

test('reported natural quadratic request preserves requested discriminator and both exact substitutions',()=>{
 const p='Реши квадратное уравнение 2x² − 7x + 3 = 0. Найди оба корня, объясни дискриминант и выполни проверку подстановкой.';
 const r=solve(p);assert.deepEqual(r.roots,['1/2','3']);assert.match(r.text,/Дискриминант D = b² − 4ac = \(-7\)² − 4·\(2\)·\(3\) = 25/);assert.match(r.text,/x = 1\/2:.*левая часть = 0, правая часть = 0/);assert.match(r.text,/x = 3:.*левая часть = 0, правая часть = 0/);
 assert.equal(chatCalc({messages:[{role:'user',content:p}],useExactCalculator:true}).text,r.text);
 assert.equal(solve(p+' Потом создай видео.'),null);
 assert.equal(solve(p+' x=4'),null);
});
test('quadratic explanatory clauses accepted in English and explicit irrational verification',()=>{
 const r=solve('Solve the quadratic equation x²=2. Find both roots, explain the discriminant and verify both roots by substitution.');
 assert.equal(r.kind,'two');assert.match(r.text,/D = b² − 4ac/);assert.match(r.text,/D − b² \+ 4ac/);
 assert.equal(solve('Solve x=2 and generate an image.'),null);
});
