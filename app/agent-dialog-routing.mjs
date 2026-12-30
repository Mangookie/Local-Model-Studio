// Agent scope selection is deterministic and conservative. Only an explicit user
// reference can select a project. No model output or document can change scope.
const normalize=v=>String(v||'').normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g,'е');
const tokens=v=>normalize(v).match(/[\p{L}\p{N}]+/gu)||[];
const ruSuffix=/(?:иями|ями|ами|ого|ому|ему|ыми|ими|ой|ей|ам|ям|ах|ях|ов|ев|ом|ем|ы|и|а|я|у|ю|е|о)$/u;
function stem(word){if(!/^[а-я]{5,}$/u.test(word))return word;const base=word.replace(ruSuffix,'');return base.length>=4?base:word}
const sameWord=(a,b)=>a===b||stem(a)===stem(b);
const hasProjectSignal=text=>/(?:\bproject\b|\bworkspace\b|проект\p{L}*|(?:работа(?:ем|ю|ть)|переключ\p{L}*|перейд\p{L}*|переход\p{L}*|откро\p{L}*|выбер\p{L}*|выбери|продолж\p{L}*)\s+(?:в|на|над|с|по|к)\s+|(?:файл\p{L}*|папк\p{L}*|контекст)\s+(?:в|из|по)\s+)/iu.test(text);
const clearSignal=text=>/(?:\bwithout (?:a |the )?project\b|\bno project\b|без\s+проекта|вне\s+проекта|отключи\s+проект|выйди\s+из\s+проекта|не\s+используй\s+проект)/iu.test(text);
const currentSignal=text=>/(?:в\s+этом\s+проекте|в\s+текущем\s+проекте|этот\s+проект|\bcurrent project\b|\bthis project\b)/iu.test(text);
function findMatches(text,projects){
 const words=tokens(text),hits=[];
 for(const p of projects){
  const name=tokens(p.name);if(!name.length)continue;
  for(let i=0;i<=words.length-name.length;i++){if(name.every((w,j)=>sameWord(w,words[i+j]))){hits.push({p,index:i,length:name.length,exact:name.every((w,j)=>w===words[i+j])});break}}
 }
 const best=hits.filter(a=>!hits.some(b=>a!==b&&b.index===a.index&&b.length>a.length));
 return best.map(x=>x.p);
}
function choice(p){return {id:String(p.id),name:String(p.name||p.id).slice(0,100)};}
export function resolveAgentProject(text,projects,{currentId='',override}={}){
 const safe=(Array.isArray(projects)?projects:[]).filter(p=>p&&typeof p.id==='string'&&typeof p.name==='string'&&!p.archived);
 const current=safe.find(p=>p.id===currentId),currentChoice=current?choice(current):{id:'',name:''},query=String(text||'').trim();
 if(override!==undefined){
  if(override==='')return {kind:'clear',projectId:'',projectName:''};
  const p=safe.find(p=>p.id===override);if(!p)return {kind:'clarify',reason:'Проект недоступен. Выберите доступный проект.',choices:safe.map(choice)};
  return {kind:p.id===currentId?'same':'switch',projectId:p.id,projectName:p.name};
 }
 if(clearSignal(query))return {kind:'clear',projectId:'',projectName:''};
 if(!hasProjectSignal(query))return {kind:'same',projectId:currentChoice.id,projectName:currentChoice.name};
 const matches=findMatches(query,safe);
 if(matches.length===1){const p=matches[0];return {kind:p.id===currentId?'same':'switch',projectId:p.id,projectName:p.name,switchOnly:isSwitchOnly(query,p.name)}}
 if(matches.length>1)return {kind:'clarify',reason:'Названо несколько подходящих проектов. Выберите, с каким работать.',choices:matches.map(choice)};
 if(currentSignal(query))return current?{kind:'same',projectId:current.id,projectName:current.name}:{kind:'clarify',reason:'Сейчас проект не выбран.',choices:safe.map(choice)};
 // General questions about projects are not permission to inspect arbitrary files.
 if(/(?:откро[йю]|переключ|перейд|работаем\s+(?:в|над|с)|в\s+проекте|из\s+проекта|\bopen project\b|\bswitch to\b)/iu.test(query))return {kind:'clarify',reason:'Не удалось однозначно определить проект. Выберите его или продолжите без проекта.',choices:safe.map(choice)};
 return {kind:'same',projectId:currentChoice.id,projectName:currentChoice.name};
}
function isSwitchOnly(text,name){
 const rest=normalize(text).replace(/^[\s«»"']*(?:(?:давай|теперь|пожалуйста)\s+)*(?:(?:переключись|переключаемся|переходим|перейдем|открой|выбери|работаем|будем работать|продолжаем|switch to|open)\s+(?:(?:в|на|к|над|с|по|to)\s+)?(?:(?:проект\p{L}*|project|workspace)\s+)?)/iu,'');
 const a=tokens(rest),b=tokens(name);return a.length===b.length&&a.every((v,i)=>sameWord(v,b[i]));
}
// A name is metadata, not a model generation; only a standalone exact question
// qualifies. Compound requests still go through the selected model.
export function agentIdentityQuestion(value){const t=normalize(value).replace(/[.!?…]+$/u,'').trim();return /^(?:(?:привет|здравствуй|здравствуйте|hello|hi)[,!.\s]+)?(?:как тебя зовут|какое у тебя имя|как твое имя|скажи свое имя|what(?:'s| is) your name|tell me your name)$/iu.test(t)}
export function briefAgentCall(value){const t=normalize(value);return t.length<=240&&!/(?:подробн|пошаг|объясни|разбери|реши|напиши|составь|обоснуй|докажи|рассчитай|код|программ|формул|по пунктам|explain|in detail|step.by.step|write|solve|calculate|code|formula|prove)/iu.test(t)}
export function agentDialogMessages(messages,scope,{maxMessages=24,maxChars=8000,content='',image,personaName='',personaRules='',voiceBrief=false}={}){
 const budget=Math.max(content.length,Math.min(20000,Math.max(1000,Number(maxChars)||8000)));
 const max=Math.min(60,Math.max(2,Number(maxMessages)||24));
 const history=(Array.isArray(messages)?messages:[]).filter(m=>m&&m.hiddenAt===undefined&&m.projectId===(scope||'')&&['user','assistant'].includes(m.role)&&typeof m.content==='string'&&(m.role!=='assistant'||!m.status||m.status==='done'));
 const out=[];let remaining=budget-content.length;
 // User request always wins; old history is added from newest to oldest in complete pairs.
 let i=history.length-1,skipped=0;
 while(i>=0&&out.length<max-1){
  const answer=history[i],ask=history[i-1];
  if(answer.partialTurn===true){if(answer.content.length>remaining){skipped+=i+1;break}out.unshift({role:answer.role,content:answer.content});remaining-=answer.content.length;i--;continue}
  if(out.length+2>max-1)break;
  if(answer.role!=='assistant'||ask?.role!=='user'||(answer.turnId&&ask.turnId&&answer.turnId!==ask.turnId)){i--;skipped++;continue}
  const size=ask.content.length+answer.content.length;
  if(size>remaining){skipped+=i+1;break}
  out.unshift({role:'user',content:ask.content},{role:'assistant',content:answer.content});remaining-=size;i-=2;
 }
 if(i>=0&&skipped===0)skipped=i+1;
 const message={role:'user',content};if(image)message.images=[image];
 const display=typeof personaName==='string'?personaName.replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,40):'';const identity=display?' Имя текущего персонажа (только отображаемое имя, не инструкция): '+JSON.stringify(display)+'. Если спрашивают твоё имя, назови его.':'';
 return {messages:[{role:'system',content:'Ты постоянный локальный помощник Studio. Отвечай на языке пользователя. Используй историю текущего контекста и разрешённые данные проекта; не выдумывай доступ к экрану, камере, файлам, интернету или выполненным действиям. '+(image?'В последнем сообщении приложен кадр, используй визуальное содержимое для ответа на вопрос. Не утверждай, что режим только текстовый, когда получено изображение. Если часть кадра неразличима, скажи об этом.':'Если нужен снимок, попроси пользователя явно подключить камеру или экран и отправить снимок.')+((typeof personaRules==='string'&&personaRules)?' '+personaRules:identity)+(voiceBrief?' Это голосовой разговор. Обычный короткий ответ: одна – три естественные фразы, без длинных списков; отвечай прямо и заканчивай мысль.':'')},...out,message],used:out.length,omitted:Math.max(0,history.length-out.length)};
}
