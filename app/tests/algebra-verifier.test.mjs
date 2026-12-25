import {test} from 'node:test';
import assert from 'node:assert/strict';
import {solvePolynomialEquation as solve} from '../algebra-verifier.mjs';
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