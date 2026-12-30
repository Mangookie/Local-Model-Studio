// Explicit creative word counts are advisory to the local model, then measured
// without another model invocation or silently clipping a completed answer.
const startsCreative=/^(?:\s*(?:пожалуйста[,]?\s*)?)?(?:напиши(?:те)?|придумай(?:те)?|сочини(?:те)?|создай(?:те)?|write|compose|draft|create)(?=\s|:)/iu;
const creativeForm=/(?:рассказ|истори(?:ю|я)|сказк[уа]|эссе|сочинени[ея]|стать[юя]|заметк[уа]|текст|зарисовк[уа]|стихотворени[ея]|сценари[йя]|story|tale|essay|article|paragraph|poem|script|creative\s+text)(?=$|[\s,.:;!?()])/iu;
const wordRange=/(?:\bfrom\s+|от\s+)?(?<![\p{L}\p{N}-])(\d{1,4})\s*(?:[-–—]|до|to)\s*(\d{1,4})\s*(?:слов(?:а|о)?|words?)(?![\p{L}\p{N}])/giu;
const singleCount=/(?<![\p{L}\p{N}-])(?:(до|не\s+более|максимум|не\s+менее|от|минимум|ровно|около|примерно|приблизительно|up\s+to|at\s+most|at\s+least|exactly|about|approximately)\s+)?(\d{1,4})\s*(?:слов(?:а|о)?|words?)(?![\p{L}\p{N}])/giu;
const upperOnly=/^(?:до|не\s+более|максимум|up\s+to|at\s+most)$/iu;
const lowerOnly=/^(?:не\s+менее|от|минимум|at\s+least)$/iu;
const approximate=/^(?:около|примерно|приблизительно|about|approximately)$/iu;
function paragraphsFor(prompt){
 const ru=/(?:из\s+)?(?:(\d{1,2})|(одного|двух|тр[ёе]х|четыр[ёе]х|пяти))\s+абзац(?:а|ев|ов)?(?![\p{L}\p{N}])/iu.exec(prompt);
 const en=/(?:(\d{1,2})|(one|two|three|four|five))\s+paragraphs?(?![\p{L}\p{N}])/iu.exec(prompt);
 const forms={одного:1,двух:2,трёх:3,трех:3,четырёх:4,четырех:4,пяти:5,one:1,two:2,three:3,four:4,five:5};
 const m=ru||en,n=m?Number(m[1])||forms[m[2]?.toLowerCase()]:0;
 return n>=1&&n<=12?n:0;
}
export function creativeLengthConstraint(prompt){
 if(typeof prompt!=='string'||prompt.length>4000||!startsCreative.test(prompt)||!creativeForm.test(prompt.slice(0,200)))return null;
 const matches=[...prompt.matchAll(wordRange)];
 if(matches.length>1)return null;
 let min,max;
 if(matches.length===1){
   min=Number(matches[0][1]);max=Number(matches[0][2]);
   const withoutRange=prompt.slice(0,matches[0].index)+' '+prompt.slice(matches[0].index+matches[0][0].length);
   if([...withoutRange.matchAll(singleCount)].length)return null;
 }else{
   const counts=[...prompt.matchAll(singleCount)];if(counts.length!==1)return null;
   const [,bound='',raw]=counts[0],n=Number(raw);
   if(upperOnly.test(bound)){min=0;max=n}
   else if(lowerOnly.test(bound)){min=n;max=null}
   else if(approximate.test(bound)){min=Math.max(1,Math.floor(n*9/10));max=Math.ceil(n*11/10)}
   else min=max=n;
 }
 if(!Number.isInteger(min)||min<0||min>2000||max!==null&&(!Number.isInteger(max)||max<1||max<min||max>2000))return null;
 const target=max===null?Math.min(2000,min+Math.max(1,Math.round(min*.05))):min===0?Math.max(1,Math.floor(max*.85)):min+Math.floor((max-min)*.35);
 return {min,max,target,paragraphs:paragraphsFor(prompt),excludeTitle:/(?:заголовок|название|title)(?=$|[\s,.!?;:])/iu.test(prompt),language:/[\u0400-\u04ff]/u.test(prompt)?'ru':'en'};
}
export function guideCreativeLength(messages,prompt){
 const c=creativeLengthConstraint(prompt);if(!c||!Array.isArray(messages))return messages;
 const range=c.max===null?'не менее '+c.min:c.min===0?'не более '+c.max:c.min===c.max?'ровно '+c.min:c.min+'–'+c.max;
 const enRange=c.max===null?'at least '+c.min:c.min===0?'at most '+c.max:c.min===c.max?'exactly '+c.min:c.min+'–'+c.max;
 // Use one lower-middle target rather than encouraging the model to write to the
 // upper bound. An explicit paragraph budget helps prevent overlong drafts.
 const budget=c.paragraphs?' Планируй '+c.paragraphs+' абзац(а), примерно '+Math.max(1,Math.round(c.target/c.paragraphs))+' слов в каждом.':'';
 const enBudget=c.paragraphs?' Budget about '+Math.max(1,Math.round(c.target/c.paragraphs))+' words per paragraph for '+c.paragraphs+' paragraph(s).':'';
 const guide=c.language==='ru'?'Ограничение объёма готового текста: '+range+' слов. Цель при написании — '+c.target+' слов'+(c.excludeTitle?' в основном тексте без заголовка':'')+'.'+budget+' До ответа мысленно распредели объём; проверь длину. Сохрани естественное окончание и верни только запрошенный текст; не добавляй отдельный отчёт о проверке.'
   :'The finished text must contain '+enRange+' words. Aim for '+c.target+' words'+(c.excludeTitle?' in the body, excluding the title':'')+'.'+enBudget+' Plan the length before writing and silently check it. Keep a complete natural ending; return only the requested text, not a separate word-count report.';
 const i=messages.findIndex(m=>m.role==='system');
 return i<0?[{role:'system',content:guide},...messages]:messages.map((m,index)=>index===i?{...m,content:String(m.content||'')+'\n\n'+guide}:m);
}
export function creativeLengthReceipt(text,prompt){
 const c=creativeLengthConstraint(prompt);if(!c||typeof text!=='string')return null;
 let body=text.trim(),excludedTitle=false;
 if(c.excludeTitle){
   // Exclude only an unambiguous Markdown heading or a whole bold title line.
   const heading=/^(?:#{1,6}\s+\S[^\r\n]*|\*\*[^*\r\n]+\*\*)\r?\n(?:\s*\r?\n)?/.exec(body);
   if(heading){body=body.slice(heading[0].length);excludedTitle=true;}
 }
 const words=Array.from(body.matchAll(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu)).length;
 return {words,min:c.min,max:c.max,withinBounds:words>=c.min&&(c.max===null||words<=c.max),excludedTitle};
}
