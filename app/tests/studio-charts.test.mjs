import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {visualRequest,visualIntent,addVisualGuide,explicitFormulaChart,attachExactChart,finalizeVisualAnswer,isDirectExactChartRequest} from '../visual-instructions.mjs';
import {chooseRoute} from '../assistant-router.mjs';
import {runWorkflow} from '../workflow-runtime.mjs';
const require=createRequire(import.meta.url),v=require('../public/studio-charts.js');
test('strict expression grammar, precedence and real evaluation',()=>{
 assert.equal(v.compile('-2^2')({}),-4);
 assert.equal(v.compile('2^3^2')({}),512);
 assert.ok(Math.abs(v.compile('sin(pi/2)+a*x^2',['a'])({x:3,a:2})-19)<1e-8);
 assert.equal(v.compile('1/x')({x:0}),null);
 for(const x of ['alert(1)','x;process.exit()','constructor.constructor(1)','x["x"]','while(1)','x**2','1e99'])assert.throws(()=>v.compile(x));
});
test('slider changes function samples without inference',()=>{
 const s=v.validate({type:'function',title:'P',domain:[-2,2],parameters:[{name:'a',min:0,max:3,value:1,step:.1}],series:[{name:'f',expression:'a*x^2'}]});
 assert.equal(v.sample(s,{a:1})[0][0][1],4);assert.equal(v.sample(s,{a:3})[0][0][1],12);
 assert.throws(()=>v.validate({...s,parameters:[{name:'a',min:1,max:0,value:1}]}));
});
test('strict datasets, pie validation, CSV quotes and statistics',()=>{
 const s=v.parseCSV('Name;X;Y\n"A;B";2;3\nC;4;5');assert.deepEqual(s.labels,['A;B','C']);assert.deepEqual(s.series[0].values,[2,4]);
 assert.deepEqual(v.stats([1,4,9,null]),{count:3,min:1,max:9,sum:14,mean:14/3,median:4});
 assert.throws(()=>v.validate({type:'pie',labels:['A','B'],series:[{values:[-1,2]}]}));
 assert.throws(()=>v.parseCSV('item,value\nA,=1+1'));
 assert.throws(()=>v.validate({type:'scatter',series:[{points:[[1,Infinity]]}]}));
 assert.throws(()=>v.validate({type:'line',labels:['A'],series:[{values:[1,2]}]}));
});
test('visual prompt belongs to text tool, not image generation',()=>{
 assert.equal(visualRequest('Нарисуй график функции y=x^2'),'chart');
 assert.equal(visualRequest('Сделай учебные карточки'),'cards');
 assert.equal(visualRequest('Нарисуй кота'),null);
 const catalog=[{id:'qwen3.5:4b',installed:true,label:'Text'},{id:'DreamShaper_8_pruned.safetensors',installed:true,label:'Image'}];
 assert.equal(chooseRoute({prompt:'Нарисуй график y=x^2'},catalog,6).task,'chat');
 assert.equal(chooseRoute({prompt:'Нарисуй кота'},catalog,6).task,'image');
 const msg=[{role:'system',content:'User rules'},{role:'user',content:'chart'}];const copy=addVisualGuide(msg,'chart');assert.match(copy[0].content,/studio-chart/);assert.match(copy[0].content,/User rules/);assert.equal(msg[0].content,'User rules');
});
test('safe deterministic fallback and code diff',()=>{const s=explicitFormulaChart('Построй график y=x^2 на [-2, 2]');assert.deepEqual(s.domain,[-2,2]);assert.equal(v.sample(s)[0][0][1],4);assert.match(attachExactChart('Решение','Построй график y=x^2'),/studio-chart/);assert.equal(explicitFormulaChart('Нарисуй график неизвестных данных'),null);assert.equal(explicitFormulaChart('Построй график y=alert(1)'),null);assert.deepEqual(v.lineDiff('one\ntwo','one\nthree').map(x=>x.kind),['same','remove','add']);assert.throws(()=>v.lineDiff('x\n'.repeat(400),'y'));});

test('exact TeX equation with user slider and discontinuity, canonical inline artifact',()=>{
 const prompt=String.raw`Построй график $$ a \left(x+\frac{1}{x}\right)^2+5\left(x+\frac{1}{x}\right)-9a+15=0 $$, a от -3 до 3, x \in [-6;6]`;
 const spec=explicitFormulaChart(prompt,true);
 assert.deepEqual(spec.domain,[-6,6]);assert.equal(spec.parameters.length,1);assert.equal(spec.parameters[0].name,'a');assert.equal(spec.parameters[0].min,-3);assert.equal(spec.parameters[0].max,3);
 assert.equal(spec.series.length,2);const f=v.compile(spec.series[0].expression,['a']);assert.equal(f({x:1,a:2}),15);assert.equal(f({x:0,a:2}),null);
 const fence=String.fromCharCode(96).repeat(3),wrong=fence+'studio-chart\n'+JSON.stringify({type:'function',title:'Wrong model graph',domain:[-1,1],series:[{name:'wrong',expression:'x'}]})+'\n'+fence;
 const output=attachExactChart('Ответ\n\n'+wrong,prompt,true);assert.ok(output.includes('\n'+fence+'studio-chart\n'));assert.ok(!output.includes('Wrong model graph'));assert.ok(output.includes('Корни уравнения'));
 assert.deepEqual(explicitFormulaChart('Построй график y=a*x, a ∈ [-2;2]').domain,[-5,5]);
 assert.deepEqual(explicitFormulaChart('Построй график y=x^2 на [-2, 2]').domain,[-2,2]);
});

test('automatic inline visual guidance preserves instructions and explicit opt-out',()=>{
 const normal=[{role:'system',content:'Shared rules'},{role:'user',content:'Объясни, от чего зависит парабола'}];
 const guided=addVisualGuide(normal,visualIntent(normal[1].content));
 assert.match(guided[0].content,/studio-chart/);assert.match(guided[0].content,/ползун|parameters/);assert.match(guided[0].content,/Shared rules/);
 assert.equal(visualIntent('Объясни без графиков'),'off');assert.deepEqual(addVisualGuide(normal,'off'),normal);
 assert.equal(visualIntent('Нарисуй график'),'chart');assert.equal(visualIntent('Привет'),'auto');
});
test('automatic parameter exercise gets exact interactive graph without demanding visual mode',()=>{
 const prompt='Реши задачу с параметром: $$ a*x^2-4=0 $$';
 const out=finalizeVisualAnswer('Объяснение',prompt);
 const json=JSON.parse(out.match(/studio-chart\n([^\n]+)/)[1]);
 assert.equal(json.parameters[0].name,'a');assert.equal(json.series.length,2);
 assert.equal(v.compile(json.series[0].expression,['a'])({x:2,a:1}),0);
 assert.equal(finalizeVisualAnswer('Привет','Привет'),'Привет');
 assert.equal(finalizeVisualAnswer('Текст','Реши задачу с параметром без графиков: $$a*x=2$$'),'Текст');
});
test('strict complete chart JSON aliases handled, ordinary program examples untouched',()=>{
 const fence=String.fromCharCode(96).repeat(3),obj={type:'bar',title:'Расход',labels:['A','B'],series:[{name:'Данные',values:[1,3]}]},raw='Ответ\n'+fence+'json\n'+JSON.stringify(obj)+'\n'+fence;
 const output=finalizeVisualAnswer(raw,'Покажи диаграмму');
 assert.match(output,/studio-chart\n/);assert.equal(JSON.parse(output.match(/studio-chart\n([^\n]+)/)[1]).series[0].values[1],3);
 assert.equal(finalizeVisualAnswer(raw,'Покажи пример JSON'),'Ответ\n'+fence+'json\n'+JSON.stringify(obj)+'\n'+fence);
 const malicious='Ответ\n'+fence+'chart\n'+JSON.stringify({type:'function',series:[{expression:'constructor.constructor(1)'}]})+'\n'+fence;
 assert.equal(finalizeVisualAnswer(malicious,'Покажи диаграмму'),malicious);
});

test('exact chart replaces malformed model example and repeated finalization is idempotent',()=>{const f=String.fromCharCode(96).repeat(3),prompt='Построй интерактивный график функции y=a*x+2 с ползунком для параметра a от -3 до 3. Коротко объясни, что меняется при изменении a.';const wrong='Ниже представлен код интерактивного графика в виде JSON-объекта, соответствующего вашему запросу:\n\n'+f+'json\n{"type":"function","series":[{"name":"f(x)","expression":"a*x^2+b"}]}. Данные: {"type":"bar","labels":["A"]}.\n'+f;const once=finalizeVisualAnswer(wrong,prompt);assert.doesNotMatch(once,/a\*x\^2\+b|JSON-объекта/);assert.match(once,/наклон прямой/);assert.match(once,/a\*x\+2/);assert.equal(finalizeVisualAnswer(once,prompt),once);assert.equal((once.match(/График построен локально/g)||[]).length,1)});

test('recognized original formula gets concise explanation guide rather than redundant JSON generation',()=>{
 const p='Построй интерактивный график y=a*x+2 с ползунком для параметра a от -3 до 3.';
 const messages=[{role:'system',content:'Shared rules'},{role:'user',content:'Worker task with context'}];
 const g=addVisualGuide(messages,'chart',p)[0].content;
 assert.match(g,/автоматически построит/);assert.match(g,/Не генерируй JSON/);assert.doesNotMatch(g,/a\*x\^2\+b/);
 assert.match(addVisualGuide(messages,'chart','Построй график по данным: 1, 2, 3')[0].content,/studio-chart/);
 assert.match(addVisualGuide(messages,'chart',p+' Покажи код')[0].content,/studio-chart/);
 assert.equal(addVisualGuide(messages,'off',p),messages);
});
test('successful local chart suppresses false capability refusal but retains actual reasoning',()=>{
 const p='Построй интерактивный график y=a*x+2 с ползунком для параметра a от -3 до 3.';
 const fake='Я не могу создать или описать интерактивный графический интерфейс с ползунками.\n\nЧтобы увидеть результат самостоятельно, я могу предоставить полный алгоритм написания кода (Python).';
 const result=finalizeVisualAnswer(fake,p);assert.doesNotMatch(result,/не могу|Python/);assert.match(result,/наклон прямой/);assert.match(result,/точке 2/);assert.match(result,/studio-chart/);assert.equal(finalizeVisualAnswer(result,p),result);
 const retained=finalizeVisualAnswer(fake+'\n\nПри a=0 получится горизонтальная прямая.',p);assert.match(retained,/горизонтальная прямая/);assert.doesNotMatch(retained,/не могу/);
 const code=finalizeVisualAnswer(fake,p+' Покажи код');assert.match(code,/Python/);
});
test('explicit slider uses human-readable decimal increments rather than awkward hundredth steps',()=>{
 const s=explicitFormulaChart('Построй график y=a*x+2 с ползунком для параметра a от -3 до 3');assert.equal(s.parameters[0].step,.1);
 const t=explicitFormulaChart('Построй график y=a*x, a ∈ [-1000;1000]');assert.ok(t.parameters[0].step>=10&&t.parameters[0].step<=100);
});
test('elementary two-parameter plot replaces false model geometry with exact labeled explanation',()=>{
 const prompt='Построй интерактивный график y=a*x^2+b с параметрами a от -2 до 2 и b от -3 до 3. Коротко объясни, что меняется при изменении a и b.';
 const answer=finalizeVisualAnswer('Ошибочно: вершина b/a смещается влево.',prompt);assert.doesNotMatch(answer,/b\/a|смещается влево/);assert.match(answer,/Точное пояснение Studio/);assert.match(answer,/\(0,b\)/);assert.match(answer,/чем больше \$\|a\|\$, тем уже/);assert.match(answer,/горизонтальная прямая/);assert.match(answer,/вертикально/);assert.equal(finalizeVisualAnswer(answer,prompt),answer);
 const complete='Нужный отдельный разбор решения';assert.match(finalizeVisualAnswer(complete,'Построй график y=a*x^2+b и найди корни'),/Нужный отдельный разбор/);
});

test('direct elementary plot admits only whole plain quick tasks, preserves context and extra instructions',()=>{
 const prompt='Построй интерактивный график y=a*x^2+b с параметрами a от -2 до 2 и b от -3 до 3. Коротко объясни, что меняется при изменении a и b.';
 const base={mode:'quick',priority:'balanced',prompt};
 assert.equal(isDirectExactChartRequest(base),true);
 assert.equal(isDirectExactChartRequest({...base,prompt:'Построй график y=a*x+2 с ползунком для параметра a от -3 до 3.'}),true);
 for(const change of [{mode:'deep'},{priority:'quality'},{planOnly:true},{projectId:'fixture'},{selectedFiles:['fixture']},{image:'fixture'},{web:true},{model:'fixture'},{messages:[{role:'user',content:'fixture'}]},{prompt:prompt+' А ещё составь план урока.'},{prompt:'Построй график y=a*x^2+a.'},{prompt:'Построй график y=a*x^2+b и найди корни.'},{prompt:'Построй график y=a*x^2+b и сравни с y=x^3.'},{prompt:'Построй график y=a*x^3.'}])assert.equal(isDirectExactChartRequest({...base,...change}),false,JSON.stringify(change));
 const preserved=finalizeVisualAnswer('Дополнительное решение сохранено.',prompt+' А ещё составь план урока.');
 assert.match(preserved,/Дополнительное решение сохранено/);
});
test('direct quick graph returns exact validated artifact without planner/worker calls or claimed tokens',async()=>{
 const input={mode:'quick',priority:'fast',prompt:'Построй интерактивный график y=a*x^2+b с параметрами a от -2 до 2 и b от -3 до 3. Коротко объясни, что меняется при изменении a и b.'};
 const snapshots=[],forbidden=async()=>{throw Error('No model expected')};
 const result=await runWorkflow({input,job:{controller:new AbortController()},models:[],freeGiB:0.1,analyze:forbidden,execute:forbidden,publish:s=>snapshots.push(s)});
 assert.equal(result.phase,'done');assert.equal(result.planSource,'calculator');assert.equal(result.analyzer.id,null);assert.equal(result.steps.length,0);assert.equal(result.verification.scope,'deterministic_chart');assert.equal(result.verification.teamStatus,'not_run');assert.equal(result.usage,undefined);
 const chart=JSON.parse(result.text.match(/studio-chart\n([^\n]+)/)[1]);assert.equal(chart.parameters.length,2);assert.equal(v.compile(chart.series[0].expression,['a','b'])({x:2,a:-2,b:3}),-5);assert.match(result.text,/\(0,b\)/);assert.equal(snapshots.at(-1).phase,'done');
});

 test('invalid explicit graph ranges and out-of-range assigned coefficients never silently use defaults',()=>{
  for(const prompt of ['Построй график y=a*x, a ∈ [3;-3]','Построй график y=a*x, a от 0 до 0','Построй график y=a*x, x ∈ [2;2]','Построй график y=a*x на [3;-3]','Построй график y=a*x, a от 0 до 1, a=2']){assert.equal(explicitFormulaChart(prompt),null,prompt);assert.equal(isDirectExactChartRequest({prompt,mode:'quick',priority:'balanced'}),false,prompt)}
  const valid=explicitFormulaChart('Построй график y=a*x, a от 10 до 20');assert.equal(valid.parameters[0].value,10);assert.equal(valid.parameters[0].min,10);
 });
test('numerical roots detect crossings, tangencies and reject poles or mere near-zero minima',()=>{
 const near=(a,b)=>Math.abs(a-b)<1e-5;
 assert.ok(v.numericalRoots(x=>x*x-2,[-3,3]).some(x=>near(x,Math.sqrt(2))));
 assert.ok(v.numericalRoots(x=>(x-.12345)**2,[-2,2]).some(x=>near(x,.12345)));
 assert.deepEqual(v.numericalRoots(x=>1/(x-.111),[-2,2]),[]);
 assert.deepEqual(v.numericalRoots(x=>Math.tan(x),[1.2,1.8]),[]);
 assert.deepEqual(v.numericalRoots(x=>x*x+1e-10,[-2,2]),[]);
 assert.deepEqual(v.numericalRoots(x=>0,[-2,2]),[]);
 assert.ok(v.numericalRoots(x=>x*x-x-1,[-3,3]).some(x=>near(x,(1+Math.sqrt(5))/2)));
});
test('editing accepts conventional multiplication, powers and equations without unsafe execution',()=>{
 assert.equal(v.compile(v.editableExpression('y = 2x² + 3(x+1)'))({x:2}),17);
 assert.equal(v.compile(v.editableExpression('x² = 4'))({x:2}),0);
 assert.equal(v.compile(v.editableExpression('log10(x) + 1e-3'))({x:100}),2.001);
 assert.throws(()=>v.editableExpression('x=constructor.constructor(1)'));
});
