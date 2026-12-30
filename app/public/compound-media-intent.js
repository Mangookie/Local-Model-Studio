(()=>{
// Conservative compound intent: only current, explicit user actions authorize
// dependent media. Quoted examples, descriptions of tools, and previous
// conversation text cannot introduce a new tool call.
function parseCompoundMediaRequest(value){
 const raw=String(value||'').trim();if(!raw||raw.length>4000)return null;
 const mask=raw.replace(/[«“"][^»”"\n]*[»”"]/gu,m=>' '.repeat(m.length));
 const prefix=/^(?:(?:смотри|слушай|так|look|okay)\s*,\s*)?(?:(?:пожалуйста|please)\s*,?\s*)?(?:(?:я\s+хочу|мне\s+(?:нужно|надо)|можешь|можете|can\s+you|could\s+you|i\s+want(?:\s+you\s+to)?)\s*,?\s*(?:чтобы\s+(?:ты|вы)\s+)?)?/iu;
 const lead=mask.replace(prefix,'').trim();
 if(/^(?:не\s|don't\s|do\s+not\s|no\s|как\s|почему\s|расскажи\s+как|объясни\s+как|how\s|why\s|explain\s+how|describe\s+how)/iu.test(lead))return null;
 const author=/^(?:напиш\p{L}*|сочин\p{L}*|придума\p{L}*|созда\p{L}*|сдела\p{L}*|подготов\p{L}*|сгенериру\p{L}*|write|compose|create|make|prepare|generate)\s+/iu;
 if(!author.test(lead))return null;
 const noun=String(lead.replace(author,'')).slice(0,100);
 // Only a concrete text result is the source. "Create a prompt for an image"
 // is not an implicit authorization to create that image.
 const textNoun=/^(?:(?:мне|для\s+меня|пожалуйста|a|an|the|me|коротк\p{L}*|небольш\p{L}*|маленьк\p{L}*|кратк\p{L}*|длинн\p{L}*|оригинальн\p{L}*|интересн\p{L}*|одн\p{L}*|one|short|brief|small|original|long|interesting|\d+\s*[-–]?\s*(?:строчн\p{L}*|line|word))\s+){0,7}(?:стихотворени[еяю]|стишок|стих[и]?|поэм[ау]|рассказ|истори[юя]|сказк[ауи]|текст|фраз[ау]|предложени[еяю]|сценари[йяю]|стать[юяи]|описани[еяю]|эссе|письмо|повесть|диалог|мини-рассказ|миниатюр[ау]|поэтическ\p{L}*\s+текст|poem|poetry|story|script|text|phrase|sentence|article|description|essay|letter|dialogue|lyrics)(?=$|[\s,:.!?])/iu;
 if(!textNoun.test(noun))return null;
 const classify=(part,implicitObject=false)=>{
  let s=part.trim().replace(/^(?:[,;:]\s*)+/u,'').replace(/^(?:(?:по\s+(?:нему|ней|ним|тексту|стихотворению|рассказу)(?:\s+же)?|на\s+его\s+основе|на\s+е[её]\s+основе|по\s+его\s+мотивам|по\s+е[её]\s+мотивам|из\s+(?:него|не[её])|based\s+on\s+(?:it|the\s+(?:poem|story|text))|from\s+it|using\s+it)\s*,?\s+)/iu,'');
  if(/^(?:не\s|без\s|don't\s|do\s+not\s|without\s|no\s)/iu.test(s))return null;
  if(/^(?:озвуч\p{L}*|прочита\p{L}*\s+вслух|read\s+aloud|narrate|voice)(?=$|[\s,:.!?])/iu.test(s))return 'speech';
  if(/^(?:нарису\p{L}*|draw)(?=$|[\s,:.!?])/iu.test(s)&&!/(?:код|график|диаграмм|chart|plot|code)/iu.test(s.slice(0,80)))return 'image';
  const action=/^(?:сдела\p{L}*|созда\p{L}*|сгенериру\p{L}*|подготов\p{L}*|generate|create|make|produce|render|add)\s+/iu;
  if(!action.test(s)&&!implicitObject)return null;
  s=s.replace(action,'');
  s=s.replace(/^(?:(?:мне|для\s+меня|его|е[её]|их|по\s+нему\s+же|по\s+нему|по\s+ней|по\s+мотивам|такую\s+же|отдельн\p{L}*|небольш\p{L}*|коротк\p{L}*|красив\p{L}*|a|an|the|its|one|short|small|separate|additional)\s+){0,7}/iu,'');
  if(/^(?:промпт|план|код|сценари[йяю]|инструкци\p{L}*|prompt|plan|code|script|instructions?)(?=$|[\s,:.!?])/iu.test(s))return null;
  if(/^(?:озвучк[ауеи]|озвучивани[еяю]|аудиоверси[юяи]|аудиозапис[ьи]|голосов\p{L}*\s+(?:запись|сообщение)|voiceover|voice-over|narration|speech|audio\s+(?:version|recording))(?=$|[\s,:.!?])/iu.test(s))return 'speech';
  if(/^(?:картинк[ауие]|картин[ауеы]|изображени[еяю]|иллюстраци[юяи]|фото(?:графи[юяи])?|арт|постер|image|picture|illustration|photo|poster)(?=$|[\s,:.!?])/iu.test(s))return 'image';
  if(/^(?:видео(?:ролик)?|ролик|клип|анимаци[юяи]|video|clip|animation)(?=$|[\s,:.!?])/iu.test(s))return 'video';
  return null;
 };
 const cuts=[];
 // Split at explicit conjunctions and sentence boundaries only when the text
 // immediately following the separator is a known action or authorized object.
 for(const m of mask.matchAll(/(?:[,;.!?\n]\s*|\s+)(?:(?:и\s+затем|и\s+потом|а\s*так\s*же|а\s+потом|а\s+затем|затем|потом|после\s+этого|and\s+then|and\s+also|then|also|и|and|а)\s+)?/giu)){
  const connector=m[0],end=m.index+connector.length;
  if(!/[,;.!?\n]/u.test(connector)&&!/(?:и|а|затем|потом|also|then|and|так\s*же)/iu.test(connector))continue;
  const implicit=/(?:а\s*так\s*же|and\s+also|also)/iu.test(connector)||cuts.length>0&&/(?:^|\s)(?:и|and|а)(?:\s|$)/iu.test(connector)&&/^(?:(?:по\s+(?:нему|ней)(?:\s+же)?|его|е[её]|a|an|the|its|коротк\p{L}*|небольш\p{L}*)\s+){0,4}(?:картинк[ау]|изображение|иллюстрацию|фото|ролик|видео|озвучку|image|picture|illustration|video|voiceover)(?=$|[\s,:.!?])/iu.test(mask.slice(end).trim());
  const kind=classify(mask.slice(end),implicit);if(kind&&!cuts.some(c=>c.at===m.index))cuts.push({at:m.index,start:end,kind});
 }
 // Do not infer extra stages from commas inside a voice list or description.
 if(!cuts.length)return null;
 const source=raw.slice(0,cuts[0].at).trim().replace(/[,;.!?]+$/u,'').trim();if(!source)return null;
 const stages=[],seen=new Set();
 for(const [i,c] of cuts.entries()){
  const clause=raw.slice(c.start,cuts[i+1]?.at??raw.length).trim();if(!clause||seen.has(c.kind))continue;
  seen.add(c.kind);stages.push({task:c.kind,prompt:clause,dependsOn:'source'});
 }
 if(!stages.length)return null;
 return {source,stages};
}
function isCompoundMediaRequest(value){return !!parseCompoundMediaRequest(value)}


window.StudioCompoundMediaIntent={parseCompoundMediaRequest,isCompoundMediaRequest};
})();
