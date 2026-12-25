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
 const spec=validate(raw),card=el('section',undefined,'studio-chart'),head=el('header',undefined,'chart-head'),heading=el('div'),tools=el('div',undefined,'chart-tools');
 heading.append(el('span','Интерактивные данные','chart-kicker'),el('h3',spec.title));head.append(heading,tools);card.append(head);
 const sliders=el('div',undefined,'chart-parameters'),legend=el('div',undefined,'chart-legend'),plot=el('div',undefined,'chart-plot'),tip=el('div','Коснитесь точки для значения','chart-tip'),summary=el('div',undefined,'chart-summary'),table=el('div',undefined,'chart-data hidden');card.append(plot,tip,legend,sliders,summary,table);
 const params=Object.fromEntries(spec.parameters.map(p=>[p.name,p.value]));let domain=spec.domain?.slice(),muted=new Set(),lastSvg,rows=[],tableOpen=spec.type==='table',autoY=false,yScale=1;const initialY=spec.type==='function'?sample(spec,params,domain).flat().map(x=>x[1]).filter(finite):[];const fixedY=robustFunctionBounds(initialY);
 const rangeFields=[];let lastPlotWidth=760;
 for(const p of spec.parameters){
  const box=el('div',undefined,'chart-slider chart-param-slider'),header=el('div',undefined,'chart-param-head'),text=el('span'),range=el('input'),number=el('input');
  range.type='range';range.min=p.min;range.max=p.max;range.step='any';range.value=p.value;range.setAttribute('aria-label',p.name);
  number.type='number';number.min=p.min;number.max=p.max;number.step='any';number.inputMode='decimal';number.value=String(p.value);number.className='chart-param-number';number.setAttribute('aria-label','Точное значение '+p.name);number.title='Введите точное значение от '+fmt(p.min)+' до '+fmt(p.max);
  text.textContent=p.name+' = '+fmt(p.value);header.append(text,number);box.append(header,range);sliders.append(box);
  const clamp=v=>Math.max(p.min,Math.min(p.max,v));
  function update(v,syncNumber=true){params[p.name]=clamp(v);range.value=String(params[p.name]);if(syncNumber)number.value=String(params[p.name]);number.removeAttribute('aria-invalid');text.textContent=p.name+' = '+fmt(params[p.name]);draw()}
  range.oninput=()=>{const v=Number(range.value),snapped=Number((p.min+Math.round((v-p.min)/p.step)*p.step).toPrecision(12));update(v===p.max?p.max:snapped)};
  range.onkeydown=e=>{let v;if(['ArrowLeft','ArrowDown'].includes(e.key))v=params[p.name]-p.step;else if(['ArrowRight','ArrowUp'].includes(e.key))v=params[p.name]+p.step;else if(e.key==='Home')v=p.min;else if(e.key==='End')v=p.max;else return;e.preventDefault();update(Number(v.toPrecision(12)))};
  number.oninput=()=>{const v=number.valueAsNumber;if(Number.isFinite(v)&&v>=p.min&&v<=p.max)update(v,false);else number.setAttribute('aria-invalid','true')};
  number.onchange=number.onblur=()=>{const v=number.valueAsNumber;if(Number.isFinite(v))update(v);else{number.value=String(params[p.name]);number.removeAttribute('aria-invalid')}};
  rangeFields.push({range,number,text,p});
 }
 if(spec.type==='function'){
  const label=el('label',undefined,'chart-slider'),text=el('span','Масштаб X'),zoom=el('input');zoom.type='range';zoom.min='0.25';zoom.max='3';zoom.step='.05';zoom.value='1';zoom.setAttribute('aria-label','Масштаб X');label.append(text,zoom);sliders.append(label);
  zoom.oninput=()=>{const mid=(spec.domain[0]+spec.domain[1])/2,half=(spec.domain[1]-spec.domain[0])/2*Number(zoom.value);domain=[mid-half,mid+half];text.textContent='X: '+fmt(domain[0])+' … '+fmt(domain[1]);draw()};
  const yLabel=el('label',undefined,'chart-slider'),yText=el('span','Масштаб Y'),yZoom=el('input');yZoom.type='range';yZoom.min='.25';yZoom.max='4';yZoom.step='.05';yZoom.value='1';yZoom.setAttribute('aria-label','Масштаб Y');yLabel.append(yText,yZoom);sliders.append(yLabel);yZoom.oninput=()=>{yScale=Number(yZoom.value);draw()};const auto=el('label',undefined,'chart-auto'),check=el('input');check.type='checkbox';auto.append(check,el('span','Автомасштаб Y'));tools.append(auto);check.onchange=()=>{autoY=check.checked;yZoom.disabled=autoY;draw()};
  tools.append(btn('Сброс',()=>{zoom.value='1';domain=spec.domain.slice();yScale=1;yZoom.value='1';autoY=false;check.checked=false;yZoom.disabled=false;text.textContent='Масштаб X';for(const f of rangeFields){f.range.value=f.p.value;f.number.value=String(f.p.value);f.number.removeAttribute('aria-invalid');params[f.p.name]=f.p.value;f.text.textContent=f.p.name+' = '+fmt(f.p.value)}draw()}));
 }
 const legendEntries=spec.type==='pie'?spec.labels.map((name,i)=>({name,i})):spec.series.map((s,i)=>({name:s.name,i}));
 for(const entry of legendEntries){const b=btn(entry.name,()=>{if(muted.has(entry.i))muted.delete(entry.i);else if(muted.size<legendEntries.length-1)muted.add(entry.i);b.setAttribute('aria-pressed',String(!muted.has(entry.i)));b.classList.toggle('muted-series',muted.has(entry.i));draw()});const dot=el('span',undefined,'chart-swatch');dot.style.background=COLORS[entry.i%COLORS.length];b.prepend(dot);b.setAttribute('aria-pressed','true');legend.append(b);}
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
   if(spec.type==='function'&&autoY){[ymin,ymax]=robustFunctionBounds(pts.map(p=>p[1]))}if(spec.type==='function'&&!autoY){const middle=(fixedY[0]+fixedY[1])/2,half=Math.max(.5,(fixedY[1]-fixedY[0])/2)*yScale;ymin=middle-half;ymax=middle+half;}
   const padding=(ymax-ymin)*.06;ymin-=padding;ymax+=padding;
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
     const stride=spec.type==='function'?Math.max(1,Math.floor(o.s.length/30)):1;for(let i=0;i<o.s.length;i+=stride){const [x,y]=o.s[i];if(!finite(y))continue;const circle=sv('circle',{cx:X(x),cy:Y(y),r:spec.type==='function'?4:5,fill:color,opacity:spec.type==='function'?.55:.95,class:'chart-mark'});seriesLayer.append(circle);pointTip(circle,name,spec.type==='line'?spec.labels[x]:fmt(x),y,color)}
    }
   }
   if(spec.xLabel)svg.append(text(left+pw/2,h-10,spec.xLabel,{'text-anchor':'middle'}));if(spec.yLabel)svg.append(text(15,top+ph/2,spec.yLabel,{transform:'rotate(-90 15 '+(top+ph/2)+')','text-anchor':'middle'}));
  }
  if(spec.type==='table')plot.classList.add('hidden');else plot.classList.remove('hidden');
  for(const o of vis){const s=stats(o.s.map(p=>p[1]));if(!s)continue;const tile=el('div',undefined,'chart-stat');tile.append(el('span',spec.series[o.i].name),el('strong',fmt(s.mean)),el('small','Среднее · min '+fmt(s.min)+' · max '+fmt(s.max)+' · медиана '+fmt(s.median)));summary.append(tile)}
  drawTable();
 }
 tools.append(btn('Таблица',()=>{tableOpen=!tableOpen;drawTable()}),btn('SVG',()=>{if(lastSvg&&spec.type!=='table')download('studio-chart.svg',new XMLSerializer().serializeToString(lastSvg),'image/svg+xml')}),btn('CSV',()=>{const esc=v=>{let s=String(v??'');if(typeof v==='string'&&/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};download('studio-data.csv',[['X',...spec.series.map(s=>s.name)],...rows].map(r=>r.map(esc).join(',')).join('\r\n'),'text/csv;charset=utf-8')}),btn('JSON',()=>{const saved={...spec,parameters:spec.parameters.map(p=>({...p,value:params[p.name]})),...(domain?{domain}: {})};download('studio-chart.json',JSON.stringify(saved,null,2),'application/json')}));
 if(typeof options.saveToProject==='function'){const project=btn('В проект',async()=>{project.disabled=true;try{await options.saveToProject({...spec,parameters:spec.parameters.map(p=>({...p,value:params[p.name]})),...(domain?{domain}:{})});project.textContent='Сохранено'}catch(e){tip.textContent=e.message;project.disabled=false}});tools.append(project)}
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
 const reveal=btn('Показать ответ',()=>{revealed=!revealed;draw()}),prev=btn('Назад',()=>{i=(i+deck.length-1)%deck.length;revealed=false;draw()}),next=btn('Дальше',()=>{i=(i+1)%deck.length;revealed=false;draw()}),remember=btn('Знаю',()=>{known.add(i);i=(i+1)%deck.length;revealed=false;draw()});
 function draw(){counter.textContent=(i+1)+' / '+deck.length+' · знаю '+known.size;box.replaceChildren(el('span',revealed?'ОТВЕТ':'ВОПРОС','chart-kicker'),el('p',revealed?deck[i].a:deck[i].q));reveal.textContent=revealed?'Скрыть ответ':'Показать ответ';}actions.append(prev,reveal,remember,next);panel.append(counter,title,box,actions);draw();return panel;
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
 const rows=lineDiff(raw?.before,raw?.after),panel=el('section',undefined,'studio-chart diff-artifact'),title=el('h3',clean(raw.title)||'Сравнение версий'),summary=el('p',rows.filter(r=>r.kind==='add').length+' добавлено · '+rows.filter(r=>r.kind==='remove').length+' удалено','chart-kicker'),toolbar=el('div',undefined,'chart-tools'),list=el('div',undefined,'diff-lines'),toggle=el('label',undefined,'chart-auto'),only=el('input');only.type='checkbox';toggle.append(only,el('span','Только изменения'));
 const draw=()=>{list.replaceChildren();for(const r of rows){if(only.checked&&r.kind==='same')continue;const line=el('div',undefined,'diff-line diff-'+r.kind);line.append(el('span',String(r.old||'')),el('span',String(r.new||'')),el('span',r.kind==='add'?'+':r.kind==='remove'?'-':' '),el('code',r.text));list.append(line)};};
 only.onchange=draw;toolbar.append(toggle,btn('Копировать новую',async()=>{try{await navigator.clipboard.writeText(raw.after)}catch{download('review-new.txt',raw.after,'text/plain')}}),btn('Скачать новую',()=>download('review-new.txt',raw.after,'text/plain;charset=utf-8')));panel.append(el('span','Изменения','chart-kicker'),title,summary,toolbar,list);draw();return panel;
}
function checklist(raw){
 if(!raw||!Array.isArray(raw.items)||!raw.items.length||raw.items.length>50)throw Error('Нужны 1–50 пунктов');
 const items=raw.items.map(x=>clean(typeof x==='string'?x:x?.text,400));if(items.some(x=>!x))throw Error('Пустой пункт');
 const panel=el('section',undefined,'studio-chart checklist-artifact'),title=el('h3',clean(raw.title)||'План'),counter=el('span',undefined,'chart-kicker'),progress=el('progress'),list=el('div',undefined,'checklist-list'),tools=el('div',undefined,'chart-tools');
 let hash=2166136261;for(const c of JSON.stringify([raw.title,items]))hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;const key='studioChecklist:'+hash;
 let checked=new Set();try{const data=JSON.parse(sessionStorage.getItem(key)||'[]');if(Array.isArray(data))checked=new Set(data.filter(x=>Number.isInteger(x)&&x>=0&&x<items.length))}catch{}
 function refresh(){progress.max=items.length;progress.value=checked.size;counter.textContent=checked.size+' / '+items.length+' выполнено';try{sessionStorage.setItem(key,JSON.stringify([...checked]))}catch{}}
 items.forEach((value,i)=>{const label=el('label',undefined,'checklist-row'),check=el('input');check.type='checkbox';check.checked=checked.has(i);label.append(check,el('span',value));label.classList.toggle('checked',check.checked);check.onchange=()=>{if(check.checked)checked.add(i);else checked.delete(i);label.classList.toggle('checked',check.checked);refresh()};list.append(label)});
 tools.append(btn('Скачать Markdown',()=>download('plan.md','# '+title.textContent+'\n\n'+items.map((v,i)=>'- ['+(checked.has(i)?'x':' ')+'] '+v).join('\n'),'text/markdown;charset=utf-8')));
 panel.append(counter,title,progress,list,tools);refresh();return panel;
}

function page(target,options={}){
 const shell=el('section',undefined,'chart-studio'),intro=el('div',undefined,'card chart-intro'),left=el('div'),right=el('div',undefined,'chart-studio-actions');left.append(el('span','Графики и таблицы','chart-kicker'),el('h2','Проверь идею на графике'),el('p','Локальные формулы, данные и интерактивные модели. Нейросеть не нужна, пока ты не просишь её о помощи.'));intro.append(left,right);if(typeof options.openChat==='function')right.append(btn('Визуализация в чате',options.openChat));shell.append(intro);const editor=el('section',undefined,'card chart-editor'),result=el('div',undefined,'chart-result'),err=el('p',undefined,'error'),input=el('textarea');input.rows=10;input.setAttribute('aria-label','Описание графика JSON или таблица CSV');const tabs=el('div',undefined,'chart-tools'),type=el('select');for(const t of ['bar','line','pie','histogram','table']){const o=el('option',({bar:'Столбцы',line:'Линии',pie:'Круг',histogram:'Частоты',table:'Таблица'})[t]);o.value=t;type.append(o)}const file=el('input');file.type='file';file.accept='.csv,.tsv,.json,.txt';file.setAttribute('aria-label','Загрузить таблицу или описание');let currentSpec;
 const defaults={type:'function',title:'Как меняется парабола',xLabel:'x',yLabel:'f(x)',domain:[-5,5],parameters:[{name:'a',min:-3,max:3,step:.1,value:1},{name:'b',min:-5,max:5,step:.1,value:0},{name:'c',min:-5,max:5,step:.1,value:-2}],series:[{name:'ax² + bx + c',expression:'a*x^2+b*x+c'}]};
 function show(raw){try{currentSpec=validate(raw);const chart=render(currentSpec);result.replaceChildren(chart);err.textContent='';}catch(e){err.textContent=e.message;}}
 function parse(){try{const text=input.value.trim();if(text.startsWith('{')){const data=JSON.parse(text);if(data.type==='diff'){result.replaceChildren(diff(data));err.textContent=''}else if(data.type==='checklist'){result.replaceChildren(checklist(data));err.textContent=''}else if(data.cards){result.replaceChildren(cards(data));err.textContent=''}else show(data);}else{const s=parseCSV(text);if(type.value==='pie')s.series=s.series.slice(0,1);s.type=type.value;show(s);}}catch(e){err.textContent=e.message}}
 const easy=el('div',undefined,'chart-easy'),formula=el('input'),xmin=el('input'),xmax=el('input');formula.value='a*x^2+b*x+c';formula.setAttribute('aria-label','Формула y');xmin.type=xmax.type='number';xmin.value='-5';xmax.value='5';xmin.setAttribute('aria-label','Начало X');xmax.setAttribute('aria-label','Конец X');easy.append(el('span','y ='),formula,xmin,xmax,btn('Построить',()=>{try{const expression=formula.value.trim(),domain=[Number(xmin.value),Number(xmax.value)],known=new Set(['x','pi','e',...Object.keys(funcs)]),names=[...new Set((expression.match(/[A-Za-z][A-Za-z0-9_]*/g)||[]).filter(n=>!known.has(n)))],parameters=names.map(name=>({name,min:-5,max:5,step:.1,value:['a','k','m'].includes(name)?1:0})),spec=validate({type:'function',title:'y = '+expression,domain,series:[{name:'f(x)',expression}],parameters});input.value=JSON.stringify(spec,null,2);show(spec)}catch(e){err.textContent=e.message}}));
 const template=()=>{formula.value=defaults.series[0].expression;xmin.value='-5';xmax.value='5';input.value=JSON.stringify(defaults,null,2);show(defaults)};
 const dataset=()=>{input.value='Месяц;План;Факт\nЯнв;12;10\nФев;15;17\nМар;18;16\nАпр;20;22';type.value='bar';parse()};
 const study=()=>{const d={title:'Пример карточек',cards:[{question:'Что такое функция?',answer:'Правило, которое каждому допустимому x сопоставляет одно y.'},{question:'Когда применить медиану?',answer:'Когда есть выбросы и нужен устойчивый показатель центра.'}]};result.replaceChildren(cards(d));err.textContent=''};
 right.append(btn('Функция',template),btn('Данные CSV',dataset),btn('Карточки',study),btn('Сравнить код',()=>{input.value=JSON.stringify({type:'diff',title:'Пример проверки кода',before:'function add(a,b) {\n  return a-b;\n}',after:'function add(a,b) {\n  return a+b;\n}'},null,2);parse()}),btn('План',()=>{input.value=JSON.stringify({type:'checklist',title:'План работы',items:['Разобрать задачу','Проверить данные','Построить результат','Перепроверить']},null,2);parse()}));tabs.append(type,btn('Построить',parse),file);file.onchange=async()=>{const f=file.files[0];if(!f)return;if(f.size>150000){err.textContent='Файл больше 150 КБ';return}input.value=await f.text();parse()};type.onchange=()=>{if(!input.value.trim().startsWith('{'))parse()};editor.append(el('h3','Данные или формула'),el('p','JSON для функций и точек, CSV/TSV для числовых рядов. Формулы: x, параметры, + − * / ^, sin, cos, tan, sqrt, abs, exp, ln.'),easy,input,tabs,err);shell.append(editor,result);target.append(shell);template();
}
const api={compile,validate,sample,stats,parseCSV,render,cards,lineDiff,diff,checklist,page};if(typeof module!=='undefined'&&module.exports)module.exports=api;else global.StudioCharts=api;
})(typeof window==='undefined'?globalThis:window);

/* Native MathML renderer. Model text is tokenized into bounded DOM nodes, never HTML. */
(function(global){
'use strict';
const NS='http://www.w3.org/1998/Math/MathML';
const symbols=Object.freeze({
 alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',varepsilon:'ϵ',zeta:'ζ',eta:'η',theta:'θ',vartheta:'ϑ',iota:'ι',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',omicron:'ο',pi:'π',varpi:'ϖ',rho:'ρ',varrho:'ϱ',sigma:'σ',varsigma:'ς',tau:'τ',upsilon:'υ',phi:'φ',varphi:'ϕ',chi:'χ',psi:'ψ',omega:'ω',Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Xi:'Ξ',Pi:'Π',Sigma:'Σ',Upsilon:'Υ',Phi:'Φ',Psi:'Ψ',Omega:'Ω',
 times:'×',cdot:'·',div:'÷',pm:'±',mp:'∓',le:'≤',leq:'≤',ge:'≥',geq:'≥',ne:'≠',neq:'≠',approx:'≈',equiv:'≡',sim:'∼',simeq:'≃',to:'→',rightarrow:'→',leftarrow:'←',Rightarrow:'⇒',Leftarrow:'⇐',leftrightarrow:'↔',in:'∈',notin:'∉',subset:'⊂',subseteq:'⊆',supset:'⊃',supseteq:'⊇',cup:'∪',cap:'∩',setminus:'∖',emptyset:'∅',varnothing:'∅',infty:'∞',partial:'∂',nabla:'∇',sum:'∑',prod:'∏',int:'∫',iint:'∬',oint:'∮',forall:'∀',exists:'∃',land:'∧',lor:'∨',neg:'¬',perp:'⟂',parallel:'∥',angle:'∠',degree:'°',circ:'∘',dots:'…',ldots:'…',cdots:'⋯',vdots:'⋮',ddots:'⋱',langle:'⟨',rangle:'⟩',lvert:'|',rvert:'|',lVert:'‖',rVert:'‖',vert:'|',Vert:'‖',backslash:'∖'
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
