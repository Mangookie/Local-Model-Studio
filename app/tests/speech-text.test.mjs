import test from 'node:test';
import assert from 'node:assert/strict';
import {explicitSpeechText,speechRequestDetails} from '../speech-text.mjs';
import {directMediaKind} from '../assistant-router.mjs';
import {directMediaPayload} from '../media-intent.mjs';
test('literal TTS extracts only explicitly supplied content and skips planner',()=>{for(const text of ['Озвучь: Привет, это тест.','Озвучь «Привет, это тест.»','Прочитай вслух текст: Привет, это тест.']){assert.equal(explicitSpeechText(text),'Привет, это тест.');assert.equal(directMediaKind({mode:'quick',prompt:text}),'speech')}assert.equal(directMediaKind({mode:'deep',prompt:'Озвучь: Привет'}),'speech');assert.equal(directMediaKind({mode:'quick',prompt:'Напиши фразу и озвучь её'}),null);assert.equal(explicitSpeechText('Напиши фразу и озвучь её'),'');assert.equal(directMediaKind({mode:'quick',planOnly:true,prompt:'Озвучь: Привет'}),null)});

test('leading Russian or English speech commands accept an undelimited literal',()=>{
 const values=[
  ['Озвучь Привет, как дела?','Привет, как дела?'],
  ['Озвучьте эту прекрасную песню','эту прекрасную песню'],
  ['Пожалуйста, озвучь Доброе утро!','Доброе утро!'],
  ['Я хочу, чтобы ты озвучил Отличного дня!','Отличного дня!'],
  ['Можешь озвучить Привет, мир?','Привет, мир?'],
  ['Прочитай вслух Ура, получилось!','Ура, получилось!'],
  ['Озвучь текст Привет!','Привет!'],
  ['Озвучь фразу Привет!','Привет!'],
  ['Read aloud Hello, world!','Hello, world!'],
  ['Please voice Good morning.','Good morning.'],
  ['Could you read aloud Welcome!','Welcome!'],
  ['Озвучь (голос: Бая) Привет, мир!','(голос: Бая) Привет, мир!'],
  ['Озвучь Привет! (голос: Айдар)','Привет! (голос: Айдар)'],
  ['Озвучь: (голос: Бая) Привет!','(голос: Бая) Привет!'],
  ['Озвучь Сначала привет, затем до свидания.','Сначала привет, затем до свидания.'],
  ['Озвучь Скажи, что такое график.','Скажи, что такое график.']
 ];
 for(const [prompt,expected] of values){
  assert.equal(explicitSpeechText(prompt),expected,prompt);
  for(const mode of ['quick','deep']){
   const input={mode,prompt,userPrompt:prompt,priority:'balanced',historyScope:'chat'};
   assert.equal(directMediaKind(input),'speech',prompt);
   assert.equal(directMediaPayload(input,'speech').prompt,expected,prompt);
  }
 }
});
test('undelimited speech does not read task instructions, unresolved references or compound commands',()=>{
 for(const prompt of [
  'Озвучь','Озвучь это','Озвучь предыдущий ответ','Озвучь текст','Озвучь фразу',
  'Озвучь (голос: Бая)','Read aloud the previous answer','Voice it',
  'Озвучь текст о коте','Озвучь приветствие для друга','Read aloud a story about cats',
  'Напиши фразу и озвучь её','Напиши рассказ, затем озвучь его',
  'Озвучь Привет, затем создай картинку','Озвучь (голос: Бая) Привет и создай видео',
  'Read aloud Hello and then draw a cat','Как озвучить Привет?','Не озвучивай Привет'
 ]){
  assert.equal(explicitSpeechText(prompt),'',prompt);
  for(const mode of ['quick','deep'])assert.equal(directMediaKind({mode,prompt}),null,prompt);
 }
 assert.equal(directMediaKind({mode:'quick',prompt:'Озвучь: Привет, затем до свидания.'}),'speech');
 assert.equal(directMediaKind({mode:'quick',prompt:'Озвучь «Привет», затем создай видео'}),null);
 const contextual={mode:'quick',prompt:'Озвучь Привет!\n\n[Предыдущий диалог] Страшная тайна',userPrompt:'Озвучь Привет!'};
 assert.equal(directMediaPayload(contextual,'speech').prompt,'Привет!');
});

test('natural voiceover requests extract the supplied utterance and compare only when asked',()=>{
 const exact='Смотри, я хочу, чтобы ты сделал мне звучку вот этой фразы различными голосами, которые сам выберешь.\nПривет, подружка! Как твои дела? Пойдем сегодня кушать пиццу и вкусно пить коктейли.';
 const values=[
  [exact,'Привет, подружка! Как твои дела? Пойдем сегодня кушать пиццу и вкусно пить коктейли.',true],
  ['Слушай, сделай озвучку следующего текста разными голосами:\nДобрый день!','Добрый день!',true],
  ['Можешь сделать мне звучку вот этой фразы: Привет!','Привет!',false],
  ['Сгенерируй озвучку фразы «Привет!» различными голосами','Привет!',true],
  ['Озвучь разными голосами: Привет!','Привет!',true],
  ['Озвучь эту фразу несколькими голосами.\nПривет!','Привет!',true],
  ['Can you make a voiceover of this phrase in several different voices:\nHello world.','Hello world.',true],
  ['Create a voice-over for the following text: Good morning!','Good morning!',false],
  ['Read aloud in different voices: Hello, friend.','Hello, friend.',true],
  ['Озвучь: Мне нравятся разные голоса.','Мне нравятся разные голоса.',false]
 ];
 for(const [prompt,text,compare] of values){
  assert.equal(explicitSpeechText(prompt),text,prompt);
  assert.equal(speechRequestDetails(prompt).comparison,compare,prompt);
  for(const mode of ['quick','deep']){
    const input={mode,prompt,userPrompt:prompt,priority:'balanced',historyScope:'chat'};
    assert.equal(directMediaKind(input),'speech',prompt);
    const payload=directMediaPayload(input,'speech');
    assert.equal(payload.prompt,text,prompt);assert.equal(payload.speechCompare,compare,prompt);
  }
 }
 for(const prompt of ['Смотри, как сделать озвучку?','Расскажи, что такое озвучка','How do I create a voiceover?','Не делай звучку этой фразы','Напиши рассказ и озвучь его','Сделай озвучку этой фразы','Озвучь эту фразу разными голосами','Сделай озвучку фразы и нарисуй кота:\nПривет!','Сделай озвучку фразы «Привет!», затем создай видео']){
  assert.equal(directMediaKind({mode:'quick',prompt}),null,prompt);
 }
});

test('explicit utterance blocks end at the next command, (), or a new paragraph',()=>{
 const cases=[
  ['Озвучь: (голос: baya) Привет, подружка!\nозвучь (голос: Айдар ) Да, конечно.','(голос: baya) Привет, подружка!\n(голос: Айдар ) Да, конечно.'],
  ['Озвучь (голос: Бая) Первый. озвучь (голос: Айдар) Второй. () Не читать.','(голос: Бая) Первый.\n(голос: Айдар) Второй.'],
  ['Озвучь (голос: Бая) Привет! () комментарий\nОзвучь (голос: Айдар) Ответ!\nНе озвучивать это.','(голос: Бая) Привет!\n(голос: Айдар) Ответ!'],
  ['Озвучь Привет.\n\nЗаметка для себя.','Привет.'],
  ['Озвучь (голос: Айдар) Привет.\nСледующий абзац не нужен.','(голос: Айдар) Привет.'],
  ['Озвучь (голос: Айдар) Привет. Озвучь Пока.','(голос: Айдар) Привет.\n(голос: xenia) Пока.'],
  ['Озвучь: «Он сказал: озвучь это»','Он сказал: озвучь это'],
  ['Озвучь: (голос: Айдар)\nПривет!\nПримечание.','(голос: Айдар)\nПривет!'],
  ['Озвучь: Привет (примечание). () Остальное.','Привет (примечание).'],
  ['Озвучь: Мне нравятся разные голоса.\nНе озвучивай заметку.','Мне нравятся разные голоса.'],
  ['Озвучь этот текст () Не читать.','этот текст'],
  ['Озвучь: (голос: en_0) Hello. озвучь Пока.','(голос: en_0) Hello.\n(голос: xenia) Пока.']
 ];
 for(const [prompt,expected] of cases){
  assert.equal(explicitSpeechText(prompt),expected,prompt);
  for(const mode of ['quick','deep']){
   assert.equal(directMediaKind({mode,prompt}), 'speech',prompt);
   assert.equal(directMediaPayload({mode,prompt},'speech').prompt,expected,prompt);
  }
 }
});
