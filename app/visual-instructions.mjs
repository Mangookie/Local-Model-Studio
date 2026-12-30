export function visualRequest(text){
  const s=String(text||'');
  if(visualOptOut(s))return null;
  if(globalThis.StudioChart3D?.wantsSurface(s))return 'surface3d';
  if(/(?:сравни.{0,30}(?:версии|код)|покажи изменения|\bdiff\b|\bcode review\b)/iu.test(s))return 'diff';
  if(/(?:чек.?лист|список задач|checklist)/iu.test(s))return 'checklist';
  return /(?:учебн.{0,12}карточ|флеш.?карт|flashcards?|карточки для запоминания)/iu.test(s)?'cards':
    /(?:диаграмм|визуализац|интерактивн.{0,30}график|(?:постро|нарис|покаж|визуализ).{0,80}график|\by\s*=\s*[^;\n]{1,60}|\b(?:plot|chart|histogram|scatter plot|pie chart)\b)/iu.test(s)?'chart':null;
}
export function visualOptOut(text){
  return /(?:без\s+(?:график|диаграмм|визуализац)|не\s+(?:нужно\s+|надо\s+)?(?:строй|строить|рисуй|рисовать|показывай|показывать)\s+(?:график|диаграмм|визуализац)|(?:no|without)\s+(?:charts?|plots?|visuali[sz]ations?))/iu.test(String(text||''));
}
export function visualIntent(text,explicit){
  if(explicit==='off'||visualOptOut(text))return 'off';
  return visualRequest(text)||(['chart','surface3d','cards','diff','checklist'].includes(explicit)?explicit:'auto');
}
const autoChartCue=/(?:задач[ауеи].{0,80}параметр|реш[аеи].{0,45}параметр|уравнен.{0,80}параметр|параметр.{0,80}(?:уравнен|решен|корн)|исследуй\s+функци|найди.{0,80}(?:экстремум|корни\s+функции)|(?:solve|equation|roots?).{0,80}parameter|parameter.{0,80}(?:solve|equation|roots?))/iu;
export function visualGuide(kind){
  if(kind==='surface3d')return "Для трёхмерной математической поверхности дай объяснение и один блок studio-chart со строгим JSON: {\"type\":\"surface3d\",\"title\":\"Поверхность\",\"expression\":\"sin(x)*cos(y)\",\"xDomain\":[-5,5],\"yDomain\":[-5,5]}. Используй заданное уравнение z=f(x,y), допустимы x,y,+,-,*,/^, sin,cos,sqrt и обычные функции; параметры задаются явно. Не выдумывай формулу, если исходных данных нет. Не используй JS или Python вместо JSON.";
  if(kind==='diff')return 'Для сравнения двух предоставленных версий после объяснения верни JSON в отдельном Markdown-блоке studio-diff: {"title":"Изменения","before":"исходный фактический текст","after":"предложенная версия"}. Не выдумывай исходник; если его нет, попроси прислать. Код не исполняется и не применяется автоматически.';
  if(kind==='checklist')return 'После объяснения верни JSON в отдельном Markdown-блоке studio-checklist: {"title":"План","items":["Конкретное действие"]}. 1–50 пунктов. Только относящиеся к задаче действия.';
  if(kind==='cards')return 'Когда пользователь просит карточки для учёбы, после краткого объяснения верни JSON в отдельном блоке с языком studio-cards: {"title":"Тема","cards":[{"question":"Вопрос","answer":"Ответ"}]}. От 1 до 40 карточек, только фактический текст.';
  if(kind==='off')return '';
  if(!kind||kind==='auto')return "Когда интерактив действительно помогает понять результат (математическая функция, зависимость от параметра, сравнение чисел, динамика, распределение), сам добавь после объяснения один отдельный Markdown-блок studio-chart со строгим JSON: {\"type\":\"function\",\"title\":\"График\",\"domain\":[-5,5],\"series\":[{\"name\":\"f(x)\",\"expression\":\"a*x^2\"}],\"parameters\":[{\"name\":\"a\",\"min\":-3,\"max\":3,\"value\":1,\"step\":0.1}]} или {\"type\":\"bar\",\"title\":\"Сравнение\",\"labels\":[\"A\",\"B\"],\"series\":[{\"name\":\"Количество\",\"values\":[3,5]}]}. Также line, pie, histogram, table; scatter использует points:[[1,2]]. Это интерактив прямо в ответе, не отправляй пользователя в редактор. Для уравнения F(x)=0 покажи F(x) и y=0, явно укажи ограничения. Только реальные данные или явно обозначенные учебные примеры; не выдумывай числа. Не добавляй график к приветствию, обычному тексту или когда он бесполезен. Не используй JS/HTML для графика. Если полезнее показать план, учебные карточки или изменения кода, используй studio-checklist {title,items:[\"Шаг\"]}, studio-cards {title,cards:[{question,answer}]} или studio-diff {title,before,after}; ключи и текст заключай в двойные кавычки.";
  if(kind!=='chart')return '';
  return 'Для точного интерактивного графика после объяснения верни ОДИН JSON-объект в отдельном Markdown-блоке с языком studio-chart. Формула: {"type":"function","title":"График","domain":[-5,5],"series":[{"name":"f(x)","expression":"a*x^2+b"}],"parameters":[{"name":"a","min":-3,"max":3,"step":0.1,"value":1},{"name":"b","min":-3,"max":3,"step":0.1,"value":0}]}. Данные: {"type":"bar","title":"Сравнение","labels":["A","B"],"series":[{"name":"Значения","values":[5,8]}]}. Также type line, pie, histogram, table; scatter: series:[{"name":"Точки","points":[[1,2],[2,4]]}]. Формулы используют x, параметры, + - * / ^, sin/cos/tan/sqrt/abs/exp/ln; умножение явно. Для уравнения F(x)=0 строй F(x) и линию y=0. Не соединяй разрывы функции. Только данные задачи, не выдумывай числа. Не используй Python/JS или HTML вместо JSON. Не обещай код или внешние библиотеки: график уже будет интерактивным в чате. Объясни свойства именно запрошенной формулы. Если данных недостаточно, объясни это.';
}
// A standalone social turn has no data to visualize. Keep automatic charts
// for ambiguous follow-ups, tasks, attachments, and every explicit format.
const socialTurn=/^(?:(?:привет(?:ик|ствую)?|здравствуй(?:те)?|доброе утро|добрый (?:день|вечер)|hello|hi|hey|good (?:morning|evening|afternoon|night))(?:[,.!? ]+(?:как (?:у тебя )?дела|как ты|how are you))?|как (?:у тебя )?дела|как ты|ты (?:тут|здесь|на связи)|спасибо(?: большое)?|большое спасибо|благодарю|пока|до свидания|спокойной ночи|how are you|are you there|thanks(?: a lot)?|thank you|goodbye|bye)[\s.!?…👋🙂😊]*$/iu;
const plainEdit=/^(?:переведи на (?:русский|английский)|исправь (?:опечатки|орфографию)|поставь знаки препинания|translate (?:to|into) (?:english|russian)|(?:correct|fix) (?:the )?(?:spelling|typos))\s*[:—-]\s*[\p{L}\p{M} ,.!?'’«»\-]{1,80}$/iu;
export function addVisualGuide(messages,kind,originalPrompt){
  const source=String(originalPrompt??messages.findLast(m=>m.role==='user')?.content??'');
  const resolved=kind??'auto';
  if(resolved==='auto'&&source.length<=120){
    const last=messages.at(-1),text=source.trim();
    if(last?.role==='user'&&last.content===source&&!last.images?.length&&(socialTurn.test(text)||plainEdit.test(text)))return messages;
  }
  // When the original formula is safely parsed, Studio draws it itself. Do not
  // spend small-model context and tokens hallucinating a second chart or code.
  const deterministic=(resolved==='chart'||(resolved==='auto'&&autoChartCue.test(source)))&&!visualOptOut(source)&&!/(?:напиши|приведи|покажи|создай|сгенерируй)\s+(?:программный\s+)?код|\b(?:write|show|generate)\s+(?:the\s+)?code\b/iu.test(source)&&explicitFormulaChart(source,true);
  const guide=resolved==='surface3d'&&globalThis.StudioChart3D?.surfaceFromPrompt(source)?'Studio построит 3D-поверхность по исходной формуле автоматически. Объясни свойства функции без дублирования JSON.':deterministic?'Studio автоматически построит интерактивный график из исходной формулы и добавит ползунки прямо в ответ. График уже обеспечен приложением. Дай только математическое объяснение: роль параметров, направление изменения, важные точки и область определения. Не генерируй JSON и программный код для графика.':visualGuide(resolved);if(!guide)return messages;
  const copy=messages.map(m=>({...m}));
  if(copy[0]?.role==='system')copy[0].content=String(copy[0].content||'')+'\n\n'+guide;
  else copy.unshift({role:'system',content:guide});
  return copy;
}

import charts from './public/studio-charts.js';
const knownFunctions=new Set(['sin','cos','tan','sqrt','abs','exp','ln','log','log10','asin','acos','atan','floor','ceil']);
const constants=new Set(['x','pi','e']),parameterName=/^[abckmn]$/i;
function texExpression(input,depth=0){
  if(depth>16||typeof input!=='string'||input.length>3000)throw Error('Слишком сложная формула');
  let i=0,out='';
  function group(){while(/\s/.test(input[i]||'')&&i<input.length)i++;if(input[i]!=='{')throw Error('Ожидается группа');let begin=++i,n=1;while(i<input.length&&n){if(input[i]==='{')n++;else if(input[i]==='}')n--;i++}if(n)throw Error('Незакрытая группа');return texExpression(input.slice(begin,i-1),depth+1)}
  while(i<input.length){const ch=input[i++];
    if(ch==='\\'){
      const m=input.slice(i).match(/^[A-Za-z]+/);const command=m?m[0]:input[i++];if(m)i+=m[0].length;
      if(['left','right','big','Big','bigg','Bigg','displaystyle','textstyle'].includes(command))continue;
      if(['frac','dfrac','tfrac'].includes(command)){const a=group(),b=group();out+='(('+a+')/('+b+'))';continue}
      if(command==='sqrt'){out+='sqrt('+group()+')';continue}
      if(['cdot','times'].includes(command)){out+='*';continue}if(command==='div'){out+='/';continue}if(command==='pi'){out+='pi';continue}
      if(knownFunctions.has(command)){out+=command;continue}
      if([',',';','!',' ','quad','qquad'].includes(command))continue;
      if(['{','}'].includes(command)){out+=command==='{'?'(':')';continue}
      throw Error('Неподдерживаемая команда');
    }
    out+=ch==='{'?'(':ch==='}'?')':ch;
  }
  return out.replace(/−/g,'-').replace(/×/g,'*').replace(/÷/g,'/').replace(/π/g,'pi').replace(/·/g,'*').replace(/²/g,'^2').replace(/³/g,'^3')
}
function normalizeFormula(source){
  source=texExpression(String(source).trim()).replace(/\s+/g,'');
  const raw=source.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z][A-Za-z0-9_]*|[+\-*/^()]/g)||[];
  if(raw.join('')!==source||!raw.length||raw.length>180)throw Error('Недопустимая формула');
  const tokens=[];
  for(const t of raw){if(/^[A-Za-z]/.test(t)&&!knownFunctions.has(t)&&!constants.has(t)&&!parameterName.test(t)){
      if(/^[xabckmn]+$/i.test(t)&&t.length<=8)tokens.push(...t.toLowerCase());else throw Error('Неизвестный параметр');
    }else tokens.push(parameterName.test(t)?t.toLowerCase():t)}
  const fn=t=>knownFunctions.has(t),id=t=>/^[A-Za-z]/.test(t||''),num=t=>/^(?:\d|\.\d)/.test(t||''),end=t=>t===')'||num(t)||id(t)&&!fn(t),start=t=>t==='('||num(t)||id(t);
  let normalized='';
  for(let n=0;n<tokens.length;n++){const t=tokens[n],prev=tokens[n-1];if(n&&end(prev)&&start(t))normalized+='*';normalized+=t}
  if(normalized.length>240)throw Error('Формула слишком длинная');return normalized;
}
function extractFormula(text){
  const s=String(text||'').slice(0,20000),candidates=[];
  const delimited=/\$\$([\s\S]{1,1200}?)\$\$|\\\[([\s\S]{1,1200}?)\\\]|\\\(([\s\S]{1,1200}?)\\\)|\$([^$\n]{1,600})\$/g;
  for(const m of s.matchAll(delimited)){const value=m.slice(1).find(Boolean);if(value&&/x/i.test(value))candidates.push(value.trim())}
  const plain=s.match(/(?:^|[\s:])((?:y|f\s*\(\s*x\s*\))\s*=\s*[A-Za-z0-9π.()+\-−×÷*/^{}\\ \t²³]{1,280})(?=$|[\r\n,;]|[А-Яа-яЁё])/iu);if(plain)candidates.unshift(plain[1].trim());
  const equation=s.match(/(?:^|[\n:])\s*([A-Za-z0-9π.()+\-−×÷*/^{}\\ \t²³]{2,280}\s*=\s*-?\d+(?:\.\d+)?)(?=$|[\r\n,;.!?]|[А-Яа-яЁё])/iu);if(equation&&/x/i.test(equation[1]))candidates.push(equation[1].trim());
  const after=s.match(/(?:функци[яию]|график)\s*[:=]?\s*([A-Za-z0-9π.()+\-−×÷*/^{}\\ \t²³]{2,240})/iu);if(after)candidates.push(after[1].trim());
  for(let raw of candidates){raw=raw.replace(/\\(?:,|;|!|quad|qquad)\s*$/g,'').trim();if(!raw||!/\bx\b|[abckmn]x|x[abckmn]/i.test(raw))continue;
    const eq=raw.split('=');if(eq.length>2)continue;
    try{
      if(eq.length===2&&/^(?:y|f\s*\(\s*x\s*\))$/i.test(eq[0].trim()))return {expression:normalizeFormula(eq[1]),equation:false};
      if(eq.length===2){const left=normalizeFormula(eq[0]),right=normalizeFormula(eq[1]);return {expression:'('+left+')-('+right+')',equation:true}}
      return {expression:normalizeFormula(raw),equation:false};
    }catch{}
  }
  return null;
}
const number='(-?\\d+(?:\\.\\d+)?)';
function intervalFor(s,name){
  const re=new RegExp('(?:^|[^A-Za-z0-9_])'+name+'\\s*(?:(?:\\\\in|∈|in|от|в диапазоне|:|=)\\s*)?\\[\\s*'+number+'\\s*[,;]\\s*'+number+'\\s*\\]','i'),m=s.match(re);
  if(m)return [Number(m[1]),Number(m[2])];
  const natural=s.match(new RegExp('(?:^|[^A-Za-z0-9_])'+name+'\\s+(?:от|from)\\s*'+number+'\\s+(?:до|to)\\s*'+number,'i'));return natural?[Number(natural[1]),Number(natural[2])]:null
}
function validInterval(arr){return Array.isArray(arr)&&arr.length===2&&arr.every(Number.isFinite)&&arr[0]<arr[1]&&arr[1]-arr[0]<=1e6&&Math.max(...arr.map(Math.abs))<=1e9}
function legacyDomain(s,names){
  const literal=/(?:на|on|интервале|диапазоне|domain)\s*:?\s*\[\s*(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)\s*\]/i.exec(s);
  if(literal)return [Number(literal[1]),Number(literal[2])];
  const parameterRanges=names.map(n=>intervalFor(s,n)).filter(validInterval);
  for(const match of s.matchAll(/\[\s*(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)\s*\]/g)){
    const candidate=[Number(match[1]),Number(match[2])];if(!parameterRanges.some(r=>r[0]===candidate[0]&&r[1]===candidate[1]))return candidate
  }return null
}

export function explicitFormulaChart(prompt,force=false){
  const s=String(prompt||'').replace(/−/g,'-');if(!force&&visualRequest(s)!=='chart')return null;
  const found=extractFormula(s);if(!found)return null;const expression=found.expression;
  const names=[...new Set((expression.match(/[A-Za-z][A-Za-z0-9_]*/g)||[]).filter(n=>!constants.has(n)&&!knownFunctions.has(n)))];
  if(names.length>5||names.some(n=>!parameterName.test(n)))return null;
  const parameters=[];for(const name of names){
    const assigned=s.match(new RegExp('(?:^|[^A-Za-z0-9_])'+name+'\\s*=\\s*'+number+'(?=\\s|[,;.$]|$)','i'));
    let value=assigned?Number(assigned[1]):['a','k','m'].includes(name)?1:0;const explicit=intervalFor(s,name);if(!Number.isFinite(value)||explicit&&!validInterval(explicit))return null;
    let [min,max]=explicit||[Math.min(-5,value-1),Math.max(5,value+1)];if(assigned&&(value<min||value>max)||!validInterval([min,max]))return null;value=Math.max(min,Math.min(max,value));const target=(max-min)/60,power=10**Math.floor(Math.log10(target));const step=Number(([1,2,5].filter(n=>n*power<=target*(1+1e-10)).at(-1)*power).toPrecision(12));
    parameters.push({name,min,max,step,value})
  }
  const explicitDomain=intervalFor(s,'x')||legacyDomain(s,names);if(explicitDomain&&!validInterval(explicitDomain))return null;const domain=explicitDomain||[-5,5];
  try{return charts.validate({type:'function',title:found.equation?'Корни уравнения: F(x) = 0':'График заданной функции',domain,series:[{name:found.equation?'F(x) = левая часть − правая':'y = '+expression,expression},...(found.equation?[{name:'y = 0',expression:'0'}]:[])],parameters})}catch{return null}
}
// Admit only a complete, standalone elementary plot request. Extra instructions,
// additional equations, context, a named model or a larger task must keep model routing.
function standaloneElementaryPlot(spec,prompt){
 const source=String(prompt||'').trim().replace(/−/g,'-');
 const h=/^(?:построй|нарисуй|покажи|визуализируй)\s+(?:интерактивный\s+)?график(?:\s+функции)?\s*:?\s*(\$\$?)?\s*(?:y|f\s*\(\s*x\s*\))\s*=\s*[abckmn]\s*\*?\s*x(?:\s*(?:\^\s*2|²))?(?:\s*[+-]\s*(?:[abckmn]|\d+(?:\.\d+)?))?\s*(?:\1)?/iu.exec(source);
 if(!h||!spec||spec.series?.length!==1)return false;
 const names=spec.parameters?.map(p=>p.name.toLowerCase())||[];
 if(!names.length)return false;
 let tail=source.slice(h[0].length).trim();
 const explanation=/(?:^|[.!?]\s*)(?:коротко\s+)?объясни,\s*что\s+меняется\s+при\s+изменении\s+([abckmn](?:\s*(?:,|и)\s*[abckmn])*)[.!?]?\s*$/iu.exec(tail);
 if(explanation){
  if(explanation[1].match(/[abckmn]/gi).some(n=>!names.includes(n.toLowerCase())))return false;
  tail=tail.slice(0,explanation.index).trim();
 }
 tail=tail.replace(/^[,;]\s*/,'').replace(/[.!?]\s*$/,'').trim();
 if(!tail)return true;
 tail=tail.replace(/^(?:с\s+параметр(?:ом|ами)|с\s+ползунк(?:ом|ами)\s+для\s+параметр(?:а|ов))\s+/iu,'');
 const atom=/^(?:([abckmnx])\s*(?:от\s+-?\d+(?:\.\d+)?\s+до\s+-?\d+(?:\.\d+)?|(?:∈|\\in|в диапазоне|:|=)?\s*\[\s*-?\d+(?:\.\d+)?\s*[,;]\s*-?\d+(?:\.\d+)?\s*\])|([abckmn])\s*=\s*-?\d+(?:\.\d+)?|на\s*\[\s*-?\d+(?:\.\d+)?\s*[,;]\s*-?\d+(?:\.\d+)?\s*\])/iu;
 while(tail){
  const item=atom.exec(tail);if(!item)return false;
  const name=(item[1]||item[2]||'x').toLowerCase();if(name!=='x'&&!names.includes(name))return false;
  tail=tail.slice(item[0].length).trim();if(!tail)return true;
  const sep=/^(?:[,;]\s*|и\s+|на(?=\s*\[))/iu.exec(tail);if(!sep)return false;
  if(sep[0].toLowerCase()!=='на')tail=tail.slice(sep[0].length).trim();
 }
 return false;
}
export function isDirectExactChartRequest(input){
 if(!input||input.mode!=='quick'||!['fast','balanced'].includes(input.priority??'balanced')||input.planOnly===true||
 input.image||input.attachmentEvidence||input.authorizationPrompt||input.projectId||input.model||input.web||input.webEnabled||input.useWeb||input.images?.length||input.messages?.length||input.attachments?.length||
 !(input.selectedFiles===undefined||Array.isArray(input.selectedFiles)&&!input.selectedFiles.length)||typeof input.prompt!=='string'||input.prompt.length>4000)return false;
 const spec=explicitFormulaChart(input.prompt);
 return !!spec&&!!exactParameterGraphExplanation(spec,input.prompt);
}

// A narrow, exact explanation for elementary parameter plots. Only use it
// when the user's task is the plot itself; never replace a larger solution.
export function exactParameterGraphExplanation(spec,prompt){
 const source=String(prompt||'');if(!standaloneElementaryPlot(spec,source)||!/[а-яё]/iu.test(source)||!/(?:постро|нарис|покаж|визуализ)[\s\S]{0,80}график/iu.test(source)||/(?:реши|найди|вычисли|докажи|корни|экстремум|дискриминант|уравнен|код|программ|по-английски|на английском|in english)/iu.test(source)||spec?.series?.length!==1)return null;
 const expr=String(spec.series[0].expression||'').replace(/\s/g,''),m=/^([a-z])\*x(\^2)?(?:([+-])([a-z]|\d+(?:\.\d+)?))?$/i.exec(expr);if(!m)return null;
 const [,a,power,sign,term]=m;if(!spec.parameters?.some(p=>p.name===a))return null;
 const isParameter=!!term&&/^[a-z]$/i.test(term);if(isParameter&&(term===a||!spec.parameters.some(p=>p.name===term)))return null;
 const intercept=term?(sign==='-'?'-':'')+term:'0',head='**Точное пояснение Studio по исходной формуле**';
 const shift=isParameter?`Параметр $${term}$ сдвигает график вертикально ${sign==='-'?'вниз при увеличении значения':'вверх при увеличении значения'}, не меняя форму и положение по оси $x$.`:'';
 if(power)return [head,`- Параметр $${a}$ задаёт направление и ширину параболы: при $${a}>0$ ветви направлены вверх, при $${a}<0$ — вниз; чем больше $|${a}|$, тем уже парабола.`,`- При $${a}=0$ получается горизонтальная прямая $y=${intercept}$. При $${a}\\ne 0$ вершина имеет координаты $(0,${intercept})$, ось симметрии — $x=0$.`,shift?'- '+shift:null].filter(Boolean).join('\n').replace(/^ - /gm,'- ');
 return [head,`Параметр ${a} задаёт наклон прямой: при положительном значении она возрастает, при отрицательном убывает. При ${a}=0 получается горизонтальная прямая.`,isParameter?shift+` Пересечение с осью y находится в точке ${intercept}.`:`Пересечение с осью y остаётся в точке ${intercept}.`].join('\n\n');
}
export function attachExactChart(text,prompt,force=false){
 const value=String(text||'');if(visualOptOut(prompt))return value;let spec=explicitFormulaChart(prompt,force),fromAnswer=false;
 if(!spec&&force){spec=explicitFormulaChart(value,true);fromAnswer=!!spec}
 if(!spec)return value;
 const fence=String.fromCharCode(96).repeat(3),pattern=new RegExp('(^|\\n)'+fence+'studio-chart[ \\t]*\\n[\\s\\S]*?(?:\\n'+fence+'(?=\\s|$)|$)','gi');
 let clean=value.replace(pattern,'\n').replace(chartFencePattern(),(all,prefix,label,json)=>{const chartLike=/\"type\"\s*:\s*\"(?:function|line|bar|pie|scatter|histogram|table)\"/i.test(json)&&/\"series\"|\"labels\"|\"parameters\"/i.test(json);return chartLike?prefix:all}).replace(/График построен (?:локально по исходной формуле|по формуле, записанной в ответе модели)\.\s*(?:Пересечения F\(x\) с осью y = 0 соответствуют корням; недопустимые точки исключены\.\s*)?(?:Коэффициенты можно изменять ползунками\.)?/gu,'').replace(/(?:Ниже представлен|Вот)\s+(?:код|пример)\s+интерактивного графика[^\n]{0,180}JSON[^\n]{0,100}:\s*/giu,'').trim();
 // Some small models falsely claim chat cannot display graphics, even though
 // the validated plot is attached below. Remove only capability boilerplate
 // in an exact, successful local-chart path, not mathematical reasoning or code.
 const requestedCode=/(?:напиши|приведи|покажи|создай|сгенерируй)\s+(?:программный\s+)?код|\b(?:write|show|generate)\s+(?:the\s+)?code\b/iu.test(String(prompt||''));
 if(!requestedCode&&!fromAnswer){
   const graphRefusal=/(?:не могу|не умею|невозможно|не поддержива|cannot|can't|unable).{0,180}(?:график|графическ|визуализац|ползун|chart|plot|slider)/iu;
   const outsideOnly=/(?:могу предоставить|можете скопировать|самостоятельно|потребуется использовать|below is|i can provide).{0,200}(?:код|python|matplotlib|терминал|external|code)/iu;
   const dangling=/(?:ниже представлен|вот полный|ниже приведён).{0,140}(?:код|python|matplotlib|пример).{0,120}(?:график|chart|plot)/iu;
   clean=clean.split(/\n\s*\n/).filter(part=>!graphRefusal.test(part)&&!outsideOnly.test(part)&&!dangling.test(part)).join('\n\n').trim();
 }
 const exactExplanation=!requestedCode&&!fromAnswer?exactParameterGraphExplanation(spec,prompt):null;if(exactExplanation)clean=exactExplanation;
 if(!clean&&spec.series.length===1){const expression=spec.series[0].expression||'',linear=/^([a-z])\*x([+-]\d+(?:\.\d+)?)?$/i.exec(expression.replace(/\s/g,''));if(linear&&spec.parameters.some(p=>p.name===linear[1])){const c=Number(linear[2]||0);clean='Параметр '+linear[1]+' задаёт наклон прямой: при положительном значении она возрастает, при отрицательном убывает, при нуле становится горизонтальной. Пересечение с осью y остаётся в точке '+c+'.'}}
 const note=(fromAnswer?'График построен по формуле, записанной в ответе модели. ':'График построен локально по исходной формуле. ')+(spec.series.length>1?'Пересечения F(x) с осью y = 0 соответствуют корням; недопустимые точки исключены. ':'')+(spec.parameters.length?'Коэффициенты можно изменять ползунками.':'');
 return clean+'\n\n'+note+'\n\n'+fence+'studio-chart\n'+JSON.stringify(spec)+'\n'+fence;
}

/** Accept the documented fence, plus a strictly validated chart JSON alias in visual tasks. Preserve other code. */
const fence3=String.fromCharCode(96).repeat(3);
const chartFencePattern=()=>new RegExp('(^|\\n)'+fence3+'(studio-chart|chart|json)[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n'+fence3+'(?=[ \\t]*(?:\\r?\\n|$))','gi');
function normalizeChartBlocks(text,allowAlias=false){
 let valid=0;
 const value=String(text||'').replace(chartFencePattern(),(all,prefix,label,json)=>{
   if(label.toLowerCase()!=='studio-chart'&&!allowAlias)return all;
   if(json.length>150000)return all;
   try{const parsed=JSON.parse(json);if(!parsed||!['function','line','bar','pie','scatter','histogram','table'].includes(parsed.type)&&!globalThis.StudioChart3D?.isSpec(parsed))return all;
     const spec=globalThis.StudioChart3D?.isSpec(parsed)?globalThis.StudioChart3D.validate(parsed):charts.validate(parsed);valid++;return prefix+fence3+'studio-chart\n'+JSON.stringify(spec)+'\n'+fence3;
   }catch{return all}
 });
 return {value,valid};
}
export function finalizeVisualAnswer(text,prompt,{intent,allowAnswerFormula=false}={}){
 const kind=visualIntent(prompt,intent),answer=String(text||'');if(kind==='off')return answer;
 const implicit=kind==='auto'&&autoChartCue.test(String(prompt||''));
 const {value,valid}=normalizeChartBlocks(answer,kind==='chart'||kind==='surface3d'||implicit);
 if(kind==='surface3d')return globalThis.StudioChart3D?.attachSurface(value,prompt)??value;
 // Original user equation is preferable to a hallucinated model curve.
 if(kind==='chart'||implicit){
   if(explicitFormulaChart(prompt,true))return attachExactChart(value,prompt,true);
   if(!valid&&allowAnswerFormula&&kind==='chart')return attachExactChart(value,prompt,true);
 }
 return value;
}
