import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs/promises';
const env={};
vm.runInNewContext((await fs.readFile(new URL('../public/studio-charts.js',import.meta.url),'utf8')).split('/* BEGIN STUDIO 3D */')[1].split('/* END STUDIO 3D */')[0],env);
const {compile,validate,sample,isSpec}=env.StudioChart3D;
test('safe two-variable formula grammar and exponent precedence',()=>{
 const calc=compile('z=2*x^2-y^2 + sin(pi/2)+a',['a']);assert.equal(calc({x:2,y:3,a:2}),2);
 assert.equal(compile('-x^2 + y^2')({x:3,y:4}),7);
 assert.equal(compile('2^3^2')({}),512);
 assert.equal(compile('1/(x-y)')({x:1,y:1}),null);
 assert.equal(compile('sqrt(x^2+y^2)')({x:3,y:4}),5);
 assert.equal(compile('x² + y³')({x:2,y:2}),12);
});
test('reject executable, unknown or excessively nested expressions',()=>{
 for(const s of ['alert(1)','constructor.constructor(1)','globalThis.fetch(1)','x;1','x[y]','x=4','Math.sin(x)','sin(x','x+','x,2','('.repeat(40)+'x'+')'.repeat(40)])assert.throws(()=>compile(s),s);
});
test('validates bounded domains and optional parameters',()=>{
 assert.ok(isSpec({type:'surface3d'}));
 const s=validate({type:'surface3d',expression:'a*x*y',xDomain:[-2,2],yDomain:[-4,4],parameters:[{name:'a',min:0,max:2,value:1}]});
 assert.equal(s.parameters[0].step,.02);assert.throws(()=>validate({type:'3d',expression:'x+y',xDomain:[2,1]}));assert.throws(()=>validate({type:'surface',expression:'a*x',parameters:[{name:'a',min:0,max:1,value:2}]}));assert.throws(()=>validate({type:'surface',expression:'x',parameters:[{name:'x',min:0,max:1,value:.5}]}));
});
test('mesh is bounded, excludes undefined and discontinuous regions',()=>{
 const s=validate({type:'surface3d',expression:'1/x',xDomain:[-2,2],yDomain:[-2,2]});
 const m=sample(s,10000);assert.equal(m.n,42);assert.equal(m.total,1849);assert.ok(m.computed<m.total);assert.ok(m.faces.every(f=>f.quad.every(p=>p.z!==null)));assert.ok(m.faces.every(f=>!(Math.min(...f.quad.map(p=>p.x))<0&&Math.max(...f.quad.map(p=>p.x))>0)));
 const no=sample(validate({type:'surface3d',expression:'sqrt(-1)'}));assert.equal(no.faces.length,0);assert.equal(no.computed,0);
});


test('natural surface route is precise and does not misread Russian numeric ranges',()=>{const h=env.StudioChart3D;assert.equal(h.wantsSurface('Построй график y=a*x, a от -3 до 3'),false);assert.equal(h.standaloneSurface('Построй 3D график z=x^2+y^2').expression,'x^2+y^2');assert.equal(h.standaloneSurface('Построй 3D график z=x+y и объясни пересечения'),null);assert.equal(h.surfaceFromPrompt('Создай 3D поверхность z=sin(x)*cos(y), x∈[-2,2], y∈[-3,3]').xDomain[0],-2)});
