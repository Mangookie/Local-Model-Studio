// A TTS engine reads bytes literally: never pass planner directives, labels or the original multi-step request.
export function explicitSpeechText(prompt){
  const value=String(prompt||'').trim();
  const quoted=/(?:озвуч(?:ь|ьте|ить|ил[аи]?)|прочита(?:й|йте|ть|л[аи]?)\s+вслух|read\s+aloud|voice)\s*(?:этот\s+текст|текст|фразу|the\s+text)?\s*[:：]?\s*[«“"']([^»”"']+)[»”"']/iu.exec(value);
  if(quoted)return quoted[1].trim().slice(0,4000);
  const literal=/(?:озвуч(?:ь|ьте|ить|ил[аи]?)|прочита(?:й|йте|ть|л[аи]?)\s+вслух|read\s+aloud|voice)\s*(?:этот\s+текст|текст|фразу|the\s+text)?\s*[:：]\s*([\s\S]+)$/iu.exec(value);
  if(literal)return literal[1].trim().slice(0,4000);
  return '';
}
