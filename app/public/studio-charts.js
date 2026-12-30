/* Studio's local visualization runtime. Declarative data only; never executes model-provided code. */
(function(global){
'use strict';
const NS='http://www.w3.org/2000/svg',COLORS=['#BB745B','#668B68','#628BAC','#9D7D2E','#947DA9','#B66F8A','#4D8F8A','#A7754B'],DASHES=['','9 5','2 5','12 4 2 4','5 4','15 5'];
const funcs=Object.freeze({sin:Math.sin,cos:Math.cos,tan:Math.tan,sqrt:Math.sqrt,abs:Math.abs,exp:Math.exp,ln:Math.log,log:Math.log,log10:Math.log10,asin:Math.asin,acos:Math.acos,atan:Math.atan,floor:Math.floor,ceil:Math.ceil});
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),finite=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e12;
const clean=(s,n=120)=>typeof s==='string'?s.trim().slice(0,n):'';
const num=(v)=>{if(!finite(v))throw Error('Недопустимое число');return v;};
const fmt=v=>Math.abs(v)>=1e5||Math.abs(v)>0&&Math.abs(v)<.001?v.toExponential(2):Number(v.toPrecision(5)).toLocaleString('ru-RU');
function compile(source,allowed=[]){
 if(typeof source!=='string'||!source.length||source.length>240)throw Error('Формула слишком длинная');
 source=source.replace(/−/g,'-').replace(/×/g,'*').replace(/÷/g,'/').replace(/π/g,'pi').replace(/\s+/g,'');
 const tokens=source.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z][A-Za-z0-9_]*|[+\-*/^()]/g)||[];
 if(tokens.join('')!==source||tokens.length>180)throw Error('Формула содержит недопустимые символы');
 let i=0,depth=0;
 function atom(){if(++depth>24)throw Error('Слишком сложная формула');let t=tokens[i++],fn;
  if(t==='('){fn=add();if(tokens[i++]!==')')throw Error('Закройте скобку');}
  else if(/^\d|^\.\d/.test(t||'')){const v=Number(t);if(!finite(v))throw Error('Недопустимое число');fn=()=>v;}
  else if(t==='pi'||t==='e'){const v=t==='pi'?Math.PI:Math.E;fn=()=>v;}
  else if(own(funcs,t)){if(tokens[i++]!=='(')throw Error('После функции нужны скобки');const x=add();if(tokens[i++]!==')')throw Error('Закройте скобку');fn=c=>funcs[t](x(c));}
  else if(t==='x'||allowed.includes(t)){fn=c=>c[t];}
  else throw Error('Неизвестный символ: '+(t||'конец формулы'));
  depth--;return fn;
 }
 function power(){let left=atom();if(tokens[i]==='^'){i++;const a=left,b=unary();left=c=>Math.pow(a(c),b(c));}return left}
 function unary(){if(tokens[i]==='+'||tokens[i]==='-'){const sign=tokens[i++]==='-'?-1:1,child=unary();return c=>sign*child(c)}return power()}
 function mul(){let a=unary();while(tokens[i]==='*'||tokens[i]==='/'){const op=tokens[i++],l=a,r=unary();a=op==='*'?c=>l(c)*r(c):c=>l(c)/r(c)}return a}
 function add(){let a=mul();while(tokens[i]==='+'||tokens[i]==='-'){const op=tokens[i++],l=a,r=mul();a=op==='+'?c=>l(c)+r(c):c=>l(c)-r(c)}return a}
 const f=add();if(i!==tokens.length)throw Error('Лишние символы в формуле');return ctx=>{const v=f(ctx);return finite(v)?v:null};
}
function validate(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Нужен объект JSON');
 const type=raw.type;if(!['function','line','bar','pie','scatter','histogram','table'].includes(type))throw Error('Неизвестный тип графика');
 const title=clean(raw.title)||'Визуализация',xLabel=clean(raw.xLabel,60),yLabel=clean(raw.yLabel,60);
 if(!Array.isArray(raw.series)||!raw.series.length||raw.series.length>6)throw Error('Нужно от 1 до 6 рядов');
 const spec={type,title,xLabel,yLabel,series:[],parameters:[],labels:[]};
 if(type==='function'){
  const d=raw.domain||[-5,5];if(!Array.isArray(d)||d.length!==2||!finite(d[0])||!finite(d[1])||d[0]>=d[1]||d[1]-d[0]>1e6)throw Error('Некорректный диапазон X');
  spec.domain=d.slice();
  if(raw.parameters!==undefined&&(!Array.isArray(raw.parameters)||raw.parameters.length>5))throw Error('Максимум 5 параметров');
  const names=[];
  for(const p of raw.parameters||[]){if(!p||typeof p.name!=='string'||!/^[a-zA-Z][a-zA-Z0-9_]{0,11}$/.test(p.name)||['x','pi','e'].includes(p.name)||own(funcs,p.name)||names.includes(p.name))throw Error('Некорректное имя параметра');
   const min=num(p.min),max=num(p.max),value=num(p.value),step=num(p.step??(max-min)/100);if(min>=max||value<min||value>max||step<=0||step>max-min||max-min>1e6)throw Error('Некорректный ползунок');names.push(p.name);spec.parameters.push({name:p.name,min,max,value,step});
  }
  spec.series=raw.series.map((s,i)=>{const expression=clean(s?.expression,240);compile(expression,names);return {name:clean(s?.name)||expression||'Ряд '+(i+1),expression};});
 }else if(type==='scatter'){
  spec.series=raw.series.map((s,i)=>{if(!Array.isArray(s?.points)||s.points.length>500||!s.points.length)throw Error('Нужен массив точек [x,y]');return {name:clean(s.name)||'Ряд '+(i+1),points:s.points.map(p=>{if(!Array.isArray(p)||p.length!==2)throw Error('Некорректная точка');return p.map(num)})};});
 }else{
  if(!Array.isArray(raw.labels)||!raw.labels.length||raw.labels.length>200)throw Error('Нужно 1–200 подписей');
  spec.labels=raw.labels.map(x=>typeof x==='number'?String(num(x)):clean(x,80));
  if(type==='pie'&&raw.series.length!==1)throw Error('Круговая диаграмма использует один ряд');
  spec.series=raw.series.map((s,i)=>{if(!Array.isArray(s?.values)||s.values.length!==spec.labels.length)throw Error('Число значений должно совпадать с подписями');const values=s.values.map(num);if(type==='pie'&&(values.some(v=>v<0)||values.every(v=>v===0)))throw Error('Для круга нужны неотрицательные доли');return {name:clean(s.name)||'Ряд '+(i+1),values};});
 }
 return spec;
}
function sample(spec,params={},domain=spec.domain){
 const base=Object.create(null);for(const p of spec.parameters||[])base[p.name]=finite(params[p.name])?params[p.name]:p.value;
 if(spec.type==='function')return spec.series.map(s=>{const calc=compile(s.expression,spec.parameters.map(p=>p.name));return Array.from({length:301},(_,i)=>{const x=domain[0]+(domain[1]-domain[0])*i/300;return [x,calc({...base,x})]})});
 if(spec.type==='scatter')return spec.series.map(s=>s.points);
 return spec.series.map(s=>s.values.map((v,i)=>[i,v]));
}
function numericalRoots(fn,domain,limit=32){
 const [lo,hi]=domain,n=600,step=(hi-lo)/n,points=[];
 if(!finite(lo)||!finite(hi)||!(step>0))return [];
 const safe=x=>{try{const y=fn(x);return finite(y)?y:null}catch{return null}};
 for(let i=0;i<=n;i++){const x=lo+i*step;points.push([x,safe(x)])}
 const valid=points.filter(p=>p[1]!==null);
 if(!valid.length||valid.every(p=>p[1]===0))return [];
 const found=[],xtol=Math.max(1e-10,step*1e-4);
 function accept(x,scale=1){const y=safe(x),tol=Math.max(1e-12,Math.min(1e-7,Math.abs(scale)*1e-9));if(y===null||Math.abs(y)>tol||found.some(v=>Math.abs(v-x)<=xtol))return;found.push(x)}
 for(let i=0;i<=n&&found.length<limit;i++){
  const [x,y]=points[i],prev=points[i-1],next=points[i+1];
  if(y===null)continue;
  if(y===0&&(!prev||prev[1]!==0)&&(!next||next[1]!==0))accept(x);
  if(next&&next[1]!==null&&y!==0&&next[1]!==0&&Math.sign(y)!==Math.sign(next[1])){
   let a=x,b=next[0],fa=y,fb=next[1],best=Math.abs(fa)<Math.abs(fb)?a:b,bestY=Math.min(Math.abs(fa),Math.abs(fb)),validBracket=true;
   for(let j=0;j<52;j++){const m=(a+b)/2,fm=safe(m);if(fm===null){validBracket=false;break}if(Math.abs(fm)<bestY){best=m;bestY=Math.abs(fm)}if(fm===0||m===a||m===b)break;if(Math.sign(fm)===Math.sign(fa)){a=m;fa=fm}else{b=m;fb=fm}}
   if(validBracket)accept(best,Math.min(Math.abs(y),Math.abs(next[1])));
  }
  if(prev&&next&&prev[1]!==null&&next[1]!==null&&Math.abs(y)<Math.abs(prev[1])&&Math.abs(y)<Math.abs(next[1])){
   let a=prev[0],b=next[0],best=x,bestY=Math.abs(y),validMinimum=true;
   for(let j=0;j<36;j++){const l=a+(b-a)/3,r=b-(b-a)/3,fl=safe(l),fr=safe(r);if(fl===null||fr===null){validMinimum=false;break}if(Math.abs(fl)<bestY){best=l;bestY=Math.abs(fl)}if(Math.abs(fr)<bestY){best=r;bestY=Math.abs(fr)}if(Math.abs(fl)<Math.abs(fr))b=r;else a=l}
   if(validMinimum)accept(best,Math.min(Math.abs(prev[1]),Math.abs(next[1])));
  }
 }
 return found.sort((a,b)=>a-b).slice(0,limit);
}
function editableExpression(raw,parameters=[]){
 let text=String(raw||'').trim().replace(/²/g,'^2').replace(/³/g,'^3').replace(/−/g,'-').replace(/×/g,'*').replace(/÷/g,'/').replace(/π/g,'pi').replace(/\s+/g,'');
 const parts=text.split('=');if(parts.length>2||parts.some(x=>!x))throw Error('Введите функцию или одно уравнение');
 if(parts.length===2)text=/^(?:y|[a-zA-Z]\(x\))$/.test(parts[0])?parts[1]:'('+parts[0]+')-('+parts[1]+')';
 // Do not touch scientific notation such as 1e-3.
 const tokens=text.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z][A-Za-z0-9_]*|[+\-*/^()]/g)||[];
 if(tokens.join('')!==text)throw Error('Формула содержит недопустимые символы');
 text=tokens.map((t,i)=>{const prev=tokens[i-1],num=x=>/^\d|^\.\d/.test(x||''),identifier=x=>/^[A-Za-z]/.test(x||'');return ((num(prev)&&(identifier(t)||t==='('))||(prev===')'&&(identifier(t)||num(t)||t==='('))||(['x','pi','e',...parameters].includes(prev)&&t==='(')?'*':'')+t;}).join('');
 compile(text,parameters);return text;
}
function robustFunctionBounds(values){const a=values.filter(finite).sort((x,y)=>x-y);if(!a.length)return [-1,1];let min=a[0],max=a.at(-1);if(a.length>40){const lo=a[Math.floor((a.length-1)*.025)],hi=a[Math.ceil((a.length-1)*.975)],span=Math.max(1e-9,hi-lo);if(max-min>span*3){min=lo;max=hi}}min=Math.min(0,min);max=Math.max(0,max);return min===max?[min-.5,max+.5]:[min,max]}
function stats(values){const a=values.filter(finite).sort((a,b)=>a-b);if(!a.length)return null;const sum=a.reduce((s,v)=>s+v,0);return {count:a.length,min:a[0],max:a.at(-1),sum,mean:sum/a.length,median:(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2};}
function parseCSV(input){
 if(typeof input!=='string'||input.length>150000)throw Error('Таблица слишком велика');
 input=input.replace(/^\uFEFF/,'').trim();if(!input)throw Error('Пустая таблица');
 const first=input.split(/\r?\n/)[0],sep=first.includes('\t')?'\t':first.includes(';')?';':',';
 const rows=[];let row=[],cell='',quote=false;
 for(let i=0;i<input.length;i++){const c=input[i];if(c==='"'){if(quote&&input[i+1]==='"'){cell+='"';i++;}else quote=!quote;}else if(!quote&&c===sep){row.push(cell.trim());cell='';}else if(!quote&&(c==='\n'||c==='\r')){if(c==='\r'&&input[i+1]==='\n')i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell='';}else cell+=c;}
 if(quote)throw Error('Незакрытые кавычки');row.push(cell.trim());if(row.some(Boolean))rows.push(row);
 if(rows.length<2||rows.length>201||rows[0].length<2||rows[0].length>7||rows.some(r=>r.length!==rows[0].length))throw Error('Нужна таблица с заголовком: 1–200 строк и 2–7 столбцов');
 const labels=rows.slice(1).map(r=>r[0]),series=rows[0].slice(1).map((name,i)=>({name,values:rows.slice(1).map(r=>{const v=r[i+1].replace(/\s/g,'').replace(',','.');if(!v||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(v))throw Error('Столбцы после первого должны содержать числа');return num(Number(v));})}));
 return validate({type:'bar',title:'Данные из таблицы',labels,series});
}
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const sv=(tag,attrs,text)=>{const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs||{}))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e};
const btn=(text,action)=>{const b=el('button',text,'ghost chart-button');b.type='button';b.onclick=action;return b};
function download(name,data,type){const u=URL.createObjectURL(new Blob([data],{type})),a=el('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function render(raw,options={}){
 if(global.StudioChart3D?.isSpec(raw))return global.StudioChart3D.render(raw,options);
 const spec=validate(raw),card=el('section',undefined,'studio-chart'),head=el('header',undefined,'chart-head'),heading=el('div'),tools=el('div',undefined,'chart-tools');
 heading.append(el('span',(globalThis.StudioI18n?.t('Интерактивные данные')??'Интерактивные данные'),'chart-kicker'),el('h3',spec.title));head.append(heading,tools);card.append(head);
 const sliders=el('div',undefined,'chart-parameters'),legend=el('div',undefined,'chart-legend'),plot=el('div',undefined,'chart-plot'),tip=el('div','Коснитесь точки для значения','chart-tip'),summary=el('div',undefined,'chart-summary'),table=el('div',undefined,'chart-data hidden');card.append(plot,tip,legend,sliders,summary,table);
 const params=Object.fromEntries(spec.parameters.map(p=>[p.name,p.value]));let domain=spec.domain?.slice(),muted=new Set(),lastSvg,rows=[],tableOpen=spec.type==='table',viewX=null,viewY=null,geometry=null,drawFrame=0;let fixedY=spec.type==='function'?robustFunctionBounds(sample(spec,params,domain).flat().map(x=>x[1]).filter(finite)):null;
 const rangeFields=[];let lastPlotWidth=760;card.getChartSpec=()=>validate({...spec,parameters:spec.parameters.map(p=>({...p,value:params[p.name]}))});const publish=()=>options.onChange?.(card.getChartSpec());
 for(const p of spec.parameters){
  const box=el('div',undefined,'chart-slider chart-param-slider'),header=el('div',undefined,'chart-param-head'),text=el('span'),range=el('input'),number=el('input');
  range.type='range';range.min=p.min;range.max=p.max;range.step='any';range.value=p.value;range.setAttribute('aria-label',p.name);
  number.type='number';number.min=p.min;number.max=p.max;number.step='any';number.inputMode='decimal';number.value=String(p.value);number.className='chart-param-number';number.setAttribute('aria-label','Точное значение '+p.name);number.title='Введите точное значение от '+fmt(p.min)+' до '+fmt(p.max);
  text.textContent=p.name+' = '+fmt(p.value);header.append(text,number);box.append(header,range);sliders.append(box);
  const clamp=v=>Math.max(p.min,Math.min(p.max,v));
  function update(v,syncNumber=true){params[p.name]=clamp(v);range.value=String(params[p.name]);if(syncNumber)number.value=String(params[p.name]);number.removeAttribute('aria-invalid');text.textContent=p.name+' = '+fmt(params[p.name]);if(!viewY)fixedY=robustFunctionBounds(sample(spec,params,domain).flat().map(x=>x[1]).filter(finite));draw();publish()}
  range.oninput=()=>{const v=Number(range.value),snapped=Number((p.min+Math.round((v-p.min)/p.step)*p.step).toPrecision(12));update(v===p.max?p.max:snapped)};
  range.onkeydown=e=>{let v;if(['ArrowLeft','ArrowDown'].includes(e.key))v=params[p.name]-p.step;else if(['ArrowRight','ArrowUp'].includes(e.key))v=params[p.name]+p.step;else if(e.key==='Home')v=p.min;else if(e.key==='End')v=p.max;else return;e.preventDefault();update(Number(v.toPrecision(12)))};
  number.oninput=()=>{const v=number.valueAsNumber;if(Number.isFinite(v)&&v>=p.min&&v<=p.max)update(v,false);else number.setAttribute('aria-invalid','true')};
  number.onchange=number.onblur=()=>{const v=number.valueAsNumber;if(Number.isFinite(v))update(v);else{number.value=String(params[p.name]);number.removeAttribute('aria-invalid')}};
  rangeFields.push({range,number,text,p});
 }
 const navigation=spec.type==='function'||spec.type==='scatter';
 function redraw(){if(!drawFrame)drawFrame=requestAnimationFrame(()=>{drawFrame=0;draw()})}
 function resetView(){domain=spec.domain?.slice();viewX=viewY=null;if(spec.type==='function')fixedY=robustFunctionBounds(sample(spec,params,domain).flat().map(x=>x[1]).filter(finite));draw()}
 if(navigation){
  plot.classList.add('chart-navigation');plot.tabIndex=0;plot.setAttribute('aria-label','Интерактивный график: колесо для масштаба, перетаскивание для перемещения');
  tip.textContent='Колесо или щипок — масштаб · перетаскивание — перемещение · наведите на линию';
  tools.append(btn((globalThis.StudioI18n?.t('Сброс вида')??'Сброс вида'),resetView));
  function toPlot(x,y){const r=plot.querySelector('svg')?.getBoundingClientRect();return r&&geometry?[(x-r.left)*geometry.w/r.width,(y-r.top)*geometry.h/r.height]:null}
  function setView(x,y){const valid=(a,max)=>a.every(finite)&&a[1]-a[0]>=1e-7&&a[1]-a[0]<=max;if(!valid(x,1e6)||!valid(y,2e12))return;viewX=x;viewY=y;if(spec.type==='function')domain=x;redraw()}
  function zoom(x,y,scale,g=geometry){
   if(!g||!Number.isFinite(scale))return;const fx=Math.max(0,Math.min(1,(x-g.left)/g.pw)),fy=Math.max(0,Math.min(1,1-(y-g.top)/g.ph)),cx=g.xmin+fx*(g.xmax-g.xmin),cy=g.ymin+fy*(g.ymax-g.ymin);
   setView([cx+(g.xmin-cx)*scale,cx+(g.xmax-cx)*scale],[cy+(g.ymin-cy)*scale,cy+(g.ymax-cy)*scale]);
  }
  plot.addEventListener('wheel',e=>{const p=toPlot(e.clientX,e.clientY),g=geometry;if(!p||!g||p[0]<g.left||p[0]>g.left+g.pw||p[1]<g.top||p[1]>g.top+g.ph)return;e.preventDefault();zoom(...p,Math.exp(Math.max(-1,Math.min(1,e.deltaY*(e.deltaMode===1?.035:.0015)))),{...g,...(viewX?{xmin:viewX[0],xmax:viewX[1]}:{}),...(viewY?{ymin:viewY[0],ymax:viewY[1]}:{})})},{passive:false});
  const pointers=new Map();let start=null;
  function begin(){const list=[...pointers.values()];if(!list.length||!geometry){start=null;return}const [a,b]=list;start={g:{...geometry},cx:b?(a[0]+b[0])/2:a[0],cy:b?(a[1]+b[1])/2:a[1],dist:b?Math.hypot(a[0]-b[0],a[1]-b[1]):0};}
  plot.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button!==0)return;const p=toPlot(e.clientX,e.clientY);if(!p||!geometry||p[0]<geometry.left||p[0]>geometry.left+geometry.pw||p[1]<geometry.top||p[1]>geometry.top+geometry.ph)return;pointers.set(e.pointerId,p);try{plot.setPointerCapture(e.pointerId)}catch{}plot.classList.add('chart-panning');begin();});
  plot.addEventListener('pointermove',e=>{const p=toPlot(e.clientX,e.clientY);if(!p)return;if(!pointers.has(e.pointerId)){geometry?.hover?.(...p);return}pointers.set(e.pointerId,p);if(!start)return;const [a,b]=pointers.values(),cx=b?(a[0]+b[0])/2:a[0],cy=b?(a[1]+b[1])/2:a[1],g=start.g,dist=b?Math.hypot(a[0]-b[0],a[1]-b[1]):0,scale=b&&dist>0&&start.dist>0?Math.max(.05,Math.min(20,start.dist/dist)):1,fx=Math.max(0,Math.min(1,(start.cx-g.left)/g.pw)),fy=Math.max(0,Math.min(1,1-(start.cy-g.top)/g.ph)),x0=g.xmin+fx*(g.xmax-g.xmin),y0=g.ymin+fy*(g.ymax-g.ymin),dx=-(cx-start.cx)/g.pw*(g.xmax-g.xmin)*scale,dy=(cy-start.cy)/g.ph*(g.ymax-g.ymin)*scale;
   setView([x0+(g.xmin-x0)*scale+dx,x0+(g.xmax-x0)*scale+dx],[y0+(g.ymin-y0)*scale+dy,y0+(g.ymax-y0)*scale+dy]);
  });
  const end=e=>{pointers.delete(e.pointerId);if(!pointers.size){start=null;plot.classList.remove('chart-panning')}else begin()};for(const event of ['pointerup','pointercancel','lostpointercapture'])plot.addEventListener(event,end);
  plot.addEventListener('pointerleave',()=>{if(!pointers.size)geometry?.leave?.()});
  plot.addEventListener('keydown',e=>{if(!geometry)return;const g=geometry;if(e.key==='Home'){e.preventDefault();resetView();return}if(e.key==='+'||e.key==='='||e.key==='-'){e.preventDefault();zoom(g.left+g.pw/2,g.top+g.ph/2,e.key==='-'?1.2:.82);return}const dir={ArrowLeft:[-.1,0],ArrowRight:[.1,0],ArrowUp:[0,.1],ArrowDown:[0,-.1]}[e.key];if(!dir)return;e.preventDefault();const dx=dir[0]*(g.xmax-g.xmin),dy=dir[1]*(g.ymax-g.ymin);setView([g.xmin+dx,g.xmax+dx],[g.ymin+dy,g.ymax+dy])});
 }
 function drawLegend(){
  legend.replaceChildren();const entries=spec.type==='pie'?spec.labels.map((name,i)=>({name,i})):spec.series.map((s,i)=>({name:s.name,i}));
  for(const entry of entries){const b=btn(entry.name,()=>{if(muted.has(entry.i))muted.delete(entry.i);else if(muted.size<entries.length-1)muted.add(entry.i);b.setAttribute('aria-pressed',String(!muted.has(entry.i)));b.classList.toggle('muted-series',muted.has(entry.i));draw()});const dot=el('span',undefined,'chart-swatch');dot.style.background=COLORS[entry.i%COLORS.length];b.prepend(dot);b.setAttribute('aria-pressed',String(!muted.has(entry.i)));b.classList.toggle('muted-series',muted.has(entry.i));legend.append(b);}
 }
 if(spec.type==='function'){
  const editor=el('div',undefined,'chart-equations'),editorHeader=el('div',undefined,'chart-equations-head'),fields=el('div',undefined,'chart-equation-fields'),error=el('div',undefined,'chart-formula-error');
  error.setAttribute('role','status');editorHeader.append(el('strong',(globalThis.StudioI18n?.t('Уравнения и функции')??'Уравнения и функции')));editor.append(editorHeader,fields,error);card.insertBefore(editor,sliders);
  function refreshEditors(){
   fields.replaceChildren();spec.series.forEach((series,i)=>{
    const row=el('div',undefined,'chart-equation-row'),color=el('span',undefined,'chart-equation-color'),input=el('input');color.style.background=COLORS[i%COLORS.length];input.type='text';input.value=series.expression;input.maxLength=240;input.spellcheck=false;input.className='chart-equation-input';input.setAttribute('aria-label','Формула '+(i+1));input.placeholder='Например, x^2 + 2*x';
    function apply(){try{const expression=editableExpression(input.value,spec.parameters.map(p=>p.name));input.value=expression;input.removeAttribute('aria-invalid');error.textContent='';if(expression!==series.expression){series.expression=expression;series.name='f'+(i+1)+'(x)';drawLegend();resetView();publish()}}catch(e){input.setAttribute('aria-invalid','true');error.textContent=e.message}}
    input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();apply()}});input.addEventListener('change',apply);
    const applyButton=btn('✓',apply);applyButton.title=(globalThis.StudioI18n?.t('Применить формулу')??'Применить формулу');applyButton.setAttribute('aria-label','Применить формулу '+(i+1));applyButton.classList.add('chart-equation-action');
    const remove=btn('×',()=>{if(spec.series.length<=1)return;spec.series.splice(i,1);muted.clear();error.textContent='';refreshEditors();drawLegend();resetView();publish()});remove.title=(globalThis.StudioI18n?.t('Удалить функцию')??'Удалить функцию');remove.setAttribute('aria-label','Удалить формулу '+(i+1));remove.disabled=spec.series.length<=1;remove.classList.add('chart-equation-action');
    row.append(color,input,applyButton,remove);fields.append(row);
   });add.disabled=spec.series.length>=6;
  }
  const add=btn('+ Функция',()=>{if(spec.series.length>=6)return;spec.series.push({name:'f'+(spec.series.length+1)+'(x)',expression:'x'});muted.clear();refreshEditors();drawLegend();resetView();publish();fields.lastElementChild.querySelector('input').focus()});
  editorHeader.append(add);if(global.StudioChart3D?.render){let three=null;const button=btn((globalThis.StudioI18n?.t('3D график')??'3D график'),()=>{if(three){three.remove();three=null;button.textContent=(globalThis.StudioI18n?.t('3D график')??'3D график');return}three=global.StudioChart3D.render();card.after(three);button.textContent=(globalThis.StudioI18n?.t('Закрыть 3D')??'Закрыть 3D')});editorHeader.append(button)}refreshEditors();
 }
 drawLegend();
 function drawTable(){table.replaceChildren();if(!tableOpen){table.classList.add('hidden');return}table.classList.remove('hidden');const t=el('table',undefined,'reply-table'),thead=el('thead'),tr=el('tr');for(const v of ['X / Категория',...spec.series.map(s=>s.name)])tr.append(el('th',v));thead.append(tr);t.append(thead);const body=el('tbody');for(const row of rows.slice(0,500)){const r=el('tr');for(const v of row)r.append(el('td',v==null?'—':typeof v==='number'?fmt(v):String(v)));body.append(r)}t.append(body);table.append(t);}
 function draw(){
  plot.replaceChildren();summary.replaceChildren();const data=sample(spec,params,domain),vis=data.map((s,i)=>({s,i})).filter(o=>!muted.has(o.i));
  rows=spec.type==='scatter'?data.flatMap((s,i)=>s.map(([x,y])=>[x,...spec.series.map((_,j)=>i===j?y:null)])):(data[0]||[]).map(([x],j)=>[spec.type==='function'?x:spec.labels[j],...data.map(s=>s[j]?.[1]??null)]);
  const measured=plot.clientWidth||lastPlotWidth,w=Math.max(260,Math.min(760,Math.round(measured)));lastPlotWidth=w;
  const compact=w<430,h=compact?Math.max(230,Math.round(w*.67)):Math.round(w*.5),left=compact?(spec.yLabel?54:45):68,right=compact?14:26,top=compact?17:22,bottom=compact?(spec.xLabel?52:42):60,pw=w-left-right,ph=h-top-bottom;
  const tickFmt=n=>compact&&Number.isFinite(n)&&(Math.abs(n)>=100000||(Math.abs(n)>0&&Math.abs(n)<.001))?n.toExponential(1).replace('.',','):fmt(n);
  const svg=sv('svg',{viewBox:'0 0 '+w+' '+h,role:'img','aria-label':spec.title,xmlns:NS});lastSvg=svg;
  const theme=getComputedStyle(document.documentElement),ink=theme.getPropertyValue('--text').trim()||'#333',mutedInk=theme.getPropertyValue('--muted').trim()||ink;
  const text=(x,y,t,extra={})=>sv('text',{x,y,fill:mutedInk,'font-size':compact?11:12,'font-family':'system-ui, sans-serif',...extra},t);
  svg.append(sv('rect',{x:0,y:0,width:w,height:h,fill:'transparent'}));plot.append(svg);
  function pointTip(node,s,x,y,color){node.setAttribute('tabindex','0');node.setAttribute('aria-label',s+': '+x+' = '+fmt(y));node.addEventListener('pointerenter',()=>tip.textContent=s+' · '+x+' · '+fmt(y));node.addEventListener('focus',()=>tip.textContent=s+' · '+x+' · '+fmt(y));node.addEventListener('click',()=>tip.textContent=s+' · '+x+' · '+fmt(y));node.append(sv('title',{},s+': '+x+' — '+fmt(y)));}
  if(spec.type==='pie'){
   const vals=spec.series[0].values,total=vals.reduce((s,v,i)=>s+(muted.has(i)?0:v),0);let angle=-Math.PI/2;const cx=w/2,cy=h/2,r=Math.min(w,h)*.37;
   for(let i=0;i<vals.length;i++){if(muted.has(i)||!vals[i]||!total)continue;const a=angle,b=angle+2*Math.PI*vals[i]/total;angle=b;const color=COLORS[i%COLORS.length];let shape;
    if(vals[i]===total)shape=sv('circle',{cx,cy,r,fill:color});else{const p=t=>[cx+r*Math.cos(t),cy+r*Math.sin(t)];const s=p(a),e=p(b);shape=sv('path',{d:'M '+cx+' '+cy+' L '+s.join(' ')+' A '+r+' '+r+' 0 '+(b-a>Math.PI?1:0)+' 1 '+e.join(' ')+' Z',fill:color});}
    shape.setAttribute('class','chart-mark');svg.append(shape);pointTip(shape,spec.labels[i],fmt(vals[i]/total*100)+'%',vals[i],color);
   }
   svg.append(sv('circle',{cx,cy,r:r*.48,fill:theme.getPropertyValue('--panel').trim()||'#fff','pointer-events':'none'}),text(cx,cy-5,fmt(total),{'text-anchor':'middle','font-size':compact?20:27,'font-weight':700,fill:ink}),text(cx,cy+18,'всего',{'text-anchor':'middle'}));
  }else if(spec.type!=='table'){
   const pts=vis.flatMap(o=>o.s).filter(p=>finite(p[0])&&finite(p[1]));let xmin=spec.type==='function'?domain[0]:spec.type==='scatter'?Math.min(...pts.map(p=>p[0])):0,xmax=spec.type==='function'?domain[1]:spec.type==='scatter'?Math.max(...pts.map(p=>p[0])):Math.max(1,spec.labels.length-1);
   let ymin=pts.length?Math.min(...pts.map(p=>p[1])):0,ymax=pts.length?Math.max(...pts.map(p=>p[1])):1;
   if(['bar','histogram'].includes(spec.type)){ymin=Math.min(0,ymin);ymax=Math.max(0,ymax);xmin=-.5;xmax=spec.labels.length-.5;}
   if(!finite(xmin)||!finite(xmax)){xmin=-1;xmax=1}if(xmin===xmax){xmin-=1;xmax+=1}if(ymin===ymax){ymin-=1;ymax+=1}
   if(spec.type==='function'){[ymin,ymax]=fixedY}if(viewX&&navigation)[xmin,xmax]=viewX;
   if(viewY&&navigation)[ymin,ymax]=viewY;else{const padding=(ymax-ymin)*.06;ymin-=padding;ymax+=padding;}
   const X=x=>left+(x-xmin)/(xmax-xmin)*pw,Y=y=>top+ph-(y-ymin)/(ymax-ymin)*ph;
   const yTicks=compact?4:5,xTicks=compact?4:6;for(let i=0;i<=yTicks;i++){const y=ymin+(ymax-ymin)*i/yTicks,py=Y(y);svg.append(sv('line',{x1:left,y1:py,x2:w-right,y2:py,stroke:mutedInk,opacity:.18}),text(left-7,py+4,tickFmt(y),{'text-anchor':'end'}));}
   if(spec.type==='function'||spec.type==='scatter'){for(let i=0;i<=xTicks;i++){const x=xmin+(xmax-xmin)*i/xTicks,px=X(x);svg.append(sv('line',{x1:px,y1:top,x2:px,y2:h-bottom,stroke:mutedInk,opacity:.16}),text(px,h-bottom+18,tickFmt(x),{'text-anchor':'middle'}));}}
   else {const every=Math.max(1,Math.ceil(spec.labels.length/(compact?4:9)));for(let i=0;i<spec.labels.length;i+=every)svg.append(text(X(i),h-bottom+20,spec.labels[i].slice(0,compact?9:15),{'text-anchor':'middle'}));}
   if(ymin<=0&&ymax>=0)svg.append(sv('line',{x1:left,y1:Y(0),x2:w-right,y2:Y(0),stroke:mutedInk,opacity:.55}));if(xmin<=0&&xmax>=0&&(spec.type==='function'||spec.type==='scatter'))svg.append(sv('line',{x1:X(0),y1:top,x2:X(0),y2:h-bottom,stroke:mutedInk,opacity:.55}));
   const clipId='plot-'+crypto.randomUUID(),defs=sv('defs'),clip=sv('clipPath',{id:clipId});clip.append(sv('rect',{x:left,y:top,width:pw,height:ph}));defs.append(clip);svg.append(defs);const seriesLayer=sv('g',{'clip-path':'url(#'+clipId+')'});svg.append(seriesLayer);
   for(const [vi,o] of vis.entries()){
    const color=COLORS[o.i%COLORS.length],name=spec.series[o.i].name;
    if(['bar','histogram'].includes(spec.type)){const bw=Math.min(60,pw/Math.max(1,spec.labels.length)/Math.max(1,vis.length)*.8);for(const [x,y] of o.s){const x0=X(x)+(vi-(vis.length-1)/2)*bw-bw/2,y0=Math.min(Y(0),Y(y));const rect=sv('rect',{x:x0,y:y0,width:Math.max(1,bw-2),height:Math.max(1,Math.abs(Y(y)-Y(0))),rx:3,fill:color,class:'chart-mark'});seriesLayer.append(rect);pointTip(rect,name,spec.labels[x],y,color)}}
    else{
     if(spec.type!=='scatter'){let d='',previous=null;for(const [x,y] of o.s){if(y===null||!finite(y)){previous=null;continue}const jump=previous!==null&&Math.abs(Y(y)-Y(previous))>ph*.9;d+=(previous===null||jump?'M':'L')+X(x)+' '+Y(y)+' ';previous=y;}seriesLayer.append(sv('path',{d,fill:'none',stroke:color,'stroke-width':compact?2.5:3,...(spec.series.length>1&&DASHES[o.i%6]?{'stroke-dasharray':DASHES[o.i%6]}:{}),'stroke-linejoin':'round','stroke-linecap':'round'}));}
     const stride=1;for(let i=0;spec.type!=='function'&&i<o.s.length;i+=stride){const [x,y]=o.s[i];if(!finite(y))continue;const circle=sv('circle',{cx:X(x),cy:Y(y),r:spec.type==='function'?4:5,fill:color,opacity:spec.type==='function'?.55:.95,class:'chart-mark'});seriesLayer.append(circle);pointTip(circle,name,spec.type==='line'?spec.labels[x]:fmt(x),y,color)}
    }
   }
   if(navigation){
    const overlay=sv('g',{'pointer-events':'none','clip-path':'url(#'+clipId+')'}),features=sv('g',{'clip-path':'url(#'+clipId+')'});svg.append(features,overlay);
    const marks=[];
    if(spec.type==='function'){
     const evals=vis.map(o=>({i:o.i,name:spec.series[o.i].name,f:compile(spec.series[o.i].expression,spec.parameters.map(p=>p.name))})),evalAt=(o,x)=>o.f({...params,x});
     const register=(x,y,label,color,kind)=>{if(!finite(x)||!finite(y)||y<ymin||y>ymax||marks.length>=96)return;const existing=marks.find(m=>Math.abs(X(m.x)-X(x))<3&&Math.abs(Y(m.y)-Y(y))<3);if(existing){if(!existing.label.includes(label))existing.label+=' · '+label;if(kind==='intersection')existing.kind='intersection';return}marks.push({x,y,label,color,kind})};
     for(const a of evals){for(const x of numericalRoots(x=>evalAt(a,x),[xmin,xmax],24))register(x,0,'Корень '+a.name,COLORS[a.i%COLORS.length],'root');}
     for(let i=0;i<evals.length;i++)for(let j=i+1;j<evals.length;j++){const a=evals[i],b=evals[j];for(const x of numericalRoots(x=>{const p=evalAt(a,x),q=evalAt(b,x);return p===null||q===null?null:p-q},[xmin,xmax],16)){const y=evalAt(a,x);if(finite(y))register(x,y,'Пересечение '+a.name+' и '+b.name,ink,'intersection')}}
     for(const mark of marks){const dot=sv('circle',{cx:X(mark.x),cy:Y(mark.y),r:5,fill:mark.color,stroke:theme.getPropertyValue('--panel').trim()||'#fff','stroke-width':1.8,class:'chart-feature chart-'+mark.kind,tabindex:0,'data-x':mark.x,'data-y':mark.y,'aria-label':mark.label+' · x ≈ '+fmt(mark.x)+' · y ≈ '+fmt(mark.y)});dot.append(sv('title',{},mark.label+' · x ≈ '+fmt(mark.x)+' · y ≈ '+fmt(mark.y)));dot.addEventListener('focus',()=>tip.textContent=mark.label+' · x ≈ '+fmt(mark.x)+' · y ≈ '+fmt(mark.y));features.append(dot)}
     geometry={w,h,left,top,pw,ph,xmin,xmax,ymin,ymax,hover:(px,py)=>{
      overlay.replaceChildren();if(px<left||px>left+pw||py<top||py>top+ph){tip.textContent='Наведите на линию, чтобы узнать координаты';return}
      let pick=null;for(const m of marks){const distance=Math.hypot(px-X(m.x),py-Y(m.y));if(distance<15&&(!pick||distance<pick.distance))pick={...m,distance,exact:true}}
      if(!pick){const x=xmin+(px-left)/pw*(xmax-xmin);for(const a of evals){const y=evalAt(a,x);if(!finite(y)||y<ymin||y>ymax)continue;const distance=Math.abs(py-Y(y));if(distance<30&&(!pick||distance<pick.distance))pick={x,y,distance,label:a.name,color:COLORS[a.i%COLORS.length]}}}
      if(!pick){tip.textContent='X: '+fmt(xmin+(px-left)/pw*(xmax-xmin))+' · Y: '+fmt(ymax-(py-top)/ph*(ymax-ymin));return}
      overlay.append(sv('line',{x1:X(pick.x),x2:X(pick.x),y1:top,y2:top+ph,stroke:mutedInk,'stroke-dasharray':'4 5',opacity:.65}),sv('line',{x1:left,x2:left+pw,y1:Y(pick.y),y2:Y(pick.y),stroke:mutedInk,'stroke-dasharray':'4 5',opacity:.65}),sv('circle',{cx:X(pick.x),cy:Y(pick.y),r:7,fill:'none',stroke:pick.color,'stroke-width':2}));
      tip.textContent=pick.label+' · x '+(pick.exact?'≈ ':'= ')+fmt(pick.x)+' · y '+(pick.exact?'≈ ':'= ')+fmt(pick.y);
     },leave:()=>{overlay.replaceChildren();tip.textContent='Колесо или щипок — масштаб · перетаскивание — перемещение · наведите на линию'}};
    }else geometry={w,h,left,top,pw,ph,xmin,xmax,ymin,ymax,hover:(px,py)=>{let nearest=null;for(const o of vis)for(const [x,y] of o.s){const distance=Math.hypot(px-X(x),py-Y(y));if(distance<18&&(!nearest||distance<nearest.distance))nearest={x,y,distance,o}}overlay.replaceChildren();if(!nearest)return;const {x,y,o}=nearest;overlay.append(sv('circle',{cx:X(x),cy:Y(y),r:8,fill:'none',stroke:COLORS[o.i%COLORS.length],'stroke-width':2}));tip.textContent=spec.series[o.i].name+' · x = '+fmt(x)+' · y = '+fmt(y)},leave:()=>overlay.replaceChildren()};
   }
   if(spec.xLabel)svg.append(text(left+pw/2,h-10,spec.xLabel,{'text-anchor':'middle'}));if(spec.yLabel)svg.append(text(15,top+ph/2,spec.yLabel,{transform:'rotate(-90 15 '+(top+ph/2)+')','text-anchor':'middle'}));
  }
  if(spec.type==='table')plot.classList.add('hidden');else plot.classList.remove('hidden');
  for(const o of vis){const s=stats(o.s.map(p=>p[1]));if(!s)continue;const tile=el('div',undefined,'chart-stat');tile.append(el('span',spec.series[o.i].name),el('strong',fmt(s.mean)),el('small','Среднее · min '+fmt(s.min)+' · max '+fmt(s.max)+' · медиана '+fmt(s.median)));summary.append(tile)}
  drawTable();
 }
 tools.append(btn((globalThis.StudioI18n?.t('Таблица')??'Таблица'),()=>{tableOpen=!tableOpen;drawTable()}),btn('SVG',()=>{if(lastSvg&&spec.type!=='table')download('studio-chart.svg',new XMLSerializer().serializeToString(lastSvg),'image/svg+xml')}),btn('CSV',()=>{const esc=v=>{let s=String(v??'');if(typeof v==='string'&&/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};download('studio-data.csv',[['X',...spec.series.map(s=>s.name)],...rows].map(r=>r.map(esc).join(',')).join('\r\n'),'text/csv;charset=utf-8')}),btn('JSON',()=>{const saved={...spec,parameters:spec.parameters.map(p=>({...p,value:params[p.name]})),...(domain?{domain}: {})};download('studio-chart.json',JSON.stringify(saved,null,2),'application/json')}));
 if(typeof options.saveToProject==='function'){const project=btn((globalThis.StudioI18n?.t('В проект')??'В проект'),async()=>{project.disabled=true;try{await options.saveToProject({...spec,parameters:spec.parameters.map(p=>({...p,value:params[p.name]})),...(domain?{domain}:{})});project.textContent=(globalThis.StudioI18n?.t('Сохранено')??'Сохранено')}catch(e){tip.textContent=e.message;project.disabled=false}});tools.append(project)}
 draw();
 // The SVG uses logical pixels close to the visible plot width. Redraw only on
 // meaningful width change (not height), so mobile tick labels stay legible.
 if(typeof ResizeObserver==='function'&&spec.type!=='table')requestAnimationFrame(()=>{if(!card.isConnected)return;const observer=new ResizeObserver(()=>{if(!card.isConnected){observer.disconnect();return}const w=plot.clientWidth;if(w>0&&Math.abs(Math.max(260,Math.min(760,Math.round(w)))-lastPlotWidth)>=3)draw()});observer.observe(plot)});
 return card;
}
function cards(raw){
 if(!raw||!Array.isArray(raw.cards)||!raw.cards.length||raw.cards.length>40)throw Error('Нужны 1–40 учебных карточек');
 const deck=raw.cards.map(c=>({q:clean(c?.question,600),a:clean(c?.answer,1200)}));if(deck.some(c=>!c.q||!c.a))throw Error('Каждой карточке нужны вопрос и ответ');
 const panel=el('section',undefined,'studio-chart study-deck'),title=el('h3',clean(raw.title)||'Учебные карточки'),counter=el('span',undefined,'chart-kicker'),box=el('div',undefined,'study-face'),actions=el('div',undefined,'chart-tools'),known=new Set();let i=0,revealed=false;
 const reveal=btn((globalThis.StudioI18n?.t('Показать ответ')??'Показать ответ'),()=>{revealed=!revealed;draw()}),prev=btn((globalThis.StudioI18n?.t('Назад')??'Назад'),()=>{i=(i+deck.length-1)%deck.length;revealed=false;draw()}),next=btn((globalThis.StudioI18n?.t('Дальше')??'Дальше'),()=>{i=(i+1)%deck.length;revealed=false;draw()}),remember=btn((globalThis.StudioI18n?.t('Знаю')??'Знаю'),()=>{known.add(i);i=(i+1)%deck.length;revealed=false;draw()});
 function draw(){counter.textContent=(i+1)+' / '+deck.length+' · знаю '+known.size;box.replaceChildren(el('span',revealed?'ОТВЕТ':'ВОПРОС','chart-kicker'),el('p',revealed?deck[i].a:deck[i].q));reveal.textContent=revealed?'Скрыть ответ':(globalThis.StudioI18n?.t('Показать ответ')??'Показать ответ');}actions.append(prev,reveal,remember,next);panel.append(counter,title,box,actions);draw();return panel;
}
function lineDiff(before,after){
 if(typeof before!=='string'||typeof after!=='string'||before.length+after.length>100000)throw Error('Сравнение до 100 000 символов');
 const a=before.replace(/\r\n/g,'\n').split('\n'),b=after.replace(/\r\n/g,'\n').split('\n');
 if(a.length>350||b.length>350)throw Error('Сравнение до 350 строк на версию. Разбейте большой файл на части.');
 const cols=b.length+1,dp=new Uint16Array((a.length+1)*cols);
 for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)dp[i*cols+j]=a[i]===b[j]?1+dp[(i+1)*cols+j+1]:Math.max(dp[(i+1)*cols+j],dp[i*cols+j+1]);
 let i=0,j=0;const rows=[];
 while(i<a.length||j<b.length){if(i<a.length&&j<b.length&&a[i]===b[j]){rows.push({kind:'same',old:++i,new:++j,text:a[i-1]});}
 else if(i<a.length&&(j===b.length||dp[(i+1)*cols+j]>=dp[i*cols+j+1]))rows.push({kind:'remove',old:++i,text:a[i-1]});
 else rows.push({kind:'add',new:++j,text:b[j-1]});}
 return rows;
}
function diff(raw){
 const rows=lineDiff(raw?.before,raw?.after),panel=el('section',undefined,'studio-chart diff-artifact'),title=el('h3',clean(raw.title)||'Сравнение версий'),summary=el('p',rows.filter(r=>r.kind==='add').length+' добавлено · '+rows.filter(r=>r.kind==='remove').length+' удалено','chart-kicker'),toolbar=el('div',undefined,'chart-tools'),list=el('div',undefined,'diff-lines'),toggle=el('label',undefined,'chart-auto'),only=el('input');only.type='checkbox';toggle.append(only,el('span',(globalThis.StudioI18n?.t('Только изменения')??'Только изменения')));
 const draw=()=>{list.replaceChildren();for(const r of rows){if(only.checked&&r.kind==='same')continue;const line=el('div',undefined,'diff-line diff-'+r.kind);line.append(el('span',String(r.old||'')),el('span',String(r.new||'')),el('span',r.kind==='add'?'+':r.kind==='remove'?'-':' '),el('code',r.text));list.append(line)};};
 only.onchange=draw;toolbar.append(toggle,btn('Копировать новую',async()=>{try{await navigator.clipboard.writeText(raw.after)}catch{download('review-new.txt',raw.after,'text/plain')}}),btn('Скачать новую',()=>download('review-new.txt',raw.after,'text/plain;charset=utf-8')));panel.append(el('span',(globalThis.StudioI18n?.t('Изменения')??'Изменения'),'chart-kicker'),title,summary,toolbar,list);draw();return panel;
}
function checklist(raw){
 if(!raw||!Array.isArray(raw.items)||!raw.items.length||raw.items.length>50)throw Error('Нужны 1–50 пунктов');
 const items=raw.items.map(x=>clean(typeof x==='string'?x:x?.text,400));if(items.some(x=>!x))throw Error('Пустой пункт');
 const panel=el('section',undefined,'studio-chart checklist-artifact'),title=el('h3',clean(raw.title)||'План'),counter=el('span',undefined,'chart-kicker'),progress=el('progress'),list=el('div',undefined,'checklist-list'),tools=el('div',undefined,'chart-tools');
 let hash=2166136261;for(const c of JSON.stringify([raw.title,items]))hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;const key='studioChecklist:'+hash;
 let checked=new Set();try{const data=JSON.parse(sessionStorage.getItem(key)||'[]');if(Array.isArray(data))checked=new Set(data.filter(x=>Number.isInteger(x)&&x>=0&&x<items.length))}catch{}
 function refresh(){progress.max=items.length;progress.value=checked.size;counter.textContent=checked.size+' / '+items.length+' выполнено';try{sessionStorage.setItem(key,JSON.stringify([...checked]))}catch{}}
 items.forEach((value,i)=>{const label=el('label',undefined,'checklist-row'),check=el('input');check.type='checkbox';check.checked=checked.has(i);label.append(check,el('span',value));label.classList.toggle('checked',check.checked);check.onchange=()=>{if(check.checked)checked.add(i);else checked.delete(i);label.classList.toggle('checked',check.checked);refresh()};list.append(label)});
 tools.append(btn((globalThis.StudioI18n?.t('Скачать Markdown')??'Скачать Markdown'),()=>download('plan.md','# '+title.textContent+'\n\n'+items.map((v,i)=>'- ['+(checked.has(i)?'x':' ')+'] '+v).join('\n'),'text/markdown;charset=utf-8')));
 panel.append(counter,title,progress,list,tools);refresh();return panel;
}

function page(target,options={}){
 const shell=el('section',undefined,'chart-studio'),intro=el('div',undefined,'card chart-intro'),left=el('div'),right=el('div',undefined,'chart-studio-actions');left.append(el('span',(globalThis.StudioI18n?.t('Графики и таблицы')??'Графики и таблицы'),'chart-kicker'),el('h2',(globalThis.StudioI18n?.t('Проверь идею на графике')??'Проверь идею на графике')),el('p','Локальные формулы, данные и интерактивные модели. Нейросеть не нужна, пока ты не просишь её о помощи.'));intro.append(left,right);if(typeof options.openChat==='function')right.append(btn((globalThis.StudioI18n?.t('Визуализация в чате')??'Визуализация в чате'),options.openChat));shell.append(intro);const editor=el('section',undefined,'card chart-editor'),result=el('div',undefined,'chart-result'),err=el('p',undefined,'error'),input=el('textarea');input.rows=10;input.setAttribute('aria-label','Описание графика JSON или таблица CSV');const tabs=el('div',undefined,'chart-tools'),type=el('select');for(const t of ['bar','line','pie','histogram','table']){const o=el('option',({bar:'Столбцы',line:'Линии',pie:'Круг',histogram:'Частоты',table:'Таблица'})[t]);o.value=t;type.append(o)}const file=el('input');file.type='file';file.accept='.csv,.tsv,.json,.txt';file.setAttribute('aria-label',(globalThis.StudioI18n?.t('Загрузить таблицу или описание')??'Загрузить таблицу или описание'));let currentSpec;
 const defaults={type:'function',title:'Как меняется парабола',xLabel:'x',yLabel:'f(x)',domain:[-5,5],parameters:[{name:'a',min:-3,max:3,step:.1,value:1},{name:'b',min:-5,max:5,step:.1,value:0},{name:'c',min:-5,max:5,step:.1,value:-2}],series:[{name:'ax² + bx + c',expression:'a*x^2+b*x+c'}]};
 function show(raw){try{currentSpec=validate(raw);const chart=render(currentSpec);result.replaceChildren(chart);err.textContent='';}catch(e){err.textContent=e.message;}}
 function parse(){try{const text=input.value.trim();if(text.startsWith('{')){const data=JSON.parse(text);if(data.type==='diff'){result.replaceChildren(diff(data));err.textContent=''}else if(data.type==='checklist'){result.replaceChildren(checklist(data));err.textContent=''}else if(data.cards){result.replaceChildren(cards(data));err.textContent=''}else show(data);}else{const s=parseCSV(text);if(type.value==='pie')s.series=s.series.slice(0,1);s.type=type.value;show(s);}}catch(e){err.textContent=e.message}}
 const easy=el('div',undefined,'chart-easy'),formula=el('input'),xmin=el('input'),xmax=el('input');formula.value='a*x^2+b*x+c';formula.setAttribute('aria-label',(globalThis.StudioI18n?.t('Формула y')??'Формула y'));xmin.type=xmax.type='number';xmin.value='-5';xmax.value='5';xmin.setAttribute('aria-label',(globalThis.StudioI18n?.t('Начало X')??'Начало X'));xmax.setAttribute('aria-label',(globalThis.StudioI18n?.t('Конец X')??'Конец X'));easy.append(el('span','y ='),formula,xmin,xmax,btn((globalThis.StudioI18n?.t('Построить')??'Построить'),()=>{try{const expression=formula.value.trim(),domain=[Number(xmin.value),Number(xmax.value)],known=new Set(['x','pi','e',...Object.keys(funcs)]),names=[...new Set((expression.match(/[A-Za-z][A-Za-z0-9_]*/g)||[]).filter(n=>!known.has(n)))],parameters=names.map(name=>({name,min:-5,max:5,step:.1,value:['a','k','m'].includes(name)?1:0})),spec=validate({type:'function',title:'y = '+expression,domain,series:[{name:'f(x)',expression}],parameters});input.value=JSON.stringify(spec,null,2);show(spec)}catch(e){err.textContent=e.message}}));
 const template=()=>{formula.value=defaults.series[0].expression;xmin.value='-5';xmax.value='5';input.value=JSON.stringify(defaults,null,2);show(defaults)};
 const dataset=()=>{input.value='Месяц;План;Факт\nЯнв;12;10\nФев;15;17\nМар;18;16\nАпр;20;22';type.value='bar';parse()};
 const study=()=>{const d={title:'Пример карточек',cards:[{question:'Что такое функция?',answer:'Правило, которое каждому допустимому x сопоставляет одно y.'},{question:'Когда применить медиану?',answer:'Когда есть выбросы и нужен устойчивый показатель центра.'}]};result.replaceChildren(cards(d));err.textContent=''};
 right.append(btn((globalThis.StudioI18n?.t('Функция')??'Функция'),template),btn((globalThis.StudioI18n?.t('Данные CSV')??'Данные CSV'),dataset),btn((globalThis.StudioI18n?.t('Карточки')??'Карточки'),study),btn((globalThis.StudioI18n?.t('Сравнить код')??'Сравнить код'),()=>{input.value=JSON.stringify({type:'diff',title:'Пример проверки кода',before:'function add(a,b) {\n  return a-b;\n}',after:'function add(a,b) {\n  return a+b;\n}'},null,2);parse()}),btn((globalThis.StudioI18n?.t('План')??'План'),()=>{input.value=JSON.stringify({type:'checklist',title:'План работы',items:['Разобрать задачу','Проверить данные','Построить результат','Перепроверить']},null,2);parse()}));tabs.append(type,btn((globalThis.StudioI18n?.t('Построить')??'Построить'),parse),file);file.onchange=async()=>{const f=file.files[0];if(!f)return;if(f.size>150000){err.textContent=(globalThis.StudioI18n?.t('Файл больше 150 КБ')??'Файл больше 150 КБ');return}input.value=await f.text();parse()};type.onchange=()=>{if(!input.value.trim().startsWith('{'))parse()};editor.append(el('h3',(globalThis.StudioI18n?.t('Данные или формула')??'Данные или формула')),el('p','JSON для функций и точек, CSV/TSV для числовых рядов. Формулы: x, параметры, + − * / ^, sin, cos, tan, sqrt, abs, exp, ln.'),easy,input,tabs,err);shell.append(editor,result);target.append(shell);template();
}
const api={compile,validate,sample,stats,parseCSV,render,cards,lineDiff,diff,checklist,page,numericalRoots,editableExpression};if(typeof module!=='undefined'&&module.exports)module.exports=api;else global.StudioCharts=api;
})(typeof window==='undefined'?globalThis:window);

/* Native MathML renderer. Model text is tokenized into bounded DOM nodes, never HTML. */
(function(global){
'use strict';
const NS='http://www.w3.org/1998/Math/MathML';
const symbols=Object.freeze({
 alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',varepsilon:'ϵ',zeta:'ζ',eta:'η',theta:'θ',vartheta:'ϑ',iota:'ι',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',omicron:'ο',pi:'π',varpi:'ϖ',rho:'ρ',varrho:'ϱ',sigma:'σ',varsigma:'ς',tau:'τ',upsilon:'υ',phi:'φ',varphi:'ϕ',chi:'χ',psi:'ψ',omega:'ω',Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Xi:'Ξ',Pi:'Π',Sigma:'Σ',Upsilon:'Υ',Phi:'Φ',Psi:'Ψ',Omega:'Ω',
 times:'×',cdot:'·',div:'÷',pm:'±',mp:'∓',le:'≤',leq:'≤',ge:'≥',geq:'≥',ne:'≠',neq:'≠',approx:'≈',equiv:'≡',sim:'∼',simeq:'≃',to:'→',rightarrow:'→',leftarrow:'←',Rightarrow:'⇒',Leftarrow:'⇐',leftrightarrow:'↔',in:'∈',notin:'∉',subset:'⊂',subseteq:'⊆',supset:'⊃',supseteq:'⊇',cup:'∪',cap:'∩',setminus:'∖',emptyset:'∅',varnothing:'∅',infty:'∞',partial:'∂',nabla:'∇',sum:'∑',prod:'∏',int:'∫',iint:'∬',oint:'∮',forall:'∀',exists:'∃',land:'∧',lor:'∨',neg:'¬',perp:'⟂',parallel:'∥',angle:'∠',degree:'°',circ:'∘',dots:'…',ldots:'…',cdots:'⋯',vdots:'⋮',ddots:'⋱',langle:'⟨',rangle:'⟩',lvert:'|',rvert:'|',lVert:'‖',rVert:'‖',vert:'|',Vert:'‖',backslash:'∖',lt:'<',gt:'>',leqslant:'⩽',geqslant:'⩾',nleq:'≰',ngeq:'≱',ni:'∋',notni:'∌',propto:'∝',cong:'≅',asymp:'≍',mapsto:'↦',longrightarrow:'⟶',longleftarrow:'⟵',longleftrightarrow:'⟷',Longrightarrow:'⟹',Longleftarrow:'⟸',Leftrightarrow:'⇔',Longleftrightarrow:'⟺',implies:'⇒',iff:'⇔',therefore:'∴',because:'∵',uparrow:'↑',downarrow:'↓',aleph:'ℵ',hbar:'ℏ',ell:'ℓ',Re:'ℜ',Im:'ℑ',otimes:'⊗',oplus:'⊕',bullet:'•',star:'⋆'
});
const funcs=new Set(['sin','cos','tan','cot','sec','csc','arcsin','arccos','arctan','sinh','cosh','tanh','log','ln','exp','lim','min','max','inf','sup','det','gcd','mod']);
const greek=/^[\u0370-\u03ff]$/;
function node(tag,text){const n=document.createElementNS(NS,tag);if(text!==undefined)n.textContent=String(text);return n}
function wrap(tag,...children){const n=node(tag);n.append(...children);return n}
function parser(input){
 if(typeof input!=='string'||input.length>4000)throw Error('Формула слишком длинная');let i=0,steps=0,depth=0;
 function limit(){if(++steps>2500||depth>32)throw Error('Формула слишком сложная')}
 function spaces(){while(i<input.length&&/\s/.test(input[i]))i++}
 function command(){i++;const m=input.slice(i).match(/^[A-Za-z]+/);if(m){i+=m[0].length;return m[0]}return input[i++]||''}
 function rawGroup(){
  spaces();if(input[i]!=='{')throw Error('Ожидается группа');let start=++i,n=1;
  while(i<input.length&&n){if(input[i]==='\\'&&['{','}'].includes(input[i+1])){i+=2;continue}if(input[i]==='{')n++;else if(input[i]==='}')n--;i++}
  if(n)throw Error('Незакрытые скобки');return input.slice(start,i-1)
 }
 function arg(){spaces();if(input[i]==='{'){i++;depth++;const r=sequence('}');depth--;if(input[i++]!=='}')throw Error('Незакрытая группа');return r}
  if(i>=input.length)throw Error('Нет аргумента');if(/[\d]/.test(input[i]))return node('mn',input[i++]);return atom()
 }
 function delimiter(){spaces();if(i>=input.length)throw Error('Нет разделителя');if(input[i]==='.') {i++;return node('mspace')}if(input[i]==='\\'){const k=command(),m=symbols[k]||k;if(m.length>2)throw Error('Разделитель');const n=node('mo',m);n.setAttribute('stretchy','true');return n}const n=node('mo',input[i++]);n.setAttribute('stretchy','true');return n}
 function matrix(env){const end='\\end{'+env+'}',at=input.indexOf(end,i);if(at<0)throw Error('Незакрытая матрица');const body=input.slice(i,at);i=at+end.length;
  const rows=body.split(/\\\\(?:\[[^\]]{0,30}\])?/).filter(x=>x.trim());if(!rows.length||rows.length>12)throw Error('Размер матрицы');
  const table=node('mtable');for(const line of rows){const cells=line.split('&');if(cells.length>12)throw Error('Размер матрицы');table.append(wrap('mtr',...cells.map(c=>wrap('mtd',parser(c.trim())))))}
  const delims={pmatrix:['(',')'],bmatrix:['[',']'],Bmatrix:['{','}'],vmatrix:['|','|'],Vmatrix:['‖','‖'],cases:['{',''],matrix:['',''],aligned:['',''],array:['','']}[env];if(!delims)throw Error('Неизвестная среда');
  const row=node('mrow');for(const [k,d] of delims.entries()){if(k===1)row.append(table);if(d){const m=node('mo',d);m.setAttribute('stretchy','true');row.append(m)}}return row
 }
 function atom(){limit();spaces();if(i>=input.length)return node('mrow');const ch=input[i];
  if(ch==='{')return arg();
  if(ch==='\\'){
   const k=command();
   if(['frac','dfrac','tfrac','cfrac'].includes(k))return wrap('mfrac',arg(),arg());
   if(k==='sqrt'){spaces();if(input[i]==='['){i++;depth++;const idx=sequence(']');depth--;if(input[i++]!==']')throw Error('Незакрытый индекс');return wrap('mroot',arg(),idx)}return wrap('msqrt',arg())}
   if(['left','right','big','Big','bigg','Bigg','bigl','bigr','Bigl','Bigr'].includes(k))return delimiter();
   if(['text','textrm','mbox','operatorname'].includes(k)){const v=rawGroup().replace(/\\([{}%$#&_])/g,'$1');const n=node(k==='operatorname'?'mi':'mtext',v);if(k==='operatorname')n.setAttribute('mathvariant','normal');return n}
   if(['mathrm','mathbf','mathit','mathbb','mathcal','mathsf','mathtt','boldsymbol'].includes(k)){const n=arg();n.setAttribute('mathvariant',({mathrm:'normal',mathbf:'bold',mathit:'italic',mathbb:'double-struck',mathcal:'script',mathsf:'sans-serif',mathtt:'monospace',boldsymbol:'bold-italic'})[k]);return n}
   if(['overline','bar','hat','widehat','vec','tilde','widetilde','dot','ddot','underline'].includes(k)){const accent=({overline:'¯',bar:'¯',hat:'^',widehat:'^',vec:'→',tilde:'~',widetilde:'~',dot:'˙',ddot:'¨',underline:'_'})[k];const n=wrap(k==='underline'?'munder':'mover',arg(),node('mo',accent));n.setAttribute(k==='underline'?'accentunder':'accent','true');return n}
   if(k==='binom'){const frac=wrap('mfrac',arg(),arg());frac.setAttribute('linethickness','0');return wrap('mrow',node('mo','('),frac,node('mo',')'))}
   if(k==='begin')return matrix(rawGroup());
   if(['displaystyle','textstyle','scriptstyle','scriptscriptstyle','limits','nolimits'].includes(k))return node('mrow');
   if([',',';',':','!',' ','quad','qquad'].includes(k)){const n=node('mspace');n.setAttribute('width',k==='qquad'?'2em':k==='quad'?'1em':k==='!'?'0em':'.2em');return n}
   if(funcs.has(k)){const n=node('mi',k);n.setAttribute('mathvariant','normal');return n}
   if(Object.prototype.hasOwnProperty.call(symbols,k)){const value=symbols[k];return node(greek.test(value)?'mi':'mo',value)}
   if(['{','}','%','$','#','&','_','|','\\'].includes(k))return node('mo',k);
   return node('mtext','\\'+k)
  }
  const number=input.slice(i).match(/^(?:\d+(?:[.,]\d+)?|\.\d+)/);if(number){i+=number[0].length;return node('mn',number[0])}
  i++;if(/[\p{L}]/u.test(ch))return node('mi',ch);
  if('+-=<>±×÷·−*/()[]|:;,.!∑∫∞√∂∈≤≥≠≈→'.includes(ch))return node('mo',ch==='-'?'−':ch);
  return node('mtext',ch)
 }
 function sequence(end){const row=node('mrow');while(i<input.length){spaces();if(i>=input.length||end&&input[i]===end)break;const start=i;let base=atom();if(i===start){i++;continue}
   spaces();let sub=null,sup=null;while(input[i]==='_'||input[i]==='^'){const op=input[i++],value=arg();if(op==='_')sub=value;else sup=value;spaces()}
   if(sub&&sup)base=wrap('msubsup',base,sub,sup);else if(sub)base=wrap('msub',base,sub);else if(sup)base=wrap('msup',base,sup);row.append(base);
  }return row}
 return sequence(null)
}
function readable(input){return String(input).replace(/\\(?:left|right|displaystyle|textstyle)\b/g,'').replace(/\\(?:dfrac|tfrac|frac)\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g,'($1)/($2)').replace(/\\sqrt\{([^{}]*)\}/g,'√($1)').replace(/\\([A-Za-z]+)/g,(all,k)=>symbols[k]||k).replace(/[{}]/g,'').slice(0,4000)}
function render(input,display=false){
 const host=document.createElement(display?'div':'span');host.className='studio-math '+(display?'studio-math-display':'studio-math-inline');const raw=String(input).trim();
 try{if(typeof global.MathMLElement==='undefined')throw Error('MathML unavailable');const math=node('math');math.setAttribute('display',display?'block':'inline');math.append(parser(raw));host.append(math)}catch{host.classList.add('studio-math-fallback');host.textContent=readable(raw)}
 return host
}
const structuredCommands=new Set(['frac','dfrac','tfrac','cfrac','sqrt','left','right','big','Big','bigg','Bigg','bigl','bigr','Bigl','Bigr','displaystyle','textstyle','scriptstyle','scriptscriptstyle','limits','nolimits','text','textrm','mbox','mathrm','mathbf','mathit','mathbb','mathcal','mathsf','mathtt','boldsymbol','operatorname','overline','underline','hat','widehat','bar','vec','tilde','widetilde','dot','ddot','binom','begin','quad','qquad']);
const isCommand=name=>typeof name==='string'&&(Object.prototype.hasOwnProperty.call(symbols,name)||funcs.has(name)||structuredCommands.has(name));
if(typeof document!=='undefined')global.StudioMath=Object.freeze({render,toPlain:readable,isCommand});
})(typeof globalThis!=='undefined'?globalThis:this);

/* BEGIN STUDIO 3D */
/* Offline 3D analytic surfaces: bounded formula grammar, no code evaluation, no network. */
(function(global){
'use strict';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),finite=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e12,clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const functions=Object.freeze({sin:Math.sin,cos:Math.cos,tan:Math.tan,sqrt:Math.sqrt,abs:Math.abs,exp:Math.exp,ln:Math.log,log:Math.log,log10:Math.log10,asin:Math.asin,acos:Math.acos,atan:Math.atan,sinh:Math.sinh,cosh:Math.cosh,tanh:Math.tanh,floor:Math.floor,ceil:Math.ceil});
const aliases=new Set(['surface3d','surface','3d','function3d']);
function isSpec(v){return !!v&&typeof v==='object'&&aliases.has(v.type)}
function compile(raw,allowed=[]){
 if(typeof raw!=='string'||raw.length>240||!raw.trim())throw Error('Введите формулу до 240 символов.');
 const source=raw.trim().replace(/^z\s*=\s*/i,'').replace(/−/g,'-').replace(/×/g,'*').replace(/÷/g,'/').replace(/π/g,'pi').replace(/²/g,'^2').replace(/³/g,'^3').replace(/\s+/g,'');
 const tokens=source.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z][A-Za-z0-9_]*|[+\-*/^()]/g)||[];
 if(tokens.join('')!==source||tokens.length>180)throw Error('Недопустимые символы в формуле.');
 const vars=new Set(['x','y',...allowed]);let i=0,depth=0;
 const nested=fn=>{if(++depth>36)throw Error('Формула слишком сложная.');try{return fn()}finally{depth--}};
 function atom(){return nested(()=>{
  const t=tokens[i++];if(t==='('){const a=add();if(tokens[i++]!==')')throw Error('Закройте скобку.');return a}
  if(/^(?:\d|\.\d)/.test(t||'')){const a=Number(t);if(!finite(a))throw Error('Число вне допустимого диапазона.');return ()=>a}
  if(t==='pi'||t==='e'){const a=t==='pi'?Math.PI:Math.E;return ()=>a}
  if(own(functions,t)){if(tokens[i++]!=='(')throw Error('После функции нужны скобки.');const a=add(),fn=functions[t];if(tokens[i++]!==')')throw Error('Закройте скобку.');return c=>fn(a(c))}
  if(vars.has(t))return c=>c[t];throw Error('Неизвестный символ: '+(t||'конец формулы'));
 })}
 function power(){const a=atom();if(tokens[i]!=='^')return a;i++;const b=nested(unary);return c=>Math.pow(a(c),b(c))}
 function unary(){if(tokens[i]==='+'||tokens[i]==='-'){const sign=tokens[i++]==='-'?-1:1,child=nested(unary);return c=>sign*child(c)}return power()}
 function mul(){let a=unary();while(tokens[i]==='*'||tokens[i]==='/'){const op=tokens[i++],l=a,r=unary();a=op==='*'?c=>l(c)*r(c):c=>l(c)/r(c)}return a}
 function add(){let a=mul();while(tokens[i]==='+'||tokens[i]==='-'){const op=tokens[i++],l=a,r=mul();a=op==='+'?c=>l(c)+r(c):c=>l(c)-r(c)}return a}
 const f=add();if(i!==tokens.length)throw Error('Лишние символы в формуле. Используйте * для умножения.');
 return ctx=>{const v=f(ctx);return finite(v)?v:null}
}
function domain(d){if(!Array.isArray(d)||d.length!==2||!d.every(finite)||d[0]>=d[1]||d[1]-d[0]<1e-8||d[1]-d[0]>1e6)throw Error('Диапазон должен быть возрастающим, шириной от 0,00000001 до 1 000 000.');return d.slice()}
function validate(raw={type:'surface3d',expression:'sin(x)*cos(y)',xDomain:[-5,5],yDomain:[-5,5]}){
 if(!isSpec(raw)||Array.isArray(raw))throw Error('Нужен объект surface3d.');
 const parameters=[],names=[];
 if(raw.parameters!==undefined&&(!Array.isArray(raw.parameters)||raw.parameters.length>5))throw Error('Допустимо до 5 параметров.');
 for(const p of raw.parameters||[]){
  if(!p||typeof p.name!=='string'||!/^[A-Za-z][A-Za-z0-9_]{0,11}$/.test(p.name)||['x','y','z','e','pi'].includes(p.name)||own(functions,p.name)||names.includes(p.name))throw Error('Некорректное имя параметра.');
  const {min,max,value}=p,step=p.step??(max-min)/100;
  if(![min,max,value,step].every(finite)||min>=max||max-min>1e6||value<min||value>max||step<=0||step>max-min)throw Error('Некорректный диапазон параметра.');
  names.push(p.name);parameters.push({name:p.name,min,max,value,step});
 }
 const expression=String(raw.expression??raw.series?.[0]?.expression??'').trim();compile(expression,names);
 const clean=s=>typeof s==='string'?s.trim().slice(0,120):'';
 return {type:'surface3d',title:clean(raw.title)||'Поверхность z = f(x, y)',expression,xDomain:domain(raw.xDomain??raw.domainX??[-5,5]),yDomain:domain(raw.yDomain??raw.domainY??[-5,5]),parameters}
}
function sample(spec,resolution=35){
 const n=clamp(Math.round(Number(resolution)||35),10,42),calc=compile(spec.expression,spec.parameters.map(p=>p.name)),context=Object.create(null);
 for(const p of spec.parameters)context[p.name]=p.value;
 const values=[],grid=[];
 for(let iy=0;iy<=n;iy++){
  const y=spec.yDomain[0]+(spec.yDomain[1]-spec.yDomain[0])*iy/n,row=[];
  for(let ix=0;ix<=n;ix++){const x=spec.xDomain[0]+(spec.xDomain[1]-spec.xDomain[0])*ix/n;context.x=x;context.y=y;const z=calc(context);row.push({x,y,z,ix,iy});if(z!==null)values.push(z)}
  grid.push(row);
 }
 values.sort((a,b)=>a-b);
 let min=values[0]??-1,max=values.at(-1)??1;
 if(values.length>50){const lo=values[Math.floor((values.length-1)*.025)],hi=values[Math.ceil((values.length-1)*.975)];const span=Math.max(1e-12,hi-lo);if(max-min>span*3){min=lo-span*.15;max=hi+span*.15}}
 if(max-min<1e-12){const d=Math.max(1,Math.abs(min)*.05);min-=d;max+=d}
 const span=max-min;
 const usable=p=>p.z!==null&&p.z>=min-span*.15&&p.z<=max+span*.15;
 const faces=[],points=[];
 for(const row of grid)for(const p of row)if(usable(p))points.push(p);
 for(let iy=0;iy<n;iy++)for(let ix=0;ix<n;ix++){
  const quad=[grid[iy][ix],grid[iy][ix+1],grid[iy+1][ix+1],grid[iy+1][ix]];
  if(!quad.every(usable))continue;
  const z=quad.reduce((v,p)=>v+p.z,0)/4,range=Math.max(...quad.map(p=>p.z))-Math.min(...quad.map(p=>p.z));
  // Do not stitch across an excluded point or a likely pole.
  if(range>span*.72)continue;
  faces.push({quad,z});
 }
 return {grid,faces,points,min,max,computed:values.length,total:(n+1)*(n+1),n}
}
const el=(tag,cls,text)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(text!==undefined)a.textContent=text;return a};
const button=(text,action,cls='ghost chart-button')=>{const b=el('button',cls,text);b.type='button';b.onclick=action;return b};
const fmt=v=>Math.abs(v)>=1e5||Math.abs(v)>0&&Math.abs(v)<.001?v.toExponential(2):Number(v.toPrecision(5)).toLocaleString('ru-RU');
const rgb=(a,b,t)=>'rgb('+a.map((v,i)=>Math.round(v+(b[i]-v)*t)).join(',')+')';
function surfaceColor(t,light){const cols=light?[[62,107,139],[91,150,151],[190,169,116],[207,112,84]]:[[75,120,164],[80,166,158],[211,178,115],[209,112,88]];const q=clamp(t,0,1)*3,i=Math.min(2,Math.floor(q));return rgb(cols[i],cols[i+1],q-i)}
function render(raw,options={}){
 let spec=validate(raw),mesh=sample(spec),original=JSON.parse(JSON.stringify(spec)),view={yaw:-.78,pitch:.7,zoom:1,dx:0,dy:0};
 const card=el('section','studio-chart studio-chart-3d'),head=el('header','chart-head'),heading=el('div'),tools=el('div','chart-tools');
 heading.append(el('span','chart-kicker','ИНТЕРАКТИВНАЯ ПОВЕРХНОСТЬ · 3D'),el('h3',null,spec.title));head.append(heading,tools);card.append(head);
 const plot=el('div','chart3d-plot'),canvas=el('canvas','chart3d-canvas');canvas.tabIndex=0;canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Трёхмерная поверхность. Стрелки вращают, плюс и минус меняют масштаб. R — сброс.');
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas недоступен.');
 const tooltip=el('div','chart3d-hover');tooltip.hidden=true;tooltip.setAttribute('aria-hidden','true');
 const status=el('p','chart3d-status');status.setAttribute('role','status');
 const info=el('div','chart3d-info'),legend=el('div','chart3d-legend'),minLabel=el('span'),gradient=el('span','chart3d-gradient'),maxLabel=el('span');legend.append(minLabel,gradient,maxLabel);info.append(legend,el('span','chart3d-instructions','Перетащите для вращения · Shift + перетаскивание: перемещение · колёсико: масштаб · два пальца: масштаб'));
 plot.append(canvas,tooltip);card.append(plot,info,status);
 const form=el('form','chart3d-form'),eqLabel=el('label','chart3d-equation'),eqInput=el('input');eqInput.value=spec.expression;eqInput.type='text';eqInput.maxLength=240;eqInput.autocomplete='off';eqInput.spellcheck=false;eqInput.setAttribute('aria-label',(globalThis.StudioI18n?.t('Уравнение поверхности')??'Уравнение поверхности'));eqInput.placeholder='sin(x)*cos(y)';eqLabel.append(el('span',null,'z ='),eqInput);form.append(eqLabel);
 const domains=el('div','chart3d-domains'),fields=[];
 for(const [name,d] of [['X',spec.xDomain],['Y',spec.yDomain]]){
  const pair=el('fieldset','chart3d-domain'),title=el('legend',null,'Диапазон '+name);pair.append(title);
  for(const [index,caption] of [[0,'От'],[1,'До']]){const l=el('label'),input=el('input');input.type='number';input.step='any';input.value=String(d[index]);input.required=true;input.setAttribute('aria-label','Диапазон '+name+' '+caption.toLowerCase());l.append(el('span',null,caption),input);pair.append(l);fields.push(input)}
  domains.append(pair)
 }
 const errors=el('p','chart3d-error');errors.hidden=true;errors.setAttribute('role','alert');
 const apply=el('button','chart3d-apply','Построить');apply.type='submit';domains.append(apply);form.append(domains,errors);card.append(form);
 const params=el('div','chart3d-params');if(spec.parameters.length)card.append(params);
 let frame=0,connected=false,drawnPoints=[],hoverPoint=null,gesture=null,lastTheme='',width=0,height=0,disposed=false;
 function reset(){view={yaw:-.78,pitch:.7,zoom:1,dx:0,dy:0};hideHover();schedule()}
 tools.append(button((globalThis.StudioI18n?.t('Сброс вида')??'Сброс вида'),reset),button('PNG',()=>{canvas.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='surface-3d.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)})}));
 tools.append(button('JSON',()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(spec,null,2)],{type:'application/json'})),a=el('a');a.href=url;a.download='surface-3d.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}));
 function message(){minLabel.textContent='z '+fmt(mesh.min);maxLabel.textContent='z '+fmt(mesh.max);status.textContent=mesh.faces.length?mesh.computed<mesh.total?'Построено · неопределённые точки исключены':'Построено · '+mesh.points.length+' рассчитанных точек':'В выбранной области нет отображаемой поверхности. Проверьте формулу и диапазон.'}
 function updateMesh(){mesh=sample(spec);hideHover();message();schedule();options.onChange?.(JSON.parse(JSON.stringify(spec)))}
 form.addEventListener('submit',e=>{e.preventDefault();try{const next=validate({...spec,expression:eqInput.value,xDomain:fields.slice(0,2).map(i=>i.valueAsNumber),yDomain:fields.slice(2).map(i=>i.valueAsNumber)});spec=next;errors.hidden=true;eqInput.removeAttribute('aria-invalid');updateMesh()}catch(error){errors.textContent=error.message;errors.hidden=false;eqInput.setAttribute('aria-invalid','true')}});
 spec.parameters.forEach((p,index)=>{const box=el('label','chart3d-param'),row=el('span'),label=el('span',null,p.name),number=el('input'),range=el('input');number.type='number';number.min=p.min;number.max=p.max;number.step='any';number.value=p.value;number.setAttribute('aria-label','Значение '+p.name);range.type='range';range.min=p.min;range.max=p.max;range.step=p.step;range.value=p.value;range.setAttribute('aria-label','Параметр '+p.name);row.append(label,number);box.append(row,range);params.append(box);
  const set=v=>{if(!finite(v)||v<p.min||v>p.max)return;spec.parameters[index].value=v;range.value=v;if(document.activeElement!==number)number.value=v;updateMesh()};
  range.addEventListener('input',()=>{number.value=range.value;set(Number(range.value))});number.addEventListener('change',()=>{set(number.valueAsNumber);number.value=spec.parameters[index].value})
 });
 function hideHover(){hoverPoint=null;tooltip.hidden=true}
 function schedule(){if(disposed||frame)return;frame=requestAnimationFrame(()=>{frame=0;draw()})}
 function theme(){const css=getComputedStyle(card),bg=css.getPropertyValue('--panel-2').trim()||'#302822',text=css.getPropertyValue('--text').trim()||'#ede3d9',muted=css.getPropertyValue('--muted').trim()||'#bba99b',line=css.getPropertyValue('--border').trim()||'#5e4d44';return {bg,text,muted,line,light:document.documentElement.classList.contains('light')||document.documentElement.dataset.theme==='light'}}
 function draw(){
  if(!card.isConnected){if(connected){resize?.disconnect();themeObserver?.disconnect();disposed=true}return}connected=true;
  const r=canvas.getBoundingClientRect();width=Math.floor(r.width);height=Math.floor(r.height);if(width<20||height<20)return;
  const ratio=Math.min(2,global.devicePixelRatio||1);if(canvas.width!==Math.round(width*ratio)||canvas.height!==Math.round(height*ratio)){canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio)}
  ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);
  const colors=theme();lastTheme=JSON.stringify(colors);
  const zSpan=mesh.max-mesh.min,xm=(spec.xDomain[0]+spec.xDomain[1])/2,ym=(spec.yDomain[0]+spec.yDomain[1])/2,zm=(mesh.min+mesh.max)/2,scale=Math.min(width,height)*.27*view.zoom,cy=Math.cos(view.yaw),sy=Math.sin(view.yaw),cp=Math.cos(view.pitch),sp=Math.sin(view.pitch);
  function project(p){const a=(p.x-xm)*2/(spec.xDomain[1]-spec.xDomain[0]),b=(p.y-ym)*2/(spec.yDomain[1]-spec.yDomain[0]),z=(p.z-zm)*1.4/zSpan,xx=a*cy-b*sy,yy=a*sy+b*cy;return {x:width/2+view.dx+scale*xx,y:height/2+view.dy-scale*(z*cp-yy*sp),depth:yy*cp+z*sp,p}}
  function line(a,b,color,alpha=1,w=1){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle=color;ctx.globalAlpha=alpha;ctx.lineWidth=w;ctx.stroke();ctx.globalAlpha=1}
  function label(p,text){ctx.font='12px system-ui, sans-serif';ctx.fillStyle=colors.muted;ctx.fillText(text,p.x+4,p.y-4)}
  const [x0,x1]=spec.xDomain,[y0,y1]=spec.yDomain,z0=mesh.min;
  // Floor grid and frame orient the plotted surface without using a fictitious Z-axis range.
  for(let i=0;i<=6;i++){const x=x0+(x1-x0)*i/6,y=y0+(y1-y0)*i/6;line(project({x,y:y0,z:z0}),project({x,y:y1,z:z0}),colors.line,.67);line(project({x:x0,y,z:z0}),project({x:x1,y,z:z0}),colors.line,.67)}
  const corner=project({x:x0,y:y0,z:z0}),xEnd=project({x:x1,y:y0,z:z0}),yEnd=project({x:x0,y:y1,z:z0}),zEnd=project({x:x0,y:y0,z:mesh.max});
  line(corner,xEnd,colors.muted,.88,1.3);line(corner,yEnd,colors.muted,.88,1.3);line(corner,zEnd,colors.muted,.88,1.3);
  const points=new Map();for(const p of mesh.points)points.set(p,project(p));drawnPoints=[...points.values()];
  const faces=mesh.faces.map(f=>({vertices:f.quad.map(p=>points.get(p)),z:f.z})).map(f=>({...f,depth:f.vertices.reduce((v,p)=>v+p.depth,0)/4})).sort((a,b)=>a.depth-b.depth);
  const zeroPlane=mesh.min<=0&&mesh.max>=0?0:null;
  if(zeroPlane!==null&&Math.abs(zeroPlane-z0)>zSpan*.01){ctx.setLineDash([4,4]);line(project({x:x0,y:y0,z:0}),project({x:x1,y:y0,z:0}),colors.muted,.35);line(project({x:x0,y:y0,z:0}),project({x:x0,y:y1,z:0}),colors.muted,.35);ctx.setLineDash([])}
  for(const f of faces){
   const ps=f.vertices;if(ps.some(p=>!p))continue;
   ctx.beginPath();ctx.moveTo(ps[0].x,ps[0].y);for(let i=1;i<4;i++)ctx.lineTo(ps[i].x,ps[i].y);ctx.closePath();
   ctx.fillStyle=surfaceColor((f.z-mesh.min)/zSpan,colors.light);ctx.globalAlpha=.94;ctx.fill();ctx.globalAlpha=1;
   ctx.lineWidth=.55;ctx.strokeStyle=colors.light?'#18394235':'#080a142b';ctx.stroke()
  }
  ctx.textAlign='left';label(xEnd,'x '+fmt(x1));label(yEnd,'y '+fmt(y1));label(zEnd,'z '+fmt(mesh.max));label(corner,fmt(z0));
  if(hoverPoint){const p=points.get(hoverPoint);if(p){ctx.beginPath();ctx.arc(p.x,p.y,5,0,Math.PI*2);ctx.fillStyle=colors.text;ctx.fill();ctx.strokeStyle=colors.bg;ctx.lineWidth=2;ctx.stroke()}}
 }
 let resize=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;resize?.observe(plot);
 let themeObserver=typeof MutationObserver==='function'?new MutationObserver(()=>{if(JSON.stringify(theme())!==lastTheme)schedule()}):null;themeObserver?.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-theme','style']});
 const pointers=new Map();
 function pos(e){const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
 function pinch(){const p=[...pointers.values()];if(p.length<2)return null;return {x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2,d:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)}}
 function zoomAt(factor,x,y){const prev=view.zoom,next=clamp(prev*factor,.45,4.2),ratio=next/prev;view.dx=(x-width/2)-(x-width/2-view.dx)*ratio;view.dy=(y-height/2)-(y-height/2-view.dy)*ratio;view.zoom=next}
 canvas.addEventListener('contextmenu',e=>e.preventDefault());
 canvas.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button>2)return;hideHover();pointers.set(e.pointerId,pos(e));try{canvas.setPointerCapture(e.pointerId)}catch{}gesture={kind:e.shiftKey||e.button!==0?'pan':'rotate',previous:pos(e)};const p=pinch();if(p)gesture={kind:'pinch',previous:p};canvas.classList.add('is-dragging');e.preventDefault()});
 function hover(p){let best=null,dist=13*13;for(const q of drawnPoints){const d=(q.x-p.x)**2+(q.y-p.y)**2;if(d<dist||(best&&Math.abs(d-dist)<2&&q.depth>best.depth)){dist=d;best=q}}if(!best){if(hoverPoint){hideHover();schedule()}return}
  hoverPoint=best.p;tooltip.textContent='x: '+fmt(best.p.x)+' · y: '+fmt(best.p.y)+' · z: '+fmt(best.p.z);tooltip.hidden=false;
  tooltip.style.left=clamp(p.x+12,6,Math.max(6,width-tooltip.offsetWidth-6))+'px';tooltip.style.top=clamp(p.y-36,6,Math.max(6,height-tooltip.offsetHeight-6))+'px';schedule()
 }
 canvas.addEventListener('pointermove',e=>{const p=pos(e);if(!pointers.has(e.pointerId)){if(e.pointerType==='mouse')hover(p);return}pointers.set(e.pointerId,p);const two=pinch();if(two){if(gesture?.kind==='pinch'&&gesture.previous.d>0){const prev=gesture.previous;zoomAt(two.d/prev.d,prev.x,prev.y);view.dx+=two.x-prev.x;view.dy+=two.y-prev.y}gesture={kind:'pinch',previous:two}}
  else if(gesture){const dx=p.x-gesture.previous.x,dy=p.y-gesture.previous.y;if(gesture.kind==='pan'){view.dx+=dx;view.dy+=dy}else{view.yaw+=dx*.009;view.pitch=clamp(view.pitch+dy*.008,-1.45,1.45)}gesture.previous=p}
  schedule();e.preventDefault()
 });
 function end(e){pointers.delete(e.pointerId);if(!pointers.size){gesture=null;canvas.classList.remove('is-dragging')}else gesture={kind:'rotate',previous:[...pointers.values()][0]}}
 canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);canvas.addEventListener('lostpointercapture',e=>{if(!e.buttons)end(e)});canvas.addEventListener('pointerleave',e=>{if(pointers.has(e.pointerId)&&!canvas.hasPointerCapture(e.pointerId))end(e);if(!pointers.size){hideHover();schedule()}});
 canvas.addEventListener('wheel',e=>{e.preventDefault();hideHover();const p=pos(e),d=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?height:1);zoomAt(Math.exp(-clamp(d,-180,180)*.002),p.x,p.y);schedule()},{passive:false});
 canvas.addEventListener('keydown',e=>{const p={x:width/2,y:height/2};if(e.key==='ArrowLeft')view.yaw-=.12;else if(e.key==='ArrowRight')view.yaw+=.12;else if(e.key==='ArrowUp')view.pitch=clamp(view.pitch-.1,-1.45,1.45);else if(e.key==='ArrowDown')view.pitch=clamp(view.pitch+.1,-1.45,1.45);else if(['+','='].includes(e.key))zoomAt(1.13,p.x,p.y);else if(e.key==='-')zoomAt(.885,p.x,p.y);else if(e.key.toLowerCase()==='r'){reset();e.preventDefault();return}else return;e.preventDefault();hideHover();schedule()});
 // A testable, stable view contract; no user data or network traffic.
 card.getSurfaceSpec=()=>JSON.parse(JSON.stringify(spec));card.getSurfaceView=()=>({...view});card.getSurfaceSummary=()=>({count:mesh.points.length,faces:mesh.faces.length,min:mesh.min,max:mesh.max});card.disposeSurface=()=>{disposed=true;if(frame)cancelAnimationFrame(frame);resize?.disconnect();themeObserver?.disconnect()};
 message();schedule();return card
}
function wantsSurface(value){
 const text=String(value||'');
 return !/(?:без\s+(?:3d|3д|график|визуализац)|не\s+(?:строй|рисуй|показывай)\s+(?:3d|3д|график))/iu.test(text)&&/(?:\b3d\b|3[- ]?д(?!\p{L})|тр[её]хмерн|поверхност|surface|z\s*=|f\s*\(\s*x\s*,\s*y\s*\))/iu.test(text)&&/(?:график|визуализац|поверхност|постро|нарис|покаж|plot|surface|draw|chart)/iu.test(text);
}
function surfaceFromPrompt(value,{requireIntent=true}={}){
 const text=String(value||'').slice(0,20000);if(requireIntent&&!wantsSurface(text))return null;
 const matches=[...text.matchAll(/(?:z|f\s*\(\s*x\s*,\s*y\s*\))\s*=\s*([A-Za-z0-9π.()+\-−×÷*/^{}\\ \t²³]{1,240})(?=$|[\r\n,;.$]|[А-Яа-яЁё])/giu)];
 for(const match of matches){let expression=match[1].trim().replace(/\.$/,'').replace(/\\(?:left|right)/g,'').replace(/\\(?:cdot|times)/g,'*').replace(/\\(sin|cos|tan|ln|exp|pi)\b/g,'$1').replace(/\^\{([^{}]+)\}/g,'^($1)').replace(/([0-9])(?=[xy])/g,'$1*');if(!expression)continue;
  const interval=name=>{const m=new RegExp('(?:^|[^A-Za-z0-9_])'+name+'\\s*(?:∈|in|=|:|от|в диапазоне)?\\s*\\[\\s*(-?\\d+(?:\\.\\d+)?)\\s*[,;]\\s*(-?\\d+(?:\\.\\d+)?)\\s*\\]','i').exec(text);return m?[Number(m[1]),Number(m[2])]:[-5,5]};
  const names=[...new Set((expression.match(/[A-Za-z][A-Za-z0-9_]*/g)||[]).filter(n=>!['x','y','pi','e'].includes(n)&&!own(functions,n)))];
  if(names.some(n=>!/^[abckmn]$/i.test(n))||names.length>5)continue;
  const parameters=names.map(name=>{const choice=new RegExp('(?:^|[^A-Za-z0-9_])'+name+'\\s*=\\s*(-?\\d+(?:\\.\\d+)?)(?=$|[\\s,;$])','i').exec(text),value=choice?Number(choice[1]):['a','k','m'].includes(name)?1:0;return {name,min:Math.min(-5,value-1),max:Math.max(5,value+1),value,step:.1}});
  try{return validate({type:'surface3d',title:'Поверхность заданной функции',expression,xDomain:interval('x'),yDomain:interval('y'),parameters})}catch{}
 }
 return null;
}
function standaloneSurface(value){
 const text=String(value||'').trim();
 if(!/^(?:(?:пожалуйста|please),?\s+)?(?:построй|нарисуй|визуализируй|покажи|сделай|создай|plot|draw|create|show)\s+/iu.test(text)||/(?:объясни|реши|найди|вычисли|докажи|проверь|затем|потом|explain|solve|verify|then|код)/iu.test(text))return null;
 const spec=surfaceFromPrompt(text);if(!spec)return null;const tail=text.replace(/^(?:(?:пожалуйста|please),?\s+)?(?:построй|нарисуй|визуализируй|покажи|сделай|создай|plot|draw|create|show)\s+[^=]{0,100}=\s*[A-Za-z0-9π.()+\-−×÷*/^{}\\ \t²³$]{1,240}/iu,'').trim();if(tail&&!/^(?:[.,;\s]*(?:[xyabckmn]\s*(?:∈|in|=|:)?\s*\[\s*-?\d+(?:\.\d+)?\s*[,;]\s*-?\d+(?:\.\d+)?\s*\]|[abckmn]\s*=\s*-?\d+(?:\.\d+)?))*[.!,;\s]*$/iu.test(tail))return null;return spec;
}
function attachSurface(answer,prompt){
 const text=String(answer||'');if(!wantsSurface(prompt))return text;
 const fence=String.fromCharCode(96).repeat(3),pattern=new RegExp(fence+'studio-chart[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n'+fence,'gi');
 for(const m of text.matchAll(pattern)){try{if(isSpec(JSON.parse(m[1]))){validate(JSON.parse(m[1]));return text}}catch{}}
 const explicit=surfaceFromPrompt(prompt),spec=explicit||surfaceFromPrompt(text,{requireIntent:false});if(!spec)return text;
 return text.trim()+'\n\n'+(explicit?'3D-поверхность построена локально по исходной формуле.':'3D-поверхность построена локально по формуле, записанной в ответе.')+'\n\n'+fence+'studio-chart\n'+JSON.stringify(spec)+'\n'+fence;
}
global.StudioChart3D=Object.freeze({isSpec,compile,validate,sample,render,wantsSurface,surfaceFromPrompt,standaloneSurface,attachSurface});
})(typeof globalThis!=='undefined'?globalThis:this);

/* END STUDIO 3D */
