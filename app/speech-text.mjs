// A TTS engine reads bytes literally. Do not pass the instruction itself,
// historical context or a multi-stage request as speech content.
const lead=/^(?:(?:а\s+теперь|теперь|а\s+ещ[её]|затем|потом|сначала|после\s+этого|then|first|now)\s*,?\s+)?(?:(?:пожалуйста|please)\s*,?\s*)?(?:(?:я\s+)?(?:хочу|хотел[а]?\s+бы|мне\s+(?:нужно|надо))\s*,?\s*(?:чтобы\s+(?:ты|вы)\s+)?|(?:а\s+)?(?:можешь|можете|сможешь|мог\s+бы|могла\s+бы)\s+(?:ты\s+)?|(?:i\s+(?:want|would\s+like)\s+(?:you\s+)?to\s+|(?:can|could|would)\s+you\s+))?/iu;
const command=/^(?:озвуч(?:ь|ьте|ить|ил[аи]?)|прочита(?:й|йте|ть|л[аи]?)\s+вслух|read\s+aloud|voice)(?=$|[\s,:：«“"'])/iu;

const createSpeech=/^(?:сдела(?:й|йте|ть|л[аи]?)|созда(?:й|йте|ть|л[аи]?)|сгенериру(?:й|йте)|сгенерирова(?:ть|л[аи]?)|подготов(?:ь|ьте|ить|ил[аи]?)|make|create|generate|produce)\s+(?:(?:мне|для\s+меня|пожалуйста|a|an|the|me|some)\s+)*(?:(?:голосов(?:ую|ое)|аудио)\s+)?(?:о?звучк[ауеи]|озвучивани[еяю]|аудиоверси[юяи]|аудиозапис[ьи]|голосов(?:ое|ую)\s+(?:сообщение|запись)|voiceover|voice-over|voice\s+recording|speech|audio\s+(?:recording|version))(?=$|[\s,:：«“"'.!?])/iu;
const comparisonCue=/(?:\b(?:several|different|various|multiple|three|four)\s+(?:different\s+)?voices\b|(?:разн\p{L}*|различн\p{L}*|нескольк\p{L}*|трем[яё]|четырьмя)\s+(?:разн\p{L}*\s+)?голос\p{L}*)/iu;
const referenceCue=/(?:\b(?:this|the\s+following|that)\s+(?:phrase|sentence|text|message)\b|(?:вот\s+)?(?:эт\p{L}*|следующ\p{L}*|данн\p{L}*)\s+(?:текст\p{L}*|фраз\p{L}*|предложени\p{L}*|сообщени\p{L}*)|^(?:текст|фраз\p{L}*|предложени\p{L}*)\b)/iu;

const label=/^(?:(?:вот\s+)?(?:этот|следующий)\s+текст|текст|фразу|the\s+(?:following\s+)?text|this\s+text)\s*(?=$|[\s:：«“"'])/iu;
const quotes=/^[«“"']([^»”"']+)[»”"']/u;
function parsedSpeechCommand(prompt){
  const value=String(prompt||'').trim().replace(/^(?:смотри|слушай|так|look|listen|okay)\s*,\s*/iu,'').replace(lead,'').replace(/^(?:мне|для\s+меня|пожалуйста)\s*,?\s+/iu,'');
  const direct=command.exec(value),created=direct?null:createSpeech.exec(value),match=direct||created;if(!match)return null;
  return {created:!!created,body:value.slice(match[0].length).replace(/^\s*,?\s*(?:пожалуйста|please)\s*,?\s*/iu,'').trim()};
}
function speechBody(prompt){return parsedSpeechCommand(prompt)?.body??null}
export function startsSpeechRequest(prompt){return speechBody(prompt)!==null}
function labeled(body){return body.replace(label,'').trim()}
export function hasLiteralSpeechColon(prompt){
  const body=speechBody(prompt);return body!==null&&/^[:：]\s*[^«“"'\s]/u.test(labeled(body));
}
// A colon inside a voice marker is not a literal delimiter. Without an actual
// delimiter a subsequent explicit separate task belongs to the workflow planner.
export function speechCompound(prompt){
  const s=String(prompt||'').replace(/[«“"][^»”"\n]*[»”"]/gu,'');
  return /(?:[.!?;]\s*(?:(?:затем|потом|после\s+этого|then)\s*,?\s*)?|(?:^|[,;\s])(?:и|а\s+затем|а\s+потом|затем|потом|после\s+этого|and\s+then|and|then)\s+)(?:реши|объясни|проанализируй|напиши|проверь|опиши|расскажи|создай|сгенерируй|сделай|нарисуй|озвучь|прочитай|отредактируй|улучши|увеличь|распознай|расшифруй|solve|explain|analyze|write|verify|describe|generate|create|draw|make|edit|transcribe|read\s+aloud)(?=$|[\s,:.!?])/iu.test(s);
}
function implicitText(body){
  const clean=body.replace(/\((?:(?:голос|voice)\s*:\s*[^()\r\n]+|aidar|айдар|eugene|евгений|женя|baya|бая|xenia|ксения|kseniya|ксюша|ксения\s+2|мужской|женский|мужским\s+голосом|женским\s+голосом)\)/giu,'').trim();
  if(!clean||!/[^\s.,!?;:]/u.test(clean))return '';
  // References to text not actually supplied must be resolved by the planner.
  if(/^(?:(?:вот\s+)?(?:это|его|её|ее|их|текст|фразу|ответ|сообщение|этот\s+текст|эту\s+фразу|(?:мой|свой|предыдущий|последний|вышеуказанный)\s+(?:ответ|текст|сообщение)|(?:предыдущую|последнюю)\s+фразу)|it|this|that|the\s+(?:previous|last|above)\s+(?:answer|text|message)|your\s+(?:answer|response)|(?:the|this)\s+text)[\s.!?]*$/iu.test(clean))return '';
  if(/^(?:текст|фразу|приветствие|стихотворение|рассказ)\s+(?:о|об|про|для|на\s+тему)\s+|^(?:a|the)\s+(?:text|story|poem|greeting)\s+(?:about|for)\s+/iu.test(clean))return '';
  if(speechCompound(body))return '';
  return body.trim().slice(0,4000);
}
// Separate a supplied utterance from natural-language delivery instructions.
// A comparison cue counts only in the instruction envelope, not inside speech.
// Explicit "озвучь" blocks are independent. Their offsets refer to the
// original composer string; delimiters and unrelated paragraphs are not spoken.
export function speechBlocks(prompt){
  const text=String(prompt||'');
  const first=/^\s*озвуч(?:ь|ьте)(?=$|[\s:：(,])/iu.exec(text);
  if(!first)return [];
  const quoted=[...text.matchAll(/«[^»\r\n]*»|“[^”\r\n]*”|"[^"\r\n]*"/gu)].map(m=>[m.index,m.index+m[0].length]);
  const inside=i=>quoted.some(([a,b])=>i>a&&i<b);
  const commands=[...text.matchAll(/(?<![\p{L}\p{N}_])озвуч(?:ь|ьте)(?=$|[\s:：(,])/giu)].filter(m=>!inside(m.index));
  if(!commands.length||commands[0].index!==first[0].search(/озвуч/iu))return [];
  return commands.map((m,index)=>{
    const start=m.index,limit=commands[index+1]?.index??text.length;
    const lead=/^[ \t]*[:：]?[ \t]*/u.exec(text.slice(start+m[0].length,limit))[0];
    const bodyStart=start+m[0].length+lead.length;
    let end=limit,terminated=false,boundary='';
    for(const delimiter of text.slice(bodyStart,limit).matchAll(/\(\s*\)|\r?\n/gu)){
      const pos=bodyStart+delimiter.index;
      if(inside(pos))continue;
      // A line break before the utterance (after the command or its voice)
      // is allowed; a line break after actual speech ends that utterance.
      if(delimiter[0][0]!=='('&&!text.slice(bodyStart,pos).replace(/\(\s*(?:голос|voice)\s*:\s*[^()\r\n]+\)/giu,'').trim())continue;
      end=pos;terminated=true;boundary=delimiter[0][0]==='('?'stop':'paragraph';break;
    }
    const body=text.slice(bodyStart,end),voice=/\(\s*(?:голос|voice)\s*:\s*([^()\r\n]{1,80})\)/iu.exec(body);
    return {index,start,bodyStart,end,terminated,boundary,body,voice:voice?.[1]?.trim()||''};
  });
}
function scopedSpeechText(prompt){
  const blocks=speechBlocks(prompt);
  if(!blocks.length||(blocks.length===1&&!blocks[0].terminated))return null;
  // Keep the existing natural-language envelope, e.g. "Озвучь эту фразу
  // разными голосами:\nПривет!", unless there is a genuine second command.
  if(blocks.length===1&&blocks[0].boundary==='paragraph'&&!blocks[0].voice&&!/^\s*озвуч(?:ь|ьте)[ \t]*[:：]/iu.test(String(prompt))&&(referenceCue.test(blocks[0].body)||comparisonCue.test(blocks[0].body)))return null;
  const literalBlocks=blocks.map(b=>{
    let body=b.body.trim();
    const suffix=/\(\s*(?:голос|voice)\s*:\s*[^()\r\n]{1,80}\)\s*$/iu.exec(body);
    if(suffix&&suffix.index>0&&!/\(\s*(?:голос|voice)\s*:/iu.test(body.slice(0,suffix.index)))body=suffix[0].trim()+' '+body.slice(0,suffix.index).trim();
    const literal=body.replace(/\(\s*(?:голос|voice)\s*:\s*[^()\r\n]{1,80}\)/giu,'').trim();
    return {body,literal};
  }).filter(b=>/[\p{L}\p{N}]/u.test(b.literal));
  if(!literalBlocks.length)return {literal:'',comparison:false,compound:false};
  const explicit=literalBlocks.some(b=>/\(\s*(?:голос|voice)\s*:/iu.test(b.body));
  const literal=literalBlocks.map(b=>{
    if(!explicit||/^\(\s*(?:голос|voice)\s*:/iu.test(b.body))return b.body;
    const ru=(b.literal.match(/\p{Script=Cyrillic}/gu)||[]).length,en=(b.literal.match(/\p{Script=Latin}/gu)||[]).length;
    return '(голос: '+(en>ru?'en_0':'xenia')+') '+b.body;
  }).join('\n').slice(0,4000);
  return {literal,comparison:false,compound:false};
}
export function speechRequestDetails(prompt){
  const scoped=scopedSpeechText(prompt);if(scoped)return scoped;
  const parsed=parsedSpeechCommand(prompt);if(!parsed)return null;
  const body=parsed.body,raw=labeled(body);
  const headerCue=h=>referenceCue.test(h)||comparisonCue.test(h)||/^(?:вот\s+)?(?:текст\p{L}*|фраз\p{L}*|предложени\p{L}*|сообщени\p{L}*|the\s+text|the\s+phrase|the\s+sentence)(?=$|\s|[,:.!?])/iu.test(h);
  const result=(literal,header='',tail='',literalBoundary=false)=>({literal:String(literal||'').trim().slice(0,4000),comparison:comparisonCue.test(header+' '+tail),compound:speechCompound(header)||speechCompound(tail)||(!literalBoundary&&speechCompound(literal))});
  // Explicit quote or colon immediately after the command.
  const firstQuote=quotes.exec(raw.replace(/^[:：]\s*/u,''));
  if(firstQuote){const q=raw.replace(/^[:：]\s*/u,'');return result(firstQuote[1],'',q.slice(firstQuote[0].length),true)}
  if(/^[:：]/u.test(raw))return result(raw.slice(1),'','',true);
  // The common spoken instruction followed by the actual text on a new line.
  const lines=/^([^\r\n]{1,500})\r?\n\s*([\s\S]+)$/u.exec(body);
  if(lines&&headerCue(lines[1]))return result(lines[2],lines[1],'',true);
  // Voice count/style instruction ending in a colon. A colon inside a marker
  // such as (голос: Бая) is deliberately not a header separator.
  const colon=/^([^():：\r\n]{1,500})[:：]\s*([\s\S]+)$/u.exec(body);
  if(colon&&headerCue(colon[1]))return result(colon[2],colon[1],'',true);
  const quote=/^([^«“"'\r\n]{1,500})[«“"']([^»”"']+)[»”"']([\s\S]*)$/u.exec(body);
  if(quote&&headerCue(quote[1]))return result(quote[2],quote[1],quote[3],true);
  // A task requesting unspecified text or merely referring to earlier text
  // belongs to the planner. Never synthesize its natural-language instruction.
  if(headerCue(body)&&(/^(?:вот\s+)?(?:эт\p{L}*|следующ\p{L}*|данн\p{L}*)\s/u.test(body)||comparisonCue.test(body)||parsed.created))return result('',body);
  if(/^(?:текст|фразу|приветствие|стихотворение|рассказ)\s+(?:о|об|про|для|на\s+тему)\s+|^(?:a|the)\s+(?:text|story|poem|greeting)\s+(?:about|for)\s+/iu.test(body))return result('',body);
  return result(implicitText(raw));
}

export function explicitSpeechText(prompt){
  const value=String(prompt||'').trim(),details=speechRequestDetails(value);
  if(details)return details.literal;
  // Preserve previously supported explicit quoted/colon clauses in genuine
  // multi-stage workflows; never infer an undelimited embedded command.
  const quoted=/(?:озвуч(?:ь|ьте|ить|ил[аи]?)|прочита(?:й|йте|ть|л[аи]?)\s+вслух|read\s+aloud|voice)\s*(?:этот\s+текст|текст|фразу|the\s+text)?\s*[:：]?\s*[«“"']([^»”"']+)[»”"']/iu.exec(value);
  if(quoted)return quoted[1].trim().slice(0,4000);
  const literal=/(?:озвуч(?:ь|ьте|ить|ил[аи]?)|прочита(?:й|йте|ть|л[аи]?)\s+вслух|read\s+aloud|voice)\s*(?:этот\s+текст|текст|фразу|the\s+text)?\s*[:：]\s*([\s\S]+)$/iu.exec(value);
  return literal?literal[1].trim().slice(0,4000):'';
}
