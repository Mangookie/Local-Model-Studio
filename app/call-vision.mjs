// Narrow, server-derived conversation optimization; never applies to normal chat.
// This policy does not infer a vision capability from a model's name.
import {modelResource} from './model-resource.mjs';
import {photoMathTask} from './photo-grounding.mjs';
const precision=/(?:текст\p{L}*|букв\p{L}*|цифр\p{L}*|числ\p{L}*|чисел|сколько|количеств\p{L}*|надпис\p{L}*|напис\p{L}*|прочти|прочитай|распозна\p{L}*|чита\p{L}*|счита\p{L}*|перепиш\p{L}*|скопиру\p{L}*|дослов\p{L}*|точн\p{L}*|подроб\p{L}*|объясн\p{L}*|проанализир\p{L}*|сравни\p{L}*|проверь|провер\p{L}*|располож\p{L}*|экран\p{L}*|монитор\p{L}*|интерфейс\p{L}*|окн[оаеу]|кнопк\p{L}*|меню|настройк\p{L}*|сайт\p{L}*|программ\p{L}*|код\p{L}*|ошиб\p{L}*|схем\p{L}*|таблиц\p{L}*|документ\p{L}*|задани\p{L}*|задач\p{L}*|пример\p{L}*|формул\p{L}*|уравнен\p{L}*|вычисл\p{L}*|сумм\p{L}*|цен[аыуе]|чек\p{L}*|квитанц\p{L}*|номер\p{L}*|штрихкод\p{L}*|паспорт\p{L}*|лекарств\p{L}*|диагноз\p{L}*|опас\p{L}*|\b(?:text|read|numbers?|digits?|count|letters?|written|write|exact|detail(?:ed|s)?|transcribe|compare|analy[sz]e|screen|monitor|display|interface|button|window|app|website|menu|setting|code|error|equation|formula|table|document|price|receipt|barcode|medical|medicine|diagnosis|danger)\b)/iu;
// Only an affirmative match on a small allow-list qualifies for the lighter model.
const overview=/(?:что\s+(?:ты\s+)?видишь(?:\s+(?:перед\s+собой|сейчас|на\s+камере|на\s+фото|на\s+снимке))?|что\s+(?:это\s+такое|это\s+за\s+(?:предмет|объект|вещь|животное))|что\s+(?:у\s+меня|я\s+держу)\s+(?:в\s+рук(?:е|ах)|перед\s+камерой)|какого\s+цвета|какая\s+форма|опиши\s+(?:предмет|объект|вещь|картинку|изображение|фото|кадр)|(?:видишь|замечаешь)\s+ли\s+(?:ты\s+)?(?:предмет|объект|вещь|животное|человека)|(?:какой|какая|какие)\s+(?:предмет|предметы|вещь|вещи|цвет|цвета|форма|формы|животное|животные)|\b(?:what (?:do you see|is this|is in my hand|am I holding)|what colou?r|what shape|describe (?:the object|the image|the scene|the photo)|can you see (?:the object|an object))\b)/iu;
const screenVisual=/(?:какого\s+цвета|какая\s+форма|что\s+это\s+за\s+(?:предмет|объект|вещь)|(?:какой|какая|какие)\s+(?:цвет|цвета|форма|формы)|\b(?:what colou?r|what shape)\b)/iu;
const broadOverview=/^(?:ну\s+|пожалуйста[,.]?\s+|скажи[,.]?\s+)*(?:что\s+(?:ты\s+)?видишь(?:\s+(?:перед\s+собой|сейчас|на\s+камере|на\s+фото|на\s+снимке))?|опиши\s+(?:картинку|изображение|фото|кадр)|what do you see|describe (?:the image|the scene|the photo))[\s.!?]*$/iu;
const additional=/(?:\b(?:and then|also|next|after that)\b|(?:а\s+(?:ещ[её]|также|потом)|затем|далее|после\s+этого|и\s+(?:сделай|объясни|напиши|прочитай|реши|найди|расскажи|проверь)))/iu;
export function callVisionIntent(prompt,{reasoning=false,source='unknown'}={}){
 const q=typeof prompt==='string'?prompt.trim():'';
 // Screen capture often contains small text or actionable UI detail. Only
 // explicit color/shape/object questions qualify for the fast screen path.
 const clean=source==='screen'?q.replace(/(?:экран\p{L}*|монитор\p{L}*|\b(?:screen|monitor|display)\b)/giu,''):q;
 if(reasoning||!['camera','screen'].includes(source)||q.length>180||!q||photoMathTask(q)||precision.test(clean)||additional.test(q)||!overview.test(q)||source==='screen'&&!screenVisual.test(q))return 'quality';
 return 'fast';
}

// Literal reading is intentionally a complete, anchored utterance, never a
// partial match that could swallow a follow-up action or a reasoning request.
// Only a currently attached call capture is eligible.
const literalRu=/^(?:(?:ну|слушай|пожалуйста|давай)[\s,]+)*(?:(?:прочитай|прочти|зачитай|перепиши|распознай)(?:\s+мне)?(?:[\s,]+(?:текст|надпись|надписи|(?:то[\s,]+)?что\s+(?:там|тут|здесь|на\s+экране|на\s+мониторе|на\s+снимке|на\s+фото|на\s+камере)?\s*написано|написанное|это))?(?:\s+(?:тут|там|здесь|вслух|целиком|дословно|на\s+(?:экране|мониторе|снимке|фото|камере)|с\s+(?:экрана|монитора|снимка|фото)))?|(?:(?:скажи|расскажи)[\s,]+(?:мне[\s,]+)?)?что\s+(?:там\s+|тут\s+|здесь\s+)?написано(?:\s+(?:на\s+(?:экране|мониторе|снимке|фото|камере)|там|тут|здесь))?)(?:[\s,]+пожалуйста)?[\s.!?]*$/iu;
const literalEn=/^(?:please[\s,]+)?(?:(?:read|transcribe)(?:\s+me)?(?:\s+(?:the\s+)?(?:text|writing|words|sign|this|what(?:'s| is)\s+written))?(?:\s+(?:aloud|out loud|verbatim|here|there|on\s+(?:the\s+|this\s+)?(?:screen|monitor|photo|image|snapshot|camera)))?|what(?:'s| is)\s+written(?:\s+(?:here|there|on\s+(?:the\s+|this\s+)?(?:screen|monitor|photo|image|snapshot)))?)(?:[\s,]+please)?[\s.!?]*$/iu;
export function isLiteralCallRead(prompt,{callTurn,hasImage,source}={}){
 if(callTurn!==true||hasImage!==true||!['camera','screen'].includes(source)||typeof prompt!=='string')return false;
 const q=prompt.trim();
 return !!q&&q.length<=200&&(literalRu.test(q)||literalEn.test(q));
}
export const CALL_VISION_INSTRUCTION='Ответь на вопрос по текущему снимку коротко, естественно, 1–3 предложениями. Называй только уверенно видимые объекты, цвета и признаки. Не угадывай мелкий текст, числа, личности, причины или невидимые детали. Если снимок не позволяет ответить или вопрос требует точного чтения, честно скажи, что нужно более чёткое изображение или уточнение. Это разовый снимок, не видеопоток.';
function eligible(m,freeGiB){
 return !!m&&m.kind==='chat'&&m.installed===true&&Array.isArray(m.capabilities)&&m.capabilities.includes('vision')&&m.validation?.state!=='failed'&&m.visionResource?.available===true&&modelResource(m.id,freeGiB,{vision:true}).available===true;
}
/** Fast plan is returned only for the trusted agent-call flow with an actual image.
 * Return null for ordinary chats or any quality/ambiguous request: leave their
 * existing selection, memory and context handling completely unchanged.
 */
export function chooseCallVision({callTurn,hasImage,source,prompt,reasoning,models,freeGiB}={}){
 if(callTurn!==true||hasImage!==true||callVisionIntent(prompt,{reasoning,source})!=='fast'||!Array.isArray(models))return null;
 const candidates=models.filter(m=>eligible(m,freeGiB));
 // Known light vision models only. A never-benchmarked custom model is not a
 // speed guarantee even if it announces vision support.
 // Qwen 0.8B real synthetic validation gave broad shapes correctly but
 // confused red with pink. Do not select it for explicit color or shape
 // questions; only the better-tested 4B candidate can use that bounded mode.
 const focused=source==='screen'||!broadOverview.test(prompt.trim());
 const order=focused?['qwen3.5:4b']:['qwen3.5:0.8b','qwen3.5:4b'];
 const model=order.map(id=>candidates.find(m=>m.id===id)).find(Boolean);
 if(!model)return null;
 return {model,profile:{mode:'fast',overview:!focused,requestedTokens:192,resolution:4096,maxMessages:7,maxChars:1800,reasoning:false,skipContinuation:true,instruction:CALL_VISION_INSTRUCTION}};
}
/** Call ASR can stay resident only for this bounded light vision turn and
 * actual available RAM after counting the ASR already resident in freeGiB.
 * No model persistence, cache or capture retention is introduced.
 */
export function preserveAsrForCallVision({profile,modelId,freeGiB}={}){
 if(profile!=='fast'||!['qwen3.5:0.8b','qwen3.5:4b'].includes(modelId)||!Number.isFinite(freeGiB))return false;
 const resource=modelResource(modelId,freeGiB,{vision:true});return resource.available&&freeGiB>=resource.requiredGiB+1.5;
}
